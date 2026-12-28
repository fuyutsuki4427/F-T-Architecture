import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parse, bundles, links, impacts, followPaths, indexBoms, diff, code } from '../server/domain.ts'
import { generate, initial } from '../server/fixtures.ts'
import { Store } from '../server/store.ts'
import { platformIndex } from '../server/platforms.ts'
const store = new Store(':memory:', true),
  s = store.state(),
  idx = indexBoms(s.boms),
  base = s.boms[0],
  item = base.items[0],
  swap = idx.byCode.get('311')![1]
const newer = [swap, ...base.items.slice(1)]
const mini = (id: string, items: string[]) => ({ id, items, version: 'S' })
test('demo comparison and platform ordering work without Array.toSorted', (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'toSorted')!
  t.after(() => { Object.defineProperty(Array.prototype, 'toSorted', descriptor) })
  Reflect.deleteProperty(Array.prototype, 'toSorted')
  const platforms = platformIndex(s, idx)
  const target = platforms.vehicle(base.id)
  assert.ok(target)
  const ids = idx.byCode.get('311')!
  const refs = idx.byId.get(item)!
  const original = [...ids]
  const originalRefs = [...refs]
  assert.deepEqual(diff(base.items, [...base.items].reverse()), [])
  assert.deepEqual(diff([ids[1], ids[0], ids[0]], [ids[0], ids[1]])[0].from, [ids[1], ids[0], ids[0]])
  assert.notEqual(platforms.sortParts(ids, target), ids)
  assert.notEqual(platforms.orderRefs(refs, target), refs)
  assert.deepEqual(ids, original)
  assert.deepEqual(refs, originalRefs)
})
test('600 original configurations plus three examples, all classified', () => {
  assert.equal(new Set(s.boms.map((b) => b.items.join('|'))).size, 603)
  assert.equal(s.boms.filter((b) => b.items.length === 40).length, 600)
  assert.equal(s.dict.length, 172)
  assert.ok(s.boms.every((b) => b.items.every((i) => s.dict.some((c) => c.code === code(i)))))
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
  assert.throws(() => db.change('import', { ...base, version: 'V1' }, 1))
  assert.equal(db.history(base.id).length, 0)
  db.change('import', { ...base, items: newer, version: 'S转A' }, 1)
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

test('variant links exclude absent alternatives but retain missing parts of the same system', () => {
  for (const id of ['SIM-A-0001', 'SIM-EV-CAB', 'SIM-ROPS', 'SIM-EV-ROPS']) {
    const { items } = s.boms.find((b) => b.id === id)!
    for (const item of items) {
      const rows = links(item, items, initial, idx, [])
      assert.ok(rows.length && rows.every((r) => r.id && r.n > 0), id + ' ' + code(item))
    }
    if (id.includes('EV')) {
      const bat = items.find((x) => code(x) === '243')!
      const missing = items.filter((x) => code(x) !== '244')
      assert.ok(
        links(bat, missing, initial, idx, []).some(
          (r) => r.target === '244' && r.status === '清单未列',
        ),
      )
      assert.ok(bundles(bat, items, initial, idx).some((g) => g.exact && g.complete))
    }
    if (id.endsWith('ROPS')) {
      const frame = items.find((x) => code(x) === '461')!
      assert.deepEqual(
        links(frame, items, initial, idx, [])
          .map((e) => e.target)
          .sort(),
        ['441', '452', '455', '620'],
      )
      assert.ok(
        links(
          frame,
          items.filter((x) => code(x) !== '620'),
          initial,
          idx,
          [],
        ).some((e) => e.target === '620' && !e.id),
      )
    }
  }
})

test('user-defined checks stay visible even when the corresponding preset would be filtered', () => {
  const seat = base.items.find((i) => code(i) === '441')!
  const rule = { a: '441', b: '461', kind: '自定义', check: '核对补充清单' }
  assert.equal(links(seat, base.items, [rule], idx, [])[0].status, '清单未列')
})
