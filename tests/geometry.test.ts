import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { generate, initial } from '../server/fixtures.ts'
import { code } from '../server/domain.ts'
import { views, assemblies, anchors, pickKeys } from '../src/assemblies.ts'
const data = readFileSync(new URL('../assets/tractor.glb', import.meta.url))
const glb = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)))
const ids = Object.keys(assemblies)
const groups = glb.scenes[glb.scene].nodes as number[]
test('Blender binary contains 40 pickable assemblies with finite geometry', () => {
  assert.equal(data.toString('ascii', 0, 4), 'glTF')
  assert.equal(data.readUInt32LE(4), 2)
  assert.equal(data.readUInt32LE(8), data.length)
  assert.equal(groups.length, 40)
  assert.deepEqual(groups.map((i) => glb.nodes[i].extras.assembly).sort(), ids.sort())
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
  const system = new Set(views.slice(1, 6).flatMap((v) => v.codes))
  assert.deepEqual([...system].sort(), ids.sort())
  for (const b of generate()) assert.deepEqual(b.items.map(code).sort(), ids.sort())
  for (const c of ids) assert.deepEqual(pickKeys(7, c, []), [c])
  for (const c of ['320', '340', '477', '455']) assert.equal(anchors[c].length, 3)
})
test('front axle view includes each direct link; unrelated parts stay hidden', () => {
  const target = initial.filter((r) => r.a === '311').map((r) => r.b)
  const selected = pickKeys(6, '311', target)
  assert.equal(selected.length, 8)
  assert.ok(selected.includes('422') && !selected.includes('451'))
})
