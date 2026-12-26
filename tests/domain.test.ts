import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parse, bundles, links, impacts, followPaths, indexBoms, diff, code } from '../server/domain.ts'
import { generate, initial } from '../server/fixtures.ts'
import { Store } from '../server/store.ts'
const store = new Store(':memory:', true),
  s = store.state(),
  idx = indexBoms(s.boms),
  base = s.boms[0],
  item = base.items[0],
  swap = idx.byCode.get('311')![1]
const newer = [swap, ...base.items.slice(1)]
const mini = (id: string, items: string[]) => ({ id, items, frozen: '2026-01-01', version: '1' })
test('600 unique configurations, 40 positions each, all classified', () => {
  assert.equal(new Set(s.boms.map((b) => b.items.join('|'))).size, 600)
  assert.equal(s.dict.length, 172)
  assert.ok(
    s.boms.every(
      (b) => b.items.length === 40 && b.items.every((i) => s.dict.some((c) => c.code === code(i))),
    ),
  )
  assert.ok(
    initial.every((r) => s.dict.some((d) => d.code === r.a) && s.dict.some((d) => d.code === r.b)),
  )
})
test('parse: old numbers, duplicates, group 40, malformed paste', () => {
  const r = parse(
    '0000401000000\r\n\r\n0000401000000\n0000401010000K\n0000402010000K\nA/5\n@DB/X\nA\tB\n总成号\nABCD301010000K',
    new Map(s.dict.map((x) => [x.code, x])),
  )
  assert.equal(r[0].id, '0000401000000')
  assert.equal(r[1].row, 3)
  assert.ok(r[1].flags.includes('重复行'))
  assert.ok(r[2].flags.includes('同类多号'))
  assert.equal(r.filter((x) => x.invalid).length, 4)
  assert.ok(r[8].flags.includes('未识别'))
  assert.notEqual(
    s.dict.find((x) => x.code === '401')?.module,
    s.dict.find((x) => x.code === '402')?.module,
  )
})
test('different K suffixes stay distinct, multiplicity is significant', () => {
  assert.equal(diff([item], [item.slice(0, -1)]).length, 1)
  assert.equal(diff([item, item], [item]).length, 1)
  assert.equal(diff([item, swap], [swap, item]).length, 0)
})
test('symmetric engineering links, history not compatibility, no false duplicates', () => {
  const t = indexBoms([mini('x', [item, item, base.items[1], base.items[1]])])
  const e = links(item, base.items, initial, t, [])
  assert.equal(e.length, 7)
  assert.equal(e[0].n, 1)
  assert.equal(e[0].total, 1)
  assert.equal(e[0].status, '历史有搭配')
  assert.equal(links(base.items[1], base.items, initial, t, [])[0].id, item)
})
test('swap reveals mismatched combinations and two-hop checks', () => {
  const e = impacts(base.items, newer, initial, idx, [])
  assert.equal(e.out.length, 7)
  assert.equal(e.out[0].n, 0)
  assert.ok(e.out[0].options.length > 0)
  assert.ok(
    followPaths(['311'], newer.map(code), initial).some((x) => x.via === '422' && x.end === '421'),
  )
  assert.equal(impacts(base.items, base.items.slice(1), initial, idx, []).out[0].status, '源件移除')
})
test('manual conflict has priority even with observed co-occurrence', () => {
  const e = links(item, base.items, initial, idx, [
    { left: base.items[1], right: item, state: '已知不匹配', note: '版本限制' },
  ])[0]
  assert.equal(e.status, '已知不匹配')
  assert.ok(e.n)
})
test('pairwise evidence never creates a synthetic whole configuration', () => {
  const a = base.items[1],
    b = base.items[6]
  const t = indexBoms([mini('x', [item, a]), mini('y', [item, b])])
  const rows = links(item, [item, a, b], initial, t, [])
  assert.equal(rows.filter((e) => e.n === 1).length, 2)
  assert.ok(!bundles(item, [item, a, b], initial, t).some((v) => v.exact))
  assert.ok(bundles(item, base.items, initial, idx).some((v) => v.exact && v.complete))
})
test('whole-set change restores common evidence and respects missing/multiple positions', () => {
  const set = bundles(swap, newer, initial, idx)[0]
  const changed = newer.map((i) => set.eligible.find((e) => e.from[0] === i)?.to[0] || i)
  assert.ok(bundles(swap, changed, initial, idx).some((v) => v.exact))
  for (const list of [newer.filter((i) => code(i) !== '312'), [...newer, newer[1]]]) {
    assert.ok(!bundles(swap, list, initial, idx)[0].eligible.some((x) => x.c === '312'))
  }
})
test('clean store, original snapshot, optimistic lock, stale update rollback, retired resources excluded', () => {
  const db = new Store(':memory:', false)
  assert.equal(db.state().boms.length, 0)
  db.change('import', base, 0)
  assert.throws(() => db.change('import', base, 0))
  assert.throws(() => db.change('import', { ...base, frozen: '2024-01-01' }, 1))
  assert.equal(db.history(base.id).length, 0)
  db.change('import', { ...base, items: newer, version: '2' }, 1)
  assert.deepEqual(db.history(base.id)[0].bom, base)
  db.change('plan', { name: 'trial', base, items: newer, focus: swap }, 2)
  assert.equal(db.state().boms.length, 1)
  db.change('retire', { id: base.id }, 3)
  assert.equal(db.state().boms.length, 0)
  assert.deepEqual(db.state().plans[0].base, base)
})
test('1500 configuration index, changes and clipboard output', () => {
  const b = generate(1500),
    t = indexBoms(b)
  assert.deepEqual(
    t.byId.get(item),
    b.filter((x) => x.items.includes(item)),
  )
  const clip = base.items.join('\r\n')
  assert.deepEqual(
    parse(clip, new Map()).map((x) => x.id),
    base.items,
  )
  assert.equal(impacts(base.items, newer, initial, t, []).out.length, 7)
})
test('reject unsafe data or malformed requests, validate new relation pairs', () => {
  const db = new Store(':memory:', false)
  for (const x of [['@DB/01'], ['a\tb'], [''], []])
    assert.throws(() => db.change('import', { ...base, items: x }, 0))
  assert.throws(() => db.change('rule', { a: '311', b: '311', check: 'x', kind: 'y' }, 0))
  db.change('rule', { a: '311', b: '100', check: 'x', kind: 'y' }, 0)
  assert.equal(db.state().rules.length, initial.length + 1)
})
