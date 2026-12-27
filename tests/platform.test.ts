import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Store } from '../server/store.ts'
import { indexBoms } from '../server/domain.ts'
import { platformIndex, prefixOf } from '../server/platforms.ts'
const ids = ['WX3X311010000K', 'WX4B311020000K', 'AA99311010000K', 'OLD-1']
const bom = { id: 'M001', items: ids, version: 'S' }
function fixture() {
  const db = new Store(':memory:', false)
  assert.equal(db.state().platforms.length, 0)
  const write = (action: string, p: any) => db.change(action, p, db.rev())
  write('platform', { name: '  轻型   WX ', prefixes: ['wx3x', 'WX4B'] })
  const a = db.state().platforms[0].id
  write('platform', { name: '试验平台', prefixes: ['AA99'] })
  const b = db.state().platforms.find((t) => t.id !== a)!.id
  const read = () => {
    const s = db.state()
    return platformIndex(s, indexBoms(s.boms))
  }
  return { db, write, read, a, b }
}
test('normalized labels, reserved prefixes, reusable ids and rename propagation', () => {
  const { db, write, read, a, b } = fixture()
  assert.equal(read().title(a), '轻型 WX')
  assert.throws(() => write('platform', { name: '轻型 ｗｘ', prefixes: [] }), /同名/)
  assert.throws(() => write('platform', { name: '空', prefixes: ['wx3x'] }), /已归属/)
  assert.throws(() => write('platform', { name: ' ', prefixes: [] }))
  assert.throws(() => write('platform', { name: '方', prefixes: ['AAA'] }))
  assert.equal(db.rev(), 2)
  write('import', { ...bom, platformId: a })
  write('plan', { name: 'a', base: bom, items: ids, focus: ids[0], platformId: b })
  write('platform', { id: b, name: '试验平台 II', prefixes: ['AA99'] })
  const plan = db.state().plans[0]
  assert.equal(read().title(plan.platformId!), '试验平台 II')
  assert.equal(read().vehicle(bom.id), a)
  assert.equal(read().relation(ids[0], plan.platformId!), '跨平台')
  assert.equal(read().relation(ids[0], a), '同平台')
  assert.deepEqual(plan.items, ids)
})
test('unknown stays unknown, manual assignment overrides multiple prefix mapping and restores it', () => {
  const { write, read, a, b } = fixture()
  write('import', { ...bom, platformId: b })
  assert.equal(prefixOf('WX3X311010000'), 'WX3X')
  assert.equal(prefixOf('WX3XOLD'), '')
  assert.equal(read().origin(ids[1]), a)
  assert.equal(read().relation(ids[3], a), '未判定')
  assert.equal(read().relation(ids[0], ''), '未判定')
  const mark = (platformId: string) =>
    write('bind', { type: 'part', keys: [ids[0], ids[3]], platformId })
  mark(b)
  assert.equal(read().origin(ids[0]), b)
  assert.equal(read().origin(ids[3]), b)
  mark('')
  assert.equal(read().origin(ids[0]), '')
  mark('auto')
  assert.equal(read().origin(ids[0]), a)
  assert.equal(read().origin(ids[3]), '')
})
test('updates and retirement keep assignment and exclude inactive evidence; failed batch rolls back', () => {
  const { db, write, read, a, b } = fixture()
  write('import', { ...bom, platformId: b })
  write('import', { ...bom, id: 'M2', platformId: a })
  write('import', { ...bom, items: [...ids, ids[0]], version: 'A' })
  assert.equal(read().vehicle(bom.id), b)
  assert.equal(read().uses(ids[0], b), 1)
  assert.deepEqual(read().sortParts([ids[0], ids[2]], b), [ids[2], ids[0]])
  assert.equal(read().orderRefs(db.state().boms, b)[0].id, bom.id)
  const rev = db.rev()
  assert.throws(() => write('bind', { type: 'vehicle', keys: [bom.id, 'missing'], platformId: a }))
  assert.throws(() => write('import', { ...bom, platformId: 'missing' }))
  assert.equal(db.rev(), rev)
  assert.equal(read().vehicle(bom.id), b)
  assert.equal(db.history(bom.id).length, 1)
  write('bind', { type: 'vehicle', keys: [bom.id, 'M2'], platformId: b })
  assert.equal(read().uses(ids[0], b), 2)
  assert.equal(read().origin(ids[0]), a)
  write('retire', { id: bom.id })
  assert.equal(read().uses(ids[0], b), 1)
})
test('v0.2 migration keeps legacy records intact and runs only once', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ta-tag-')),
    file = join(dir, 'sandbox.sqlite')
  let db = new Store(file, true)
  try {
    const old = db.state().boms[0]
    const plan = { name: '旧方案', base: old, items: old.items, focus: old.items[0] }
    db.change('plan', plan, db.rev())
    db.db.exec(
      "DELETE FROM docs WHERE kind IN ('bindings','platforms','migration') OR (kind='boms' AND key IN ('SIM-ROPS','SIM-EV-CAB','SIM-EV-ROPS'))",
    )
    db.db.close()
    db = new Store(file, true)
    assert.deepEqual(db.state().plans, [plan])
    assert.deepEqual(db.state().boms[0], old)
    assert.equal(db.state().bindings.filter((r) => db.read('boms', r.key)).length, 603)
    db.change('bind', { type: 'vehicle', keys: [old.id], platformId: '' }, db.rev())
    db.db.close()
    db = new Store(file, true)
    assert.equal(db.state().bindings.filter((r) => db.read('boms', r.key)).length, 602)
    assert.deepEqual(db.state().plans, [plan])
  } finally {
    if (db.db.isOpen) db.db.close()
    rmSync(dir, { recursive: true })
  }
})

test('case upgrade preserves custom rules, existing vehicle IDs and retired cases', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ta-cases-')),
    file = join(dir, 'sandbox.sqlite')
  let db = new Store(file, true)
  try {
    const custom = { a: '461', b: '441', kind: '自定义', check: '保留此条' }
    db.change('rule', custom, db.rev())
    db.change('import', { ...bom, id: 'SIM-ROPS' }, db.rev())
    db.change('retire', { id: 'SIM-EV-CAB' }, db.rev())
    db.db.exec("DELETE FROM docs WHERE kind='migration' AND key='variants-v1'")
    db.db.close()
    db = new Store(file, true)
    assert.deepEqual(db.read('boms', 'SIM-ROPS'), { ...bom, id: 'SIM-ROPS' })
    assert.deepEqual(db.read('rules', '441|461'), custom)
    assert.equal(db.read('boms', 'SIM-EV-CAB'), null)
    const rev = db.rev()
    db.db.close()
    db = new Store(file, true)
    assert.equal(db.rev(), rev)
  } finally {
    if (db.db.isOpen) db.db.close()
    rmSync(dir, { recursive: true })
  }
})
