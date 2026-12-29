import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Store } from '../server/store.ts'
import { calculate, parameterRequest, type Batch } from '../server/parameters.ts'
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
function preview(call: ReturnType<typeof fixture>['call'], input: Omit<Batch, 'preview'>) {
  return call('save', { ...input, preview: true })
}
function save(call: ReturnType<typeof fixture>['call'], input: Omit<Batch, 'preview'>) {
  const report = preview(call, input)
  assert.deepEqual(report.errors, [])
  const expected = report.plans.map((x: any) => x.version)
  assert.deepEqual(call('save', { ...input, expected, preview: false }).errors, [])
  return report
}
test('a model owns multiple codes through create, fill, merge and edit', (t) => {
  const { s, write, call, eng } = fixture(false)
  t.after(() => s.db.close())
  const name = 'MODEL-1 测试型（窄轮距） / A'
  const model = () => s.state().parameters[0]
  const select = (): [number, number] => [model().id, model().rev]
  const draft = {
    name,
    platform: '测试平台',
    power: '100',
    codes: 'TEST-2， TEST-1\nTEST-1',
  }
  save(call, { rows: [draft], policy: 'reject' })
  const parent = model().id
  assert.deepEqual(model().codes, ['TEST-1', 'TEST-2'])
  assert.equal(model().data.codes, 'TEST-1, TEST-2')
  assert.equal(s.state().boms.length, 0)
  assert.equal(s.state().bindings.length, 0)
  const tag = s.state().platforms[0]
  write('import', { id: 'TEST-1', items: [axle], version: 'A', platformId: tag.id })
  write('import', { id: 'TEST-2', items: [bracket], version: 'A' })
  const fill = save(call, {
    rows: [{ name, power: '130', codes: 'TEST-2；TEST-3' }],
    policy: 'fill',
  })
  assert.ok(fill.plans[0].details.some((line: string) => /整机唯一编码 保留/.test(line)))
  assert.equal(model().data.power, '100')
  assert.deepEqual(model().codes, ['TEST-1', 'TEST-2', 'TEST-3'])
  save(call, { rows: [{ name, power: '130' }], policy: 'merge' })
  assert.deepEqual(model().codes, ['TEST-1', 'TEST-2', 'TEST-3'])
  save(call, { rows: [{ name, codes: 'TEST-1、TEST-2' }], policy: 'merge' })
  assert.deepEqual(model().codes, ['TEST-1', 'TEST-2'])

  const conflicts = (rows: Batch['rows']) =>
    preview(call, { rows, policy: 'merge' }).errors.join('\n')
  assert.match(conflicts([{ name: name.toLowerCase() }]), /与已有机型仅大小写不同/)
  assert.match(conflicts([{ name: 'MODEL-2', codes: 'TEST-1' }]), /已归属其他机型/)
  assert.match(conflicts([{ name: 'MODEL-2', codes: 'test-1' }]), /与已有整机唯一编码仅大小写不同/)
  assert.match(
    conflicts([
      { name: 'MODEL-2', codes: 'TEST-4' },
      { name: 'MODEL-3', codes: 'test-4' },
    ]),
    /批内整机唯一编码重复/,
  )
  assert.match(conflicts([{ name: 'MODEL-2', codes: '无效' }]), /最多 80 位/)

  const renamed = 'MODEL-1B 模拟型（试制）'
  save(call, {
    edit: select(),
    rows: [{ ...model().data, name: renamed, codes: 'TEST-1;TEST-2;TEST-4' }],
    policy: 'merge',
  })
  assert.equal(model().id, parent)
  assert.equal(model().data.name, renamed)
  assert.deepEqual(model().codes, ['TEST-1', 'TEST-2', 'TEST-4'])
  assert.ok(s.read('boms', 'TEST-1'))
  assert.ok(s.read('boms', 'TEST-2'))
  eng('case', {
    title: '模拟机型关联',
    stage: '',
    condition: '',
    cause: '',
    fix: '',
    basis: '',
    result: '',
    vehicles: [renamed, 'TEST-1', 'TEST-4'],
    parts: [],
    classes: [],
    ports: [],
  })
  assert.deepEqual(s.state().engineering.cases[0].vehicles, [renamed, 'TEST-1', 'TEST-4'])
  const input = { rows: [{ name: renamed, note: 'TEST' }], policy: 'merge' }
  const before = preview(call, input)
  write('platform', { ...tag, name: '更名测试平台' })
  assert.equal(model().data.platform, '更名测试平台')
  assert.match(
    call('save', {
      ...input,
      expected: [before.plans[0].version],
      preview: false,
    }).errors[0],
    /请重新校验/,
  )
  save(call, { edit: select(), rows: [{ name: renamed, codes: 'TEST-2' }], policy: 'merge' })
  assert.deepEqual(model().codes, ['TEST-2'])
  save(call, { edit: select(), rows: [{ name: renamed }], policy: 'merge' })
  assert.deepEqual(model().codes, [])
  assert.equal(model().data.codes, undefined)
  save(call, { rows: [{ name: renamed, codes: 'TEST-1' }], policy: 'merge' })
  save(call, { rows: [{ name: renamed, codes: '' }], policy: 'merge' })
  assert.deepEqual(model().codes, [])
  save(call, { rows: [{ name: renamed, codes: 'TEST-1' }], policy: 'merge' })
  call('remove', { keys: [select()] })
  assert.equal(s.state().parameters.length, 0)
  assert.ok(s.read('boms', 'TEST-1'))
  assert.equal(s.read('bindings', 'vehicle:TEST-1').platformId, tag.id)
  assert.equal(s.db.prepare('SELECT count(*) AS n FROM model_codes').get()?.n, 0)
})

