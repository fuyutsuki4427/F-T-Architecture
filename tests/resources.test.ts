import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Store } from '../server/store.ts'

const original = 'DM10311010000K',
  corrected = 'DM10311010000',
  linked = 'DM10312010000K'
const first = { id: 'T01', version: 'S', items: [original, original, linked] }
const second = { id: 'T02', version: 'A', items: [original, linked] }
const edit = { ...first, original: first.id, confirmed: first.id, platformId: '', version: 'S转A' }
const rename = {
  original,
  confirmed: original,
  id: corrected,
  affected: 2,
  platformId: 'auto',
  version: 'S',
}

test('one version per exact drawing, independent of vehicle statuses, imports and retirement', (t) => {
  const s = new Store(':memory:', false)
  t.after(() => s.db.close())
  const write = (action: string, payload: unknown) => s.change(action, payload, s.rev())
  write('import', first)
  write('import', second)
  assert.deepEqual(s.state().partVersions, [])
  const update = { ...rename, id: original }
  for (const version of ['', undefined, 'V1', 'S 转 A', 'a', null, 1])
    assert.throws(() => write('editPart', { ...update, version }), /当前版本/)
  assert.throws(() => write('editPart', { ...update, confirmed: '' }), /确认/)
  assert.throws(() => write('editPart', { ...update, affected: 3 }), /引用范围/)
  const rev = s.rev()
  for (const version of ['S', 'S转A', 'A']) {
    write('editPart', { ...update, version })
    assert.deepEqual(s.state().partVersions, [{ id: original, version }])
    assert.throws(() => write('editPart', { ...update, version }), /没有修改/)
  }
  assert.throws(() => s.change('editPart', update, rev), /已更新/)
  assert.deepEqual(s.state().boms, [first, second])
  for (const b of [first, second]) {
    assert.equal(s.history(b.id).length, 0)
    write('retire', b)
  }
  write('import', { ...second, items: [corrected] })
  assert.throws(
    () =>
      write('editPart', {
        ...rename,
        original: corrected,
        confirmed: corrected,
        id: original,
        affected: 1,
      }),
    /维护记录/,
  )
  write('import', first)
  write('import', { ...first, version: 'S转A' })
  assert.deepEqual(s.state().partVersions, [{ id: original, version: 'A' }])
})

test('only the three versions are writable, including on legacy databases', (t) => {
  const s = new Store(':memory:', false)
  t.after(() => s.db.close())
  const legacy = { ...first, version: 'V2', frozen: '2025-01-01' }
  s.put('boms', legacy.id, legacy)
  assert.equal(s.state().boms[0].version, '')
  assert.ok(!('frozen' in s.state().boms[0]))
  for (const version of ['', undefined, 's', 'S 转 A', 'S转A ', 'V1', 'B', 42]) {
    for (const action of ['import', 'editVehicle'])
      assert.throws(() => s.change(action, { ...edit, version }, 0), /当前版本/)
  }
  assert.deepEqual(s.read('boms', first.id), legacy)
  assert.equal(s.history(first.id).length, 0)
  s.change('editVehicle', edit, 0)
  assert.deepEqual(s.history(first.id)[0].bom, legacy)
  assert.equal(s.state().boms[0].version, 'S转A')
  s.change('import', first, 1)
  s.change('import', second, 2)
  assert.deepEqual(s.state().boms, [first, second])
})

