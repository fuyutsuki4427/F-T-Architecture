import { Object3D, Vector3 } from 'three'
import { articulateHood } from '../src/bonnet.ts'

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { generate, initial, variants } from '../server/fixtures.ts'
import { code, electricCodes, dieselCodes } from '../server/domain.ts'
import { views, assemblies, anchors, pickKeys, isElectric } from '../src/assemblies.ts'
const data = readFileSync(new URL('../assets/tractor.glb', import.meta.url))
const glb = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)))
const ids = Object.keys(assemblies)
const baseIds = generate(1)[0].items.map(code)
const extraIds = [...electricCodes, '461', '452', '620']
for (const [filename, expected] of [
  ['tractor', baseIds],
  ['options', extraIds],
] as const)
  test(filename + ' has exactly the required pickable assemblies with finite geometry', () => {
    const data = readFileSync(new URL('../assets/' + filename + '.glb', import.meta.url))
    const glb = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)))
    const groups = glb.scenes[glb.scene].nodes as number[]
    assert.ok(!glb.buffers.some((b: { uri?: string }) => b.uri))
    assert.equal(glb.images?.length ?? 0, 0)
    assert.equal(glb.cameras?.length ?? 0, 0)
    if (filename === 'options') assert.ok(data.length < 3 * 1024 * 1024 && glb.meshes.length < 85)
    assert.equal(data.toString('ascii', 0, 4), 'glTF')
    assert.equal(data.readUInt32LE(4), 2)
    assert.equal(data.readUInt32LE(8), data.length)
    assert.equal(groups.length, expected.length)
    assert.deepEqual(groups.map((i) => glb.nodes[i].extras.assembly).sort(), expected.toSorted())
    for (const i of groups) {
      const group = glb.nodes[i]
      assert.ok(group.children.length)
      for (const j of group.children) {
        const node = glb.nodes[j]
        assert.ok(node.name.startsWith(group.extras.assembly + '_'))
        const primitive = glb.meshes[node.mesh].primitives[0]
        const pos = glb.accessors[primitive.attributes.POSITION]
        assert.ok(pos.count > 2 && pos.min.every(Number.isFinite) && pos.max.every(Number.isFinite))
        assert.ok(glb.accessors[primitive.indices].count % 3 === 0)
      }
    }
  })
test('every simulated BOM position has a system view and individual isolation', () => {
  const system = new Set([...views.slice(1, 6), views[9]].flatMap((v) => v.codes))
  assert.deepEqual([...system].sort(), ids.sort())
  assert.deepEqual([...baseIds, ...extraIds].sort(), ids.toSorted())
  for (const b of generate()) assert.deepEqual(b.items.map(code).sort(), baseIds.toSorted())
  for (const b of variants()) {
    const list = b.items.map(code)
    const ev = b.id.includes('EV')
    assert.equal(isElectric(list), ev)
    assert.equal(isElectric([...list, '100']), false)
    assert.ok(list.every((c) => system.has(c)))
    assert.equal(list.includes('461'), b.id.endsWith('ROPS'))
    assert.equal(list.includes('451'), !list.includes('461'))
    for (const c of electricCodes) assert.equal(list.includes(c), ev)
    for (const c of dieselCodes) assert.equal(list.includes(c), !ev)
    assert.equal(pickKeys(9, '243', []).filter((c) => list.includes(c)).length, ev ? 7 : 0)
  }
  for (const c of ids) assert.deepEqual(pickKeys(7, c, []), [c])
  for (const c of ['320', '340', '477', '455']) assert.equal(anchors[c].length, 3)
})
test('front axle view includes each direct link; unrelated parts stay hidden', () => {
  const target = initial.filter((r) => r.a === '311').map((r) => r.b)
  const selected = pickKeys(6, '311', target)
  assert.equal(selected.length, 8)
  assert.ok(selected.includes('422') && !selected.includes('451'))
})

