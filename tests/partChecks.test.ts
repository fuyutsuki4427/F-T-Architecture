import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Store } from '../server/store.ts'

const old = 'DM10311010000'
const current = old + 'K'
const alternative = 'DM10311020000K'
const bom = {
  id: 'CHECK-01',
  version: 'A',
  frozen: '2026-01-01',
  items: [current, old, alternative, 'LEGACY-7'],
}

test('checks follow the complete drawing across BOMs, without changing classification or evidence', (t) => {
  const store = new Store(':memory:', false)
  t.after(() => store.db.close())
  const write = (id: string, checks: string[]) =>
    store.change('partChecks', { id, checks }, store.rev())
  store.change('import', bom, store.rev())
  store.change('import', { ...bom, id: 'CHECK-02', items: [current] }, store.rev())
  const before = store.state()
  assert.deepEqual(before.partChecks, [])
  write(current, [' 核对版本 ', '检查接口'])
  write(old, ['旧号专用'])
  write('LEGACY-7', ['未识别分类也可维护'])
  const saved = store.state()
  const byId = new Map(saved.partChecks.map((row) => [row.id, row.checks]))
  assert.deepEqual(byId.get(current), ['核对版本', '检查接口'])
  assert.deepEqual(byId.get(old), ['旧号专用'])
  assert.equal(byId.has(alternative), false)
  assert.equal(byId.size, 3)
  assert.deepEqual(saved.boms, before.boms)
  assert.deepEqual(saved.rules, before.rules)
  assert.deepEqual(saved.decisions, before.decisions)
  write(current, ['修订'])
  write(old, [])
  store.change('retire', { id: bom.id }, store.rev())
  assert.throws(() => write(old, ['失效']), /在产/)
  assert.equal(store.read('partChecks', old), null)
  assert.deepEqual(store.read('partChecks', current).checks, ['修订'])
  store.change('import', { ...bom, version: 'B' }, store.rev())
  assert.deepEqual(store.read('partChecks', 'LEGACY-7').checks, ['未识别分类也可维护'])
})

test('invalid and stale edits cannot erase existing drawing checks', (t) => {
  const store = new Store(':memory:', false)
  t.after(() => store.db.close())
  store.change('import', bom, store.rev())
  const payload = { id: current, checks: ['已有记录'] }
  store.change('partChecks', payload, store.rev())
  const rev = store.rev()
  for (const checks of [
    null,
    'x',
    [null],
    [' '],
    ['多\n行'],
    ['x'.repeat(501)],
    ['x', ' x '],
    Array(21).fill('x'),
  ])
    assert.throws(() => store.change('partChecks', { id: current, checks }, rev), /检查事项/)
  assert.throws(() => store.change('partChecks', { ...payload, id: '311' }, rev), /在产/)
  assert.throws(() => store.change('partChecks', { id: current, checks: [] }, rev - 1), /数据已更新/)
  assert.equal(store.rev(), rev)
  assert.deepEqual(store.state().partChecks, [payload])
})