test('BOM mutations assign and move codes independently of model names', (t) => {
  const { s, write, call } = fixture(false)
  t.after(() => s.db.close())
  save(call, {
    rows: [{ name: 'MODEL-A' }, { name: 'MODEL-B' }],
    policy: 'reject',
  })
  const model = (name: string) => s.state().parameters.find((m) => m.data.name === name)!
  const a = model('MODEL-A')
  const b = model('MODEL-B')
  const bom = { id: 'MODEL-A', items: [axle], version: 'A', platformId: '' }
  write('import', { ...bom, modelId: a.id })
  write('import', { ...bom, id: 'TEST-2' })
  assert.deepEqual(model('MODEL-A').codes, ['MODEL-A'])
  assert.throws(
    () => write('bindModel', { modelId: b.id, codes: ['MODEL-A', 'TEST-MISSING'] }),
    /在产/,
  )
  assert.deepEqual(model('MODEL-A').codes, ['MODEL-A'])
  assert.throws(() => write('bindModel', { modelId: 999, codes: ['MODEL-A'] }), /所选机型不存在/)
  const aRev = model('MODEL-A').rev
  write('bindModel', { modelId: b.id, codes: ['MODEL-A', 'TEST-2'] })
  assert.deepEqual(model('MODEL-B').codes, ['MODEL-A', 'TEST-2'])
  assert.ok(model('MODEL-B').rev > b.rev)
  assert.deepEqual(model('MODEL-A').codes, [])
  assert.ok(model('MODEL-A').rev > aRev)
  write('bindModel', { modelId: null, codes: ['MODEL-A', 'TEST-2'] })
  assert.deepEqual(model('MODEL-B').codes, [])
  write('editVehicle', { ...bom, original: bom.id, confirmed: bom.id, modelId: a.id })
  assert.deepEqual(model('MODEL-A').codes, ['MODEL-A'])
  const revision = model('MODEL-A').rev
  write('editVehicle', { ...bom, original: bom.id, confirmed: bom.id, id: 'TEST-3' })
  assert.equal(model('MODEL-A').id, a.id)
  assert.deepEqual(model('MODEL-A').codes, ['TEST-3'])
  assert.ok(model('MODEL-A').rev > revision)
  assert.ok(s.history('TEST-3').length)
  const renamed = { ...bom, id: 'TEST-3', original: 'TEST-3', confirmed: 'TEST-3' }
  write('editVehicle', { ...renamed, modelId: b.id })
  assert.deepEqual(model('MODEL-B').codes, ['TEST-3'])
  assert.deepEqual(model('MODEL-A').codes, [])
  write('editVehicle', { ...renamed, modelId: null })
  assert.deepEqual(model('MODEL-B').codes, [])
  const verify = (codes: string, name = 'MODEL-A') =>
    preview(call, { rows: [{ name, codes }], policy: 'merge' }).errors.join('\n')
  assert.match(verify('MODEL-A'), /已经更正/)
  assert.match(verify('test-3'), /与现有整机仅大小写不同/)
  save(call, { rows: [{ name: 'MODEL-A', codes: 'TEST-3' }], policy: 'merge' })
  assert.throws(() => write('import', { ...bom, id: 'test-3' }), /仅大小写不同/)
  write('retire', { id: 'TEST-3' })
  assert.deepEqual(model('MODEL-A').codes, ['TEST-3'])
  assert.equal(verify('TEST-3'), '')
  assert.match(verify('TEST-3', 'MODEL-B'), /已归属其他机型/)
  write('import', { ...bom, id: 'TEST-2', modelId: null })
  write('retire', { id: 'TEST-2' })
  assert.match(verify('TEST-2'), /有停产历史/)
})