function assembly(id: string) {
  const node = glb.nodes.find((n: { name: string }) => n.name === 'TA_' + id)
  const root = new Object3D()
  root.userData = node.extras
  for (const index of node.children) {
    const child = new Object3D()
    child.name = glb.nodes[index].name
    root.add(child)
  }
  return root
}
test('bonnet and lamp carrier share the hinge, telescopic props stay anchored and reset', () => {
  const hood = assembly('471'),
    lights = assembly('478')
  const base = new Vector3().fromArray(hood.userData.strutBase)
  const tip = new Vector3().fromArray(hood.userData.strutTip)
  const pivot = new Vector3().fromArray(hood.userData.hinge)
  const barrel = hood.getObjectByName('471_stay')!,
    rod = hood.getObjectByName('471_piston')!
  assert.deepEqual(hood.userData.hinge, lights.userData.hinge)
  for (const open of [0.2, 0.6, 1, 0.72, 0, 1, 0]) {
    for (const node of [hood, lights]) {
      node.position.set(0, 0, 0)
      articulateHood(node, open)
      node.updateMatrixWorld()
      assert.ok(node.localToWorld(pivot.clone()).distanceTo(pivot) < 1e-6)
    }
    assert.deepEqual(hood.matrixWorld.elements, lights.matrixWorld.elements)
    const end = hood.localToWorld(tip.clone())
    assert.ok(barrel.localToWorld(base.clone()).distanceTo(base) < 1e-6)
    assert.ok(rod.localToWorld(tip.clone()).distanceTo(end) < 1e-6)
    const axis = end.clone().sub(base).normalize()
    for (const child of [barrel, rod]) {
      const dir = tip.clone().sub(base).transformDirection(child.matrixWorld)
      assert.ok(axis.dot(dir) > 0.99999)
    }
    const stretch = end.distanceTo(base) / tip.distanceTo(base)
    if (open) assert.ok(stretch > 1 && stretch < 1.7)
    else assert.ok(Math.abs(stretch - 1) < 1e-6)
  }
})

test('embedded tyre geometry touches the ground, front and rear rims are concentric with spindles', () => {
  const offset = 28 + data.readUInt32LE(12)
  function points(name: string) {
    const mesh = glb.meshes[glb.nodes.find((n: { name: string }) => n.name === name).mesh]
    const attr = glb.accessors[mesh.primitives[0].attributes.POSITION]
    const buf = glb.bufferViews[attr.bufferView]
    assert.equal(attr.componentType, 5126)
    return Array.from({ length: attr.count }, (_, i) => {
      const x = offset + (buf.byteOffset || 0) + (attr.byteOffset || 0) + i * (buf.byteStride || 12)
      return new Vector3(data.readFloatLE(x), data.readFloatLE(x + 4), data.readFloatLE(x + 8))
    })
  }
  for (const [c, x, h] of [
    ['320', -1.34, 0.717],
    ['340', 1.28, 0.938],
  ] as const) {
    const tire = points(c + '_lug')
    for (const sign of [1, -1]) {
      const half = tire.filter((p) => p.z * sign > 0)
      assert.ok(half.length > 1000)
      assert.ok(Math.abs(Math.min(...half.map((p) => p.y))) < 0.002)
      assert.ok(Math.abs(Math.max(...half.map((p) => p.y)) - 2 * h) < 0.01)
      const axle = c === '320' ? '311' : sign === 1 ? '391' : '392'
      const radial = (p: Vector3) => Math.hypot(p.x - x, p.y - h) / h
      // Compare the actual mounting faces, ignoring the outboard flange bolts.
      const rim = points(c + '_rim').filter((p) => sign * p.z > 0 && Math.abs(radial(p) - 0.23) < 0.001)
      const hub = points(axle + '_gun').filter(
        (p) => sign * p.z > 0.96 && Math.abs(radial(p) - 0.229) < 0.001,
      )
      for (const ring of [rim, hub]) {
        assert.ok(ring.length >= 32)
        for (const [key, center] of [
          ['x', x],
          ['y', h],
        ] as const) {
          const values = ring.map((p) => p[key])
          assert.ok(Math.abs((Math.max(...values) + Math.min(...values)) / 2 - center) < 1e-4)
        }
      }
      const gap = Math.min(...rim.map((p) => sign * p.z)) - Math.max(...hub.map((p) => sign * p.z))
      assert.ok(Math.abs(gap) < 0.0001, 'rim-to-hub gap ' + gap)
    }
  }
})
test('tractor stays self contained and within the offline viewer resource budget', () => {
  assert.ok(!glb.buffers.some((b: { uri?: string }) => b.uri))
  assert.equal(glb.images?.length ?? 0, 0)
  assert.ok(data.byteLength < 16 * 1024 * 1024)
  assert.ok(glb.meshes.length < 350)
  assert.equal(glb.cameras?.length ?? 0, 0)
})

test('internal layout keeps running gear and lines in place and excludes exterior components', () => {
  const keep = pickKeys(8, '311', [])
  assert.equal(keep.filter((c) => baseIds.includes(c)).length, 33)
  assert.ok(electricCodes.every((c) => keep.includes(c)))
  assert.ok(!keep.includes('461') && !keep.includes('452'))
  for (const id of ['311', '391', '392', '100', '541', '570', '482', '422'])
    assert.ok(keep.includes(id))
  for (const id of ['451', '471', '478', '455', '477', '320', '340']) assert.ok(!keep.includes(id))
})
