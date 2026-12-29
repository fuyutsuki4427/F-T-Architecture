import { readFileSync } from 'node:fs'
import { tagKey } from './platforms.ts'
import type { Store } from './store.ts'
import { calculate, type Row, type Machine, type Batch } from './parameterCalculator.ts'
import { assert, pick, prepareBatch } from './parameterBatch.ts'

export type { Row, Machine, Batch }
export { calculate, prepareBatch }

export function initParameters(s: Store) {
  const db = s.db
  db.exec('BEGIN IMMEDIATE')
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS parameters(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      rev INTEGER NOT NULL DEFAULT 1,
      body TEXT NOT NULL
    )`)
    if (
      !db
        .prepare('PRAGMA table_info(parameters)')
        .all()
        .some((c) => c.name === 'platform_id')
    )
      db.exec("ALTER TABLE parameters ADD COLUMN platform_id TEXT NOT NULL DEFAULT ''")
    db.exec(`CREATE TABLE IF NOT EXISTS model_codes(
      code TEXT PRIMARY KEY,
      model_id INTEGER NOT NULL REFERENCES parameters(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_model_codes_model ON model_codes(model_id);
    DROP TRIGGER IF EXISTS vehicle_tag_insert;
    DROP TRIGGER IF EXISTS vehicle_tag_delete;`)
    if (!s.read('migration', 'modelHierarchyV1')) {
      db.exec(`
        UPDATE parameters AS p SET platform_id=COALESCE((
          SELECT json_extract(b.body,'$.platformId')
          FROM docs b WHERE b.kind='bindings' AND b.key='vehicle:'||p.name
        ), p.platform_id);
        DELETE FROM docs AS b WHERE b.kind='bindings' AND substr(b.key,1,8)='vehicle:'
          AND NOT EXISTS (SELECT 1 FROM docs v WHERE v.kind='boms' AND v.key=substr(b.key,9))
          AND NOT EXISTS (SELECT 1 FROM history h WHERE h.id=substr(b.key,9));
        INSERT OR IGNORE INTO model_codes(code, model_id)
          SELECT p.name, p.id FROM parameters p JOIN docs b ON b.kind='boms' AND b.key=p.name
          WHERE NOT EXISTS (SELECT 1 FROM model_codes c WHERE c.model_id=p.id);
      `)
      s.put('migration', 'modelHierarchyV1', { done: true })
    }
    if (s.demo && !s.read('migration', 'parameters1')) seedParameters(s)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

function seedParameters(s: Store) {
  const db = s.db
  const samples: Row[] = JSON.parse(readFileSync(new URL('examples.json', import.meta.url), 'utf8'))
  const add = db.prepare('INSERT OR IGNORE INTO parameters(name,body,platform_id) VALUES(?,?,?)')
  const tags = new Map(
    db
      .prepare("SELECT key,body FROM docs WHERE kind='platforms'")
      .all()
      .map((r) => [tagKey(JSON.parse(String(r.body)).name), String(r.key)]),
  )
  for (const { name, platform, ...data } of samples) {
    let id = platform ? tags.get(tagKey(platform)) : undefined
    if (platform && !id) {
      id = s.saveTag({ id: '', name: platform, prefixes: [] }).id
      tags.set(tagKey(platform), id)
    }
    add.run(name, JSON.stringify(data), id ?? '')
  }
  const link = db.prepare(
    'INSERT OR IGNORE INTO model_codes(code, model_id) SELECT name, id FROM parameters WHERE name=?',
  )
  for (const id of ['SIM-A-0001', 'SIM-ROPS', 'SIM-EV-CAB', 'SIM-EV-ROPS']) {
    if (!s.read('boms', id)) continue
    const platformId = s.read('bindings', 'vehicle:' + id)?.platformId ?? ''
    add.run(
      id,
      JSON.stringify({
        cab: id.includes('ROPS') ? '安全架' : '驾驶室',
        engine: id.includes('EV') ? '纯电' : '柴油',
        source: '模拟数据 · 整机联查示例',
      }),
      platformId,
    )
    link.run(id)
  }
  s.put('migration', 'parameters1', { done: true })
}

export function machines(s: Store): Machine[] {
  const byModel = new Map<number, string[]>()
  for (const { code, model_id } of s.db
    .prepare('SELECT code, model_id FROM model_codes ORDER BY code')
    .all()) {
    const id = Number(model_id)
    const codes = byModel.get(id)
    if (codes) codes.push(String(code))
    else byModel.set(id, [String(code)])
  }
  return s.db
    .prepare(
      `SELECT p.*,json_extract(t.body,'$.name') as platform FROM parameters p
 LEFT JOIN docs t ON t.kind='platforms' AND t.key=p.platform_id ORDER BY p.id DESC`,
    )
    .all()
    .map((r) => {
      const id = Number(r.id)
      const codes = byModel.get(id) ?? []
      return {
        id,
        rev: Number(r.rev),
        codes,
        data: {
          ...JSON.parse(String(r.body)),
          name: r.name,
          ...(r.platform ? { platform: r.platform } : {}),
          ...(codes.length ? { codes: codes.join(', ') } : {}),
        },
      }
    })
}

export function parameterRequest(s: Store, action: string, p: any) {
  if (action === 'read') return calculate('read', p)
  const rows = machines(s)
  if (action === 'library')
    return [s.demo ? '模拟库 · 持久保存' : '本机正式库', rows, s.state().platforms.map((t) => t.name)]
  if (action === 'search')
    return calculate('search', { rows, query: p.query, rank: p.rank, rules: p.rules })
  if (action === 'export_sheet') {
    const selected = pick(rows, p.selection)
    assert(p.mode === 'template' || selected.length, '请选择机型')
    return calculate('write', { rows: selected.map((m) => m.data), keys: p.keys, mode: p.mode })
  }
  const db = s.db
  db.exec('BEGIN IMMEDIATE')
  try {
    if (action === 'remove') {
      const selected = pick(machines(s), p.keys)
      for (const m of selected) {
        db.prepare('DELETE FROM model_codes WHERE model_id=?').run(m.id)
        db.prepare('DELETE FROM parameters WHERE id=?').run(m.id)
      }
      db.exec('UPDATE meta SET rev=rev+1; COMMIT')
      return true
    }
    assert(action === 'save', '未知操作')
    const result = prepareBatch(s, p)
    if (p.preview || result.errors.length) db.exec('ROLLBACK')
    else db.exec((result.added + result.updated ? 'UPDATE meta SET rev=rev+1;' : '') + 'COMMIT')
    return result
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