test('54 fields, weighted ranking and Excel round trip', () => {
  const { s, call } = fixture()
  const fields = JSON.parse(readFileSync('src/parameters/fields.json', 'utf8'))
  const keys = fields.map((f: any) => f.key)
  assert.equal(keys.length, 54)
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
  assert.equal(sheet.rows[0].length, 54)
  for (const [i, m] of selected.entries())
    for (const [j, k] of keys.entries()) {
      const val = sheet.rows[i + 1][j]
      if (fields[j].kind === 'number' && m.data[k] && Number.isFinite(Number(m.data[k]))) {
        assert.ok(val)
        assert.equal(Number(val), Number(m.data[k]))
      } else assert.equal(val, m.data[k] ?? '')
    }
  s.db.close()
})

test('annotated engineering values survive clean, numeric search, ranking and Excel', (t) => {
  const { s, call } = fixture(false)
  t.after(() => s.db.close())
  const data = {
    name: 'MODEL-ENG 模拟型（测试）',
    codes: 'TEST-ENG-1, TEST-ENG-2',
    length: '4480（前配重架-后悬挂）',
    lift: '1000/1250',
    minMass: '≥2800',
    maxMass: '2700',
    valves: '3+1',
    width: '两驱：1966\n四驱：1990',
    speed: '2.9-39.3（12+12）\n0.4-39.3（18+18爬行档）',
    front: '常用：1173（出厂轮距）-1329',
    rear: '1200, 1300-1500',
    power: '单电机20.4',
    radius: '3.5±0.3',
    lift610: '2780（90缸径）\n2200（80缸径）',
    flow: '11KN',
  }
  const clean = (row: Record<string, string>) => calculate('clean', [row])[0]
  const normalized = { ...data, rear: '1200, 1300–1500' }
  assert.deepEqual(clean({ ...data, name: ' ' + data.name + ' ' }).Ok, normalized)
  assert.match(clean({ ...data, valves: '2.5' }).Err, /多路阀路数应为整数/)
  assert.match(clean({ ...data, rear: '200-100' }).Err, /区间下限大于上限/)
  assert.match(clean({ ...data, minMass: '2800' }).Err, /最小使用质量大于最大使用质量/)
  for (const invalid of ['abc', '/', '-', '-5']) {
    assert.ok(clean({ ...data, length: invalid }).Err)
    assert.ok(clean({ ...data, rear: invalid }).Err)
  }
  save(call, { rows: [{ name: 'MODEL-OTHER', length: '4100' }, data], policy: 'reject' })
  const m = s.state().parameters[0]
  const rule = (key: string, a: string, op = 'equal', b = '') => ({
    key,
    a,
    b,
    op,
    weight: 3,
    hard: true,
  })
  const rules = [
    rule('length', '4480'),
    rule('lift', '1250'),
    rule('minMass', '2800'),
    rule('valves', '3'),
    rule('width', '1990'),
    rule('speed', '5', 'cover', '20'),
    rule('front', '1200'),
    rule('power', '20.4'),
    rule('radius', '3.5'),
    rule('lift610', '2200'),
    rule('flow', '11'),
  ]
  const matched = call('search', { query: 'TEST-ENG-2', rank: false, rules })
  assert.deepEqual(
    matched.map((r: any) => r.id),
    [m.id],
  )
  const ranked = call('search', { query: '', rank: true, rules })
  assert.deepEqual(
    ranked.map(({ id, eligible }: any) => [id, eligible]),
    [
      [m.id, true],
      [s.state().parameters[1].id, false],
    ],
  )
  assert.equal(ranked[0].score, 100)
  const calibration = call('search', {
    query: 'TEST-ENG-1',
    rank: true,
    rules: [rule('lift610', '90')],
  })
  assert.equal(calibration[0].eligible, false)
  const keys = Object.keys(data)
  const sheet = call(
    'read',
    call('export_sheet', { selection: [[m.id, m.rev]], keys, mode: 'all' }),
  )
  assert.deepEqual(
    sheet.rows[1],
    keys.map((k) => normalized[k as keyof typeof normalized]),
  )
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
  const boms = Array.from({ length: 1500 }, (_, i) => ({
    ...state.boms[i % 603],
    id: 'SAMPLE-' + i,
  }))
  assert.equal(indexBoms(boms).byId.size, 260)
  assert.ok(discover(boms, '', 5).length > 100)
  assert.ok(trace({ ...state, boms }, axle)[0].refs.length >= 206)
  const isolated = fixture(false)
  for (const b of boms) isolated.write('import', b)
  const rows = boms.map((b) => ({
    name: 'MODEL-' + b.id,
    codes: b.id,
    power: '100',
    platform: '模拟平台',
  }))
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
  assert.ok(isolated.s.state().parameters.every((m) => m.codes.length === 1))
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