test('vehicle edits require confirmation, preserve prior IDs in history and reject stale or conflicting writes', (t) => {
  const s = new Store(':memory:', false)
  t.after(() => s.db.close())
  s.change('platform', { name: '平台甲', prefixes: [] }, 0)
  const platformId = s.state().platforms[0].id
  s.change('import', { ...first, platformId }, 1)
  s.change('import', second, 2)
  for (const bad of [
    { confirmed: '' },
    { id: second.id },
    { items: [] },
    { platformId: 'missing' },
    { original: 'missing', confirmed: 'missing' },
  ])
    assert.throws(() => s.change('editVehicle', { ...edit, ...bad }, 3))
  assert.equal(s.history(first.id).length, 0)
  s.change('editVehicle', { ...edit, platformId }, 3)
  assert.throws(() => s.change('editVehicle', edit, 3), /已更新/)
  s.change('editVehicle', { ...edit, id: 'T03', platformId, items: [corrected, linked] }, 4)
  assert.equal(s.read('boms', first.id), null)
  assert.deepEqual(s.read('boms', 'T03').items, [corrected, linked])
  assert.deepEqual(s.read('boms', second.id), second)
  assert.deepEqual(
    s.history('T03').map((h) => [h.bom.id, h.bom.version]),
    [
      ['T01', 'S转A'],
      ['T01', 'S'],
    ],
  )
  assert.deepEqual(s.state().bindings, [{ type: 'vehicle', key: 'T03', platformId }])
})

test('part correction updates every occurrence and related knowledge atomically but keeps plan snapshots', (t) => {
  const s = new Store(':memory:', false)
  t.after(() => s.db.close())
  const write = (action: string, payload: unknown) => s.change(action, payload, s.rev())
  write('import', first)
  write('import', second)
  write('editPart', { ...rename, id: original })
  write('bind', { type: 'part', keys: [original], platformId: '' })
  write('partChecks', { id: original, checks: ['核对支承'] })
  const decision = { left: linked, right: original, state: '条件匹配', note: '检查' }
  write('decision', decision)
  const plan = { name: '方案', base: first, items: first.items, focus: original }
  write('plan', plan)
  const before = s.state()
  for (const bad of [
    { confirmed: '' },
    { affected: 1 },
    { id: linked },
    { id: 'DM10320010000K' },
    { platformId: 'missing' },
  ]) {
    assert.throws(() => write('editPart', { ...rename, ...bad }))
    assert.deepEqual(s.state(), before)
    assert.equal(s.history(first.id).length, 0)
  }
  write('editPart', { ...rename, platformId: '' })
  const after = s.state()
  assert.deepEqual(
    after.boms.map((b) => b.items),
    [
      [corrected, corrected, linked],
      [corrected, linked],
    ],
  )
  assert.deepEqual(after.partChecks, [{ id: corrected, checks: ['核对支承'] }])
  assert.deepEqual(after.partVersions, [{ id: corrected, version: 'S' }])
  assert.deepEqual(after.bindings, [{ type: 'part', key: corrected, platformId: '' }])
  assert.deepEqual(after.decisions, [{ ...decision, right: corrected }])
  assert.deepEqual(after.plans, [plan])
  for (const b of [first, second]) assert.deepEqual(s.history(b.id)[0].bom, b)
})

test('demo upgrade updates unchanged fixtures only and never repeats', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ta-version-'))
  const file = join(dir, 'demo.sqlite')
  let db = new Store(file, true)
  try {
    const [a, b] = db.state().boms
    const ids = new Set(db.state().boms.flatMap((bom) => bom.items))
    assert.equal(db.state().partVersions.length, ids.size)
    assert.ok(db.state().partVersions.every((r) => ids.has(r.id) && r.version === 'A'))
    const id = a.items[0]
    db.change(
      'editPart',
      {
        original: id,
        id,
        confirmed: id,
        platformId: 'auto',
        version: 'S转A',
        affected: db.state().boms.filter((bom) => bom.items.includes(id)).length,
      },
      db.rev(),
    )
    const legacy = { ...a, version: 'V1', frozen: '2026-01-01' }
    db.put('boms', a.id, legacy)
    db.put('boms', b.id, { ...legacy, id: b.id, items: [original] })
    db.db.exec("DELETE FROM docs WHERE kind='migration' AND key='bomStatusV1'")
    db.db.close()
    db = new Store(file, true)
    assert.deepEqual(db.read('boms', a.id), a)
    assert.equal(db.read('partVersions', id).version, 'S转A')
    assert.equal(db.read('boms', b.id).version, 'V1')
    assert.deepEqual(db.history(a.id)[0].bom, legacy)
    const rev = db.rev()
    db.db.close()
    db = new Store(file, true)
    assert.equal(db.rev(), rev)
    assert.equal(db.history(a.id).length, 1)
  } finally {
    if (db.db.isOpen) db.db.close()
    rmSync(dir, { recursive: true })
  }
})

