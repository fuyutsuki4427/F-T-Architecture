import { readFileSync } from 'node:fs'
import { tagKey } from './platforms.ts'
import type { Store } from './store.ts'
import { calculate, type Row, type Machine, type Batch } from './parameterCalculator.ts'
import { assert, pick, prepareBatch } from './parameterBatch.ts'

export type { Row, Machine, Batch }
export { calculate, prepareBatch }

export function initParameters(s: Store) {
  const db = s.db
  db.exec(`CREATE TABLE IF NOT EXISTS parameters(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE,rev INTEGER NOT NULL DEFAULT 1,body TEXT NOT NULL);
 CREATE TRIGGER IF NOT EXISTS vehicle_tag_insert AFTER INSERT ON docs WHEN NEW.kind='bindings' AND substr(NEW.key,1,8)='vehicle:' BEGIN UPDATE parameters SET rev=rev+1 WHERE name=substr(NEW.key,9); END;
 CREATE TRIGGER IF NOT EXISTS vehicle_tag_delete AFTER DELETE ON docs WHEN OLD.kind='bindings' AND substr(OLD.key,1,8)='vehicle:' BEGIN UPDATE parameters SET rev=rev+1 WHERE name=substr(OLD.key,9); END;`)
  if (!s.demo || s.read('migration', 'parameters1')) return
  db.exec('BEGIN IMMEDIATE')
  try {
    const samples: Row[] = JSON.parse(readFileSync(new URL('examples.json', import.meta.url), 'utf8'))
    const add = db.prepare('INSERT OR IGNORE INTO parameters(name,body) VALUES(?,?)')
    for (const { name, platform, ...data } of samples) {
      add.run(name, JSON.stringify(data))
      if (platform && !s.read('bindings', 'vehicle:' + name)) {
        const tag = s.db
          .prepare("SELECT key,body FROM docs WHERE kind='platforms'")
          .all()
          .find((row) => tagKey(JSON.parse(String(row.body)).name) === tagKey(platform))
        const id = tag ? String(tag.key) : s.saveTag({ id: '', name: platform, prefixes: [] }).id
        s.bind('vehicle', name, id)
      }
    }
    // Minimal paired demos without inventing powertrain specifications.
    for (const id of ['SIM-A-0001', 'SIM-ROPS', 'SIM-EV-CAB', 'SIM-EV-ROPS'])
      if (s.read('boms', id))
        add.run(
          id,
          JSON.stringify({
            cab: id.includes('ROPS') ? '安全架' : '驾驶室',
            engine: id.includes('EV') ? '纯电' : '柴油',
            source: '模拟数据 · 整机联查示例',
          }),
        )
    s.put('migration', 'parameters1', { done: true })
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

export function machines(s: Store): Machine[] {
  return s.db
    .prepare(
      `SELECT p.*,json_extract(t.body,'$.name') as platform FROM parameters p
 LEFT JOIN docs b ON b.kind='bindings' AND b.key='vehicle:'||p.name
 LEFT JOIN docs t ON t.kind='platforms' AND json_extract(b.body,'$.platformId')=t.key ORDER BY p.id DESC`,
    )
    .all()
    .map((r) => ({
      id: Number(r.id),
      rev: Number(r.rev),
      data: {
        ...JSON.parse(String(r.body)),
        name: r.name,
        ...(r.platform ? { platform: r.platform } : {}),
      },
    }))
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
        db.prepare('DELETE FROM parameters WHERE id=?').run(m.id)
        if (!s.read('boms', m.data.name)) s.bind('vehicle', m.data.name, '')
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
