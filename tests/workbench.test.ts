import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Store } from '../server/store.ts'
import { parameterRequest } from '../server/parameters.ts'
import {
  trace,
  notices,
  discover,
  overlap,
  reuse,
  effective,
  compareFields,
} from '../server/engineering.ts'
import { indexBoms, links, code, unique } from '../server/domain.ts'
const axle = 'DM10311010000K',
  bracket = 'DM10312010000K',
  hood = 'DM10471010000K',
  motor = 'DM10100010000K'
function fixture(demo = true) {
  const s = new Store(':memory:', demo)
  const write = (a: string, p: unknown) => s.change(a, p, s.rev())
  const eng = (a: string, p: unknown) => write('eng:' + a, p)
  const call = (op: string, p: unknown): any => parameterRequest(s, op, p)
  return { s, write, eng, call }
}
test('parameter-first and BOM-first are lossless, conflict review and stale revisions', () => {
  const { s, write, call } = fixture(false)
  const save = (rows: any[], policy = 'merge') => {
    const input = { rows, policy }
    const r = call('save', { ...input, preview: true })
    assert.deepEqual(r.errors, [])
    const expected = r.plans.map((x: any) => x.version)
    assert.deepEqual(call('save', { ...input, expected, preview: false }).errors, [])
    return r
  }
  save([{ name: 'P1', platform: '测试平台', power: '100' }])
  assert.equal(s.state().boms.length, 0)
  const t = s.state().platforms[0].id
  write('import', { id: 'P1', items: [axle], version: 'S', platformId: '' })
  write('import', { id: 'P2', items: [bracket], version: 'A', platformId: t })
  save([{ name: 'P2', power: '110' }])
  assert.deepEqual(
    s.state().parameters.map((x) => x.data.platform),
    ['测试平台', '测试平台'],
  )
  const prev = save([{ name: 'P2', power: '130', note: 'test' }], 'fill')
  assert.match(prev.plans[0].details[0], /保留/)
  assert.equal(s.state().parameters[0].data.power, '110')
  assert.equal(
    call('save', {
      rows: [{ name: 'P2', power: '130' }],
      policy: 'merge',
      expected: [prev.plans[0].version],
      preview: false,
    }).errors.length,
    1,
  )
  assert.equal(call('save', { rows: [{ name: 'p1' }], policy: 'fill', preview: true }).errors.length, 1)
  write('editVehicle', {
    original: 'P2',
    confirmed: 'P2',
    id: 'P3',
    version: 'A',
    items: [bracket],
    platformId: t,
  })
  assert.equal(s.state().parameters[0].data.name, 'P3')
  assert.equal(s.history('P3').length, 1)
  assert.equal(s.state().boms.length, 2)
  s.db.close()
})
test('TracBase 29 fields, weighted ranking and Excel round trip', () => {
  const { s, call } = fixture()
  const fields = JSON.parse(readFileSync('src/parameters/fields.json', 'utf8'))
  const keys = fields.map((f: any) => f.key)
  assert.equal(keys.length, 29)
  const rows = s.state().parameters
  assert.equal(rows.length, 22)
  const ranked = call('search', {
    query: '',
    rank: true,
    rules: [{ key: 'power', weight: 6, hard: false, op: 'equal', a: '120' }],
  })
  assert.ok(ranked.some((r: any) => r.score > 0))
  const selected = rows.filter((x) => x.data.name.startsWith('TB-'))
  const file = call('export_sheet', {
    selection: selected.map((x) => [x.id, x.rev]),
    keys,
    mode: 'all',
  })
  const sheet = call('read', file)
  assert.equal(sheet.rows.length, 19)
  assert.equal(sheet.rows[0].length, 29)
  for (const [i, m] of selected.entries())
    for (const [j, k] of keys.entries()) {
      const val = sheet.rows[i + 1][j]
      if (fields[j].kind === 'number' && m.data[k]) {
        assert.ok(val)
        assert.equal(Number(val), Number(m.data[k]))
      } else assert.equal(val, m.data[k] ?? '')
    }
  s.db.close()
})
test('per-configuration propagation, cycles, immutable snapshot, scoped alert release', () => {
  const { s, eng } = fixture()
  const state = s.state(),
    routes = trace(state, axle)
  assert.equal(routes[0].refs.length, 103)
  const via = routes.filter((r) => r.ids[1] === bracket)
  assert.equal(via[0].refs.length, 103)
  for (const [c, n] of [
    ['101', 101],
    ['243', 2],
  ] as const) {
    const paths = via.filter((r) => code(r.ids[2] || '') === c)
    assert.equal(unique(paths.flatMap((r) => r.refs)).length, n)
  }
  assert.ok(via.some((r) => r.cycle))
  const path = via.find((r) => r.ids.length === 3 && !r.cycle)!
  assert.ok(trace(state, axle, [path.ids]).some((r) => r.ids.length === 4))
  eng('analysis', {
    source: axle,
    note: '同号同状态接口更改',
    result: '需复核',
    expanded: [],
    focus: [],
  })
  const a = s.state().engineering.analyses[0]
  assert.equal(a.routes[0].refs.length, 103)
  assert.equal(notices(s.state(), [axle, bracket], '', '').length, 0)
  const rows = [[axle], [bracket], [axle, bracket]].map((parts) => ({ parts, port: '' }))
  assert.throws(() => eng('publish', { id: a.id, rows }))
  eng('publish', { id: a.id, rows, confirmed: true })
  assert.equal(notices(s.state(), [bracket], '', '').length, 1)
  assert.equal(notices(s.state(), [axle, bracket], '', '').length, 3)
  const ids = s
    .state()
    .engineering.alerts.slice(0, 2)
    .map((r) => r.id)
  eng('close', { ids, confirmed: true, result: '复核完成', basis: 'TEST' })
  assert.equal(notices(s.state(), [axle, bracket], '', '').length, 1)
  assert.deepEqual(s.state().engineering.analyses[0], a)
  s.db.close()
})
test('discovery, three rule levels and platform intersections', () => {
  const { s, eng } = fixture()
  const state = s.state()
  const match = discover(state.boms, hood, 1).find((r) => r.b === motor)!
  assert.deepEqual([match.n, match.x, match.y], [79, 81, 79])
  const { groups, idx } = reuse(state, state.boms)
  const [a, b] = ['demo-A', 'demo-B'].map((id) => groups.find((t) => t.id === id)!)
  const o = overlap(a.ids, b.ids)
  assert.deepEqual(
    [a.ids.length, b.ids.length, o.shared.length, o.total.length, o.rate, o.left, o.right],
    [181, 192, 161, 212, '75.9%', '89.0%', '83.9%'],
  )
  const arr = [hood, motor]
  const edges = (t: string, items: string[]) =>
    links(hood, items, effective(s.state(), t, items), idx, []).filter((r) => r.ruleId)
  for (const scope of ['分类', '平台', '图号'])
    eng('approve', {
      scope,
      a: hood,
      b: motor,
      platform: a.id,
      kind: '装配',
      check: scope,
      confirmed: true,
    })
  assert.equal(edges(a.id, arr).length, 3)
  assert.equal(edges(b.id, arr).length, 2)
  assert.equal(edges(b.id, [hood, 'AAAA100010000K']).length, 1)
  s.db.close()
})
test('shared spec update requires exact preview, local fork, cases', () => {
  const { s, eng } = fixture()
  const second = indexBoms(s.state().boms)
    .byCode.get('311')!
    .find((x) => x !== axle)!
  const field = { name: '轴径', mate: '孔径', unit: 'mm', value: '40' }
  const draft = {
    part: axle,
    name: '托架安装',
    title: '模拟规格',
    mode: 'shared',
    fields: [field],
    note: '模拟',
    basis: 'TEST',
    target: '312',
  }
  eng('port', draft)
  const first = s.state().engineering.ports[0]
  eng('port', { ...draft, part: second, mode: 'link', spec: first.spec })
  const ports = s.state().engineering.ports
  assert.throws(() => eng('port', { ...draft, ...first, confirmed: [first.id] }))
  eng('port', {
    ...draft,
    ...first,
    confirmed: ports.map((x) => x.id).sort(),
    fields: [{ ...field, value: '50' }],
  })
  eng('port', { ...draft, ...ports[0], mode: 'local' })
  assert.equal(s.state().engineering.specs.length, 2)
  assert.equal(compareFields([field], [{ ...field, name: '孔径' }], true)[0].diff, false)
  eng('case', {
    title: '模拟案例',
    stage: '样机',
    condition: '测试',
    fix: '验证',
    cause: '',
    result: '',
    basis: '',
    parts: [axle, hood],
    ports: [first.id],
    classes: [],
    vehicles: [],
    platform: 'demo-A',
  })
  const id = s.state().engineering.cases[0].id
  const n = (platform: string) => notices(s.state(), [axle], platform, '').length
  assert.equal(n('demo-A'), 0)
  eng('publishCase', { id, confirmed: true, publish: true })
  assert.deepEqual([n('demo-A'), n('demo-B')], [1, 0])
  eng('publishCase', { id, confirmed: true, publish: false })
  assert.equal(n('demo-A'), 0)
  assert.equal(s.state().engineering.cases.length, 1)
  s.db.close()
})
test('1500 active configurations, search and discovery', () => {
  const { s } = fixture()
  const state = s.state()
  const boms = Array.from({ length: 1500 }, (_, i) => ({ ...state.boms[i % 603], id: 'SAMPLE-' + i }))
  assert.equal(indexBoms(boms).byId.size, 260)
  assert.ok(discover(boms, '', 5).length > 100)
  assert.ok(trace({ ...state, boms }, axle)[0].refs.length >= 206)
  const isolated = fixture(false)
  for (const b of boms) isolated.write('import', b)
  const rows = boms.map((b) => ({ name: b.id, power: '100', platform: '模拟平台' }))
  const batch = { rows, policy: 'reject' }
  const preview = isolated.call('save', { ...batch, preview: true })
  assert.equal(preview.added, 1500)
  const result = isolated.call('save', {
    ...batch,
    preview: false,
    expected: preview.plans.map((x: any) => x.version),
  })
  assert.deepEqual(result.errors, [])
  assert.equal(isolated.s.state().parameters.length, 1500)
  assert.equal(isolated.s.state().platforms.length, 1)
  assert.equal(isolated.call('search', { query: 'SAMPLE-1499', rank: false, rules: [] }).length, 1)
  isolated.s.db.close()
  s.db.close()
})
test('old plan references survive a drawing correction without rewriting the snapshot', () => {
  const { s, eng, write } = fixture(false)
  write('import', { id: 'V1', items: [axle, bracket], version: 'A' })
  eng('analysis', { source: axle, note: '同号更改', result: '', expanded: [], focus: [] })
  const a = s.state().engineering.analyses[0]
  const corrected = 'DM10311990000K'
  write('editPart', {
    original: axle,
    id: corrected,
    confirmed: axle,
    affected: 1,
    version: 'A',
    platformId: 'auto',
  })
  eng('publish', { id: a.id, confirmed: true, rows: [{ parts: [axle, bracket], port: '' }] })
  const state = s.state()
  assert.equal(notices(state, [axle, bracket], '', '').length, 1)
  assert.equal(notices(state, [corrected, bracket], '', '').length, 1)
  assert.equal(notices(state, [corrected], '', '').length, 0)
  assert.equal(state.engineering.analyses[0].source, axle)
  s.db.close()
})