test('import applies defaultPartVersion, explicit partVersions and partBindings atomically', (t) => {
  const s = new Store(':memory:', false)
  t.after(() => s.db.close())
  const write = (action: string, payload: unknown) => s.change(action, payload, s.rev())
  write('platform', { name: '平台甲', prefixes: ['DM10'] })
  const platformId = s.state().platforms[0].id
  const third = 'XY99313010000K'
  const fourth = 'XY99314010000K'
  const legacyUnversioned = 'XY99315010000K'

  // Legacy/unversioned import without defaults keeps partVersions untouched
  write('import', { id: 'LEGACY', version: 'A', items: [legacyUnversioned] })
  assert.deepEqual(s.state().partVersions, [])

  // Guided import: default 全A, individual override to S转A, plus manual platform completion
  write('import', {
    id: 'T10',
    version: 'A',
    platformId,
    items: [original, original, linked, third, legacyUnversioned],
    defaultPartVersion: 'A',
    partVersions: { [linked]: 'S转A' },
    partBindings: { [third]: platformId },
  })
  const versionsAfterT10 = new Map(s.state().partVersions.map((r) => [r.id, r.version]))
  assert.equal(versionsAfterT10.get(original), 'A')
  assert.equal(versionsAfterT10.get(linked), 'S转A')
  assert.equal(versionsAfterT10.get(third), 'A')
  // Existing active unversioned assembly is NOT auto-assigned by defaultPartVersion
  assert.equal(versionsAfterT10.has(legacyUnversioned), false)
  assert.ok(
    s.state().bindings.some((b) => b.type === 'part' && b.key === third && b.platformId === platformId),
  )

  // Updating T10 with defaultPartVersion 'S' only assigns 'S' to brand-new fourth, and allows explicit completion of legacyUnversioned
  write('import', {
    id: 'T10',
    version: 'S',
    platformId,
    items: [original, linked, third, fourth, legacyUnversioned],
    defaultPartVersion: 'S',
    partVersions: { [legacyUnversioned]: 'S', [original]: 'A' },
    partBindings: { [third]: 'auto', [fourth]: '' },
  })
  const versionsAfterUpdate = new Map(s.state().partVersions.map((r) => [r.id, r.version]))
  assert.equal(versionsAfterUpdate.get(original), 'A')
  assert.equal(versionsAfterUpdate.get(linked), 'S转A')
  assert.equal(versionsAfterUpdate.get(third), 'A')
  assert.equal(versionsAfterUpdate.get(fourth), 'S')
  assert.equal(versionsAfterUpdate.get(legacyUnversioned), 'S')
  assert.ok(!s.state().bindings.some((b) => b.type === 'part' && b.key === third))
  assert.ok(s.state().bindings.some((b) => b.type === 'part' && b.key === fourth && b.platformId === ''))

  // Invalid payloads roll back atomically without mutating BOM, partVersions, bindings or rev
  const before = s.state()
  const badPayloads = [
    { id: 'T11', version: 'A', items: [original], defaultPartVersion: 'B' },
    { id: 'T11', version: 'A', items: [original], partVersions: { [original]: 'S' } }, // cannot overwrite existing A
    { id: 'T11', version: 'A', items: [original], partVersions: { [fourth]: 'A' } }, // not in items
    { id: 'T11', version: 'A', items: [original], partVersions: { [original]: 'X' } },
    { id: 'T11', version: 'A', items: [original], partBindings: { [original]: 'missing' } },
    { id: 'T11', version: 'A', items: [original], partBindings: { [fourth]: platformId } }, // not in items
  ]
  for (const payload of badPayloads) {
    assert.throws(() => write('import', payload))
    assert.deepEqual(s.state(), before)
  }
})
