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
    assert.equal(copy.state().parameters.length, n)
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
