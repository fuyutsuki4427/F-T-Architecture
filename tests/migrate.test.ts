import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { Store } from '../server/store.ts'
test('dry run, migration, conflict rejection and backup restore on independent files', () => {
  mkdirSync('work', { recursive: true })
  const root = mkdtempSync('work/import-')
  const base = join(root, 'current.sqlite'),
    source = join(root, 'old.sqlite')
  const s = new Store(base, false)
  s.change('import', { id: 'TB-1', version: 'S', items: ['DEMO311010000K'] }, s.rev())
  s.change('import', { id: 'TB-1', version: 'A', items: ['DEMO311020000K'] }, s.rev())
  s.db.close()
  const old = new DatabaseSync(source)
  old.exec(
    "PRAGMA user_version=2; CREATE TABLE platforms(name TEXT); INSERT INTO platforms VALUES('未使用平台');CREATE TABLE machines(id INTEGER PRIMARY KEY,name TEXT,data TEXT)",
  )
  const add = old.prepare('insert into machines(name,data) values(?,?)')
  for (const name of ['TB-1', 'TB-2'])
    add.run(name, JSON.stringify({ name, power: '150', platform: '试验台' }))
  old.close()
  function run(dir: string, apply = false) {
    const r = spawnSync(
      process.execPath,
      ['server/migrate.ts', base, source, join(root, dir), ...(apply ? ['--apply'] : [])],
      { encoding: 'utf8' },
    )
    return r
  }
  const dry = run('preview')
  assert.equal(dry.status, 0, dry.stderr)
  const real = run('merged', true)
  assert.equal(real.status, 0, real.stderr)
  for (const [path, n] of [
    [base, 0],
    [join(root, 'merged/architecture.before.sqlite'), 0],
    [join(root, 'preview/preview.sqlite'), 0],
    [join(root, 'merged/architecture.sqlite'), 2],
  ] as const) {
    const copy = new Store(path, false)
    const { parameters } = copy.state()
    assert.equal(parameters.length, n)
    if (n) {
      assert.deepEqual(parameters.find((m) => m.data.name === 'TB-1')?.codes, ['TB-1'])
      assert.deepEqual(parameters.find((m) => m.data.name === 'TB-2')?.codes, [])
      assert.equal(parameters.find((m) => m.data.name === 'TB-1')?.data.platform, '试验台')
      assert.equal(copy.read('bindings', 'vehicle:TB-2'), null)
    }
    assert.equal(copy.state().platforms.length, n)
    assert.equal(copy.state().boms[0].version, 'A')
    assert.equal(copy.history('TB-1').length, 1)
    copy.db.close()
  }
  const extra = new DatabaseSync(source)
  extra
    .prepare('insert into machines(name,data) values(?,?)')
    .run('TB1', JSON.stringify({ name: 'TB1' }))
  extra.close()
  assert.match(run('conflict', true).stderr, /存在冲突/)
  rmSync(root, { force: true, recursive: true })
})

test('modelHierarchyV1 backfills platforms, links exact BOM matches and runs once', (t) => {
  mkdirSync('work', { recursive: true })
  const root = mkdtempSync('work/model-hierarchy-')
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const path = join(root, 'legacy.sqlite')
  const old = new DatabaseSync(path)
  old.exec(`
    CREATE TABLE meta(demo INTEGER, rev INTEGER);
    INSERT INTO meta VALUES(0, 1);
    CREATE TABLE docs(kind TEXT,key TEXT,body TEXT,PRIMARY KEY(kind,key));
    CREATE TABLE history(id TEXT,seq INTEGER PRIMARY KEY,stamp TEXT,body TEXT);
    CREATE TABLE parameters(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      rev INTEGER NOT NULL DEFAULT 1,
      body TEXT NOT NULL
    );
    INSERT INTO parameters(id,name,body) VALUES(21,'TEST-LEGACY','{"power":"88"}');
    INSERT INTO parameters(id,name,body) VALUES(22,'MODEL-UNPAIRED','{}');
    CREATE TRIGGER vehicle_tag_insert AFTER INSERT ON docs WHEN NEW.kind='bindings'
      BEGIN UPDATE parameters SET rev=rev+1 WHERE name=substr(NEW.key,9); END;
    CREATE TRIGGER vehicle_tag_delete AFTER DELETE ON docs WHEN OLD.kind='bindings'
      BEGIN UPDATE parameters SET rev=rev+1 WHERE name=substr(OLD.key,9); END;
  `)
  const put = (kind: string, key: string, value: unknown) =>
    old.prepare('INSERT INTO docs VALUES(?,?,?)').run(kind, key, JSON.stringify(value))
  put('platforms', 'test-legacy', { id: 'test-legacy', name: '模拟旧平台', prefixes: [] })
  put('boms', 'TEST-LEGACY', { id: 'TEST-LEGACY', items: ['DEMO311010000K'], version: 'A' })
  old
    .prepare("INSERT INTO history(id,stamp,body) VALUES('TEST-RETIRED',datetime('now'),?)")
    .run(JSON.stringify({ id: 'TEST-RETIRED', items: ['DEMO311010000K'], version: 'A' }))
  for (const key of ['TEST-LEGACY', 'TEST-RETIRED', 'MODEL-UNPAIRED', 'TEST-ORPHAN']) {
    put('bindings', 'vehicle:' + key, { type: 'vehicle', key, platformId: 'test-legacy' })
  }
  old.close()

  const s = new Store(path, false)
  try {
    const { parameters, bindings } = s.state()
    assert.deepEqual(s.read('migration', 'modelHierarchyV1'), { done: true })
    assert.deepEqual(
      parameters.map((m) => [m.id, m.data.platform, m.codes]),
      [
        [22, '模拟旧平台', []],
        [21, '模拟旧平台', ['TEST-LEGACY']],
      ],
    )
    assert.deepEqual(
      bindings.map((binding) => binding.key).sort(),
      ['TEST-LEGACY', 'TEST-RETIRED'],
    )
    assert.equal(parameters[1].data.power, '88')
    assert.equal(
      s.db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='trigger'").get()?.n,
      0,
    )
    const rev = parameters[1].rev
    s.change('bind', { type: 'vehicle', keys: ['TEST-LEGACY'], platformId: '' }, s.rev())
    assert.equal(s.state().parameters[1].rev, rev)
    s.change('bindModel', { modelId: null, codes: ['TEST-LEGACY'] }, s.rev())
  } finally {
    s.db.close()
  }
  const reopened = new Store(path, false)
  try {
    const m = reopened.state().parameters.find((m) => m.id === 21)
    assert.deepEqual(m?.codes, [])
    assert.equal(m?.data.platform, '模拟旧平台')
  } finally {
    reopened.db.close()
  }
})
