import assert from 'node:assert/strict'
import test from 'node:test'
import { vehicleIndex, linkMatches, parameterSummary } from '../src/vehicleQuery.ts'
import { Store } from '../server/store.ts'

test('resource and parameter searches combine terms without joining similar vehicle codes', () => {
  const lists = [
    { id: 'T-1', items: ['ABCD311010000K'], version: 'S转A' },
    { id: 'T-10', items: ['ABCD312010000K'], version: 'A' },
  ]
  const machines = [
    { data: { name: 'T-1', engine: 'DX-1', power: '88' } },
    { data: { name: 't-10', engine: 'DX-2', power: '0' } },
  ]
  const index = vehicleIndex(lists, machines)
  assert.ok(index.search(' dx-1    abcd31101 S转A ')('T-1'))
  assert.ok(index.search('平台甲 88')('T-1', '平台甲'))
  assert.equal(index.search('DX-2')('T-10'), false)
  assert.equal(index.search('ABCD31201')('t-10'), false)
  assert.equal(index.parameters.has('T-10'), false)
  assert.equal(index.lists.has('t-10'), false)
  assert.equal(parameterSummary(index.parameters.get('t-10')), '0 PS · DX-2')
  assert.equal(parameterSummary(index.parameters.get('T-10')), '')
})
test('only current BOMs participate in cross-library matches', () => {
  const s = new Store(':memory:', true)
  try {
    const { boms, parameters } = s.state()
    const index = vehicleIndex(boms, parameters)
    const ids = parameters.map((m) => m.data.name)
    const match = index.search('DM10311010000K 纯电')
    const found = ids.filter((id) => match(id))
    assert.deepEqual(found.sort(), ['SIM-EV-CAB', 'SIM-EV-ROPS'])
    assert.equal(ids.filter((id) => linkMatches('missing', index.lists.has(id))).length, 18)
    assert.equal(boms.filter((b) => linkMatches('linked', index.parameters.has(b.id))).length, 4)
    assert.equal(boms.filter((b) => linkMatches('all', index.parameters.has(b.id))).length, 603)
    s.change('retire', { id: 'SIM-EV-CAB' }, s.rev())
    const after = vehicleIndex(s.state().boms, s.state().parameters)
    assert.ok(after.parameters.has('SIM-EV-CAB'))
    assert.equal(after.search('DM10311010000K 纯电')('SIM-EV-CAB'), false)
    assert.equal(after.search('纯电')('SIM-EV-CAB'), true)
  } finally {
    s.db.close()
  }
})
