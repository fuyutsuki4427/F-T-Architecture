import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Store } from '../server/store.ts'
import {
  autoCategoryCode,
  bundles,
  categoryCode,
  categoryMap,
  categoryResolver,
  diff,
  grouped,
  impacts,
  indexBoms,
  links,
  matchAutoCategory,
  parse,
} from '../server/domain.ts'
import { discover, notices, trace } from '../server/engineering.ts'

test('saveCategory and deleteCategory enforce 3-digit numbering rule, integrity and persistence', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ta-dict-'))
  const file = join(dir, 'clean.sqlite')
  let s = new Store(file, false)
  try {
    const write = (action: string, payload: unknown) => s.change(action, payload, s.rev())
    const initialCount = s.state().dict.length
    assert.ok(initialCount > 100)

    // Invalid numbering rules are rejected
    for (const badCode of ['', '12', '1234', '31A', 'abc']) {
      assert.throws(
        () => write('saveCategory', { code: badCode, name: '自定义总成', module: '自定义模块' }),
        /3 位数字/,
      )
    }
    // Duplicate code on add is rejected
    assert.throws(
      () => write('saveCategory', { code: '311', name: '重复', module: '底盘' }),
      /已存在/,
    )

    // Add custom 3-digit category
    write('saveCategory', {
      code: '988',
      name: '智能农具接口总成',
      module: '液压与挂接',
      groupName: '挂接',
      note: '自定义测试',
    })
    assert.equal(s.state().dict.length, initialCount + 1)
    assert.equal(s.state().dict.find((c) => c.code === '988')?.name, '智能农具接口总成')

    // Edit existing category (code locked to preserve numbering rule)
    assert.throws(
      () =>
        write('saveCategory', {
          original: '988',
          code: '989',
          name: '改号',
          module: '液压与挂接',
        }),
      /不可更改/,
    )
    write('saveCategory', {
      original: '988',
      code: '988',
      name: '电液挂接总成',
      module: '液压与挂接',
      note: '已更新',
    })
    assert.equal(s.state().dict.find((c) => c.code === '988')?.name, '电液挂接总成')

    // Edit a base dictionary entry without modifying private/dictionary.json
    const orig311 = s.state().dict.find((c) => c.code === '311')!
    write('saveCategory', {
      original: '311',
      code: '311',
      name: orig311.name + '（定制）',
      module: orig311.module,
    })
    assert.equal(s.state().dict.find((c) => c.code === '311')?.name, orig311.name + '（定制）')

    // Cannot delete category referenced by preset rule
    assert.throws(() => write('deleteCategory', { code: '311' }), /关联规则/)

    // Cannot delete category referenced by an active BOM or manual mapping
    write('import', {
      id: 'V-CAT-1',
      version: 'A',
      items: ['EXT-CUSTOM-01', 'DM10311010000K'],
      partCategories: { 'EXT-CUSTOM-01': '988' },
    })
    assert.throws(() => write('deleteCategory', { code: '988' }), /在产整机/)

    // Retire BOM -> still blocked by manual partCategories record
    write('retire', { id: 'V-CAT-1' })
    assert.throws(() => write('deleteCategory', { code: '988' }), /手动指定/)

    // Clear manual mapping via import then retire, then delete succeeds
    write('import', {
      id: 'V-CAT-1',
      version: 'A',
      items: ['EXT-CUSTOM-01', 'DM10311010000K'],
      partCategories: { 'EXT-CUSTOM-01': '' },
    })
    write('retire', { id: 'V-CAT-1' })
    write('deleteCategory', { code: '988' })
    assert.equal(s.state().dict.find((c) => c.code === '988'), undefined)

    // Delete an unused base category and verify persistence across restart
    const unusedBase = s.state().dict.find(
      (c) => !s.state().rules.some((r) => r.a === c.code || r.b === c.code),
    )!
    write('deleteCategory', { code: unusedBase.code })
    assert.equal(s.state().dict.find((c) => c.code === unusedBase.code), undefined)

    s.db.close()
    s = new Store(file, false)
    assert.equal(s.state().dict.find((c) => c.code === unusedBase.code), undefined)
    assert.equal(s.state().dict.find((c) => c.code === '311')?.name, orig311.name + '（定制）')

    // Re-adding a previously deleted base category works cleanly
    s.change(
      'saveCategory',
      { code: unusedBase.code, name: unusedBase.name, module: unusedBase.module },
      s.rev(),
    )
    assert.equal(s.state().dict.find((c) => c.code === unusedBase.code)?.name, unusedBase.name)
  } finally {
    if (s.db.isOpen) s.db.close()
    rmSync(dir, { recursive: true })
  }
})

test('unrecognized assemblies support manual category assignment across import, editPart and domain calculations', (t) => {
  const s = new Store(':memory:', false)
  t.after(() => s.db.close())
  const write = (action: string, payload: unknown) => s.change(action, payload, s.rev())

  const customAxle = 'EXT-AXLE-01'
  const standardBracket = 'DM10312010000K'
  const standardAxle = 'DM10311010000K'

  // Reject overriding an already-recognized drawing number or unknown category
  const before = s.state()
  assert.throws(
    () =>
      write('import', {
        id: 'V1',
        version: 'A',
        items: [standardAxle],
        partCategories: { [standardAxle]: '312' },
      }),
    /无需手动指定/,
  )
  assert.throws(
    () =>
      write('import', {
        id: 'V1',
        version: 'A',
        items: [customAxle],
        partCategories: { [customAxle]: '999' },
      }),
    /不存在/,
  )
  assert.deepEqual(s.state(), before)

  // Import unrecognized drawing with manual assignment to 311 (前桥)
  write('import', {
    id: 'V1',
    version: 'A',
    items: [customAxle, standardBracket],
    defaultPartVersion: 'A',
    partCategories: { [customAxle]: '311' },
  })
  write('import', {
    id: 'V2',
    version: 'A',
    items: [customAxle, standardBracket],
    defaultPartVersion: 'A',
  })

  const state = s.state()
  const catMap = categoryMap(state.partCategories)
  assert.equal(categoryCode(customAxle, catMap), '311')
  assert.deepEqual(grouped([customAxle, standardBracket], catMap).get('311'), [customAxle])
  assert.equal(diff([standardAxle], [customAxle], catMap)[0].c, '311')

  const idx = indexBoms(state.boms, catMap)
  assert.deepEqual(idx.byCode.get('311'), [customAxle])
  const linked = links(customAxle, state.boms[0].items, state.rules, idx, state.decisions, catMap)
  assert.ok(linked.some((e) => e.target === '312' && e.id === standardBracket))
  assert.ok(impacts([standardAxle, standardBracket], [customAxle, standardBracket], state.rules, idx, [], catMap).out.length > 0)
  assert.ok(bundles(customAxle, state.boms[0].items, state.rules, idx, catMap).length > 0)
  assert.ok(trace(state, customAxle).some((r) => r.ids.includes(standardBracket)))
  assert.ok(discover(state.boms, customAxle, 2, catMap).some((r) => r.b === standardBracket))

  // Engineering decision works on manually categorized part
  write('decision', {
    left: customAxle,
    right: standardBracket,
    state: '已验证匹配',
    note: '验证通过',
  })

  // editPart blocks cross-category change when decision exists
  assert.throws(
    () =>
      write('editPart', {
        original: customAxle,
        confirmed: customAxle,
        id: customAxle,
        platformId: 'auto',
        version: 'A',
        affected: 2,
        categoryCode: '312',
      }),
    /工程结论/,
  )

  // editPart can assign & clear category on an unrecognized part without decisions
  const customPart2 = 'EXT-MISC-02'
  write('import', {
    id: 'V3',
    version: 'A',
    items: [customPart2],
    defaultPartVersion: 'A',
  })
  write('editPart', {
    original: customPart2,
    confirmed: customPart2,
    id: customPart2,
    platformId: 'auto',
    version: 'A',
    affected: 1,
    categoryCode: '312',
  })
  assert.equal(categoryMap(s.state().partCategories).get(customPart2), '312')

  // Rename migrates manual category when new id is still unrecognized
  write('editPart', {
    original: customPart2,
    confirmed: customPart2,
    id: 'EXT-MISC-02-NEW',
    platformId: 'auto',
    version: 'A',
    affected: 1,
  })
  assert.equal(categoryMap(s.state().partCategories).get('EXT-MISC-02-NEW'), '312')
  assert.equal(categoryMap(s.state().partCategories).has(customPart2), false)

  // Clear manual category back to unrecognized
  write('editPart', {
    original: 'EXT-MISC-02-NEW',
    confirmed: 'EXT-MISC-02-NEW',
    id: 'EXT-MISC-02-NEW',
    platformId: 'auto',
    version: 'A',
    affected: 1,
    categoryCode: '',
  })
  assert.equal(categoryMap(s.state().partCategories).has('EXT-MISC-02-NEW'), false)

  // CAT-001: import must NOT bypass cross-category decision guard when re-mapping customAxle
  assert.throws(
    () =>
      write('import', {
        id: 'V4',
        version: 'A',
        items: [customAxle, standardBracket],
        partCategories: { [customAxle]: '312' },
      }),
    /工程结论/,
  )
  assert.throws(
    () =>
      write('import', {
        id: 'V4',
        version: 'A',
        items: [customAxle, standardBracket],
        partCategories: { [customAxle]: '' },
      }),
    /工程结论/,
  )
  assert.equal(categoryMap(s.state().partCategories).get(customAxle), '311')

  // CAT-002: adding a new 3-digit code that collides with a drawing manually assigned elsewhere is rejected
  const codedCustom = 'DM10987010000K'
  write('import', {
    id: 'V5',
    version: 'A',
    items: [codedCustom],
    partCategories: { [codedCustom]: '311' },
  })
  assert.throws(
    () => write('saveCategory', { code: '987', name: '冲突分类', module: '自定义' }),
    /冲突/,
  )

  // CAT-004: parse with catMap respects manual category and flags 同类多号 accurately
  const dictMap = new Map(s.state().dict.map((c) => [c.code, c]))
  const parsed = parse(`${codedCustom}\n${standardAxle}`, dictMap, categoryMap(s.state().partCategories))
  assert.equal(parsed[0].c, '311')
  assert.ok(!parsed[0].flags.includes('未识别'))
  assert.ok(parsed[1].flags.includes('同类多号'))
})

const primary = 'TA40960010000K'
const extra = 'TA40965010000K'
const exact = 'FT250.49.001'
const axle = 'DM10311010000K'
const tools = {
  original: '960',
  code: '960',
  name: '随机工具及备件',
  module: '工具',
  groupName: '',
  note: '',
}
const configured = { ...tools, extraCodes: ['965', '966'], exactIds: [exact] }
const relation = { a: '960', b: '311', kind: '配套', check: '核对工具' }

function writer(s: Store) {
  return (action: string, payload: unknown) => s.change(action, payload, s.rev())
}

test('exact matches precede numeric rules and resolver overrides, plain maps retain legacy priority', () => {
  const collision = 'TA40311010000K'
  const dict = [
    { ...configured, exactIds: [exact, collision] },
    { ...tools, code: '311', name: '前桥' },
  ]
  const manual = categoryMap([extra, exact, primary, 'CUSTOM'].map((id) => ({ id, code: '311' })))
  const resolver = categoryResolver(dict, manual)
  assert.ok(manual instanceof Map)
  assert.equal(categoryCode(extra, manual), '311')
  assert.equal(categoryCode('CUSTOM', resolver), '311')
  assert.equal(autoCategoryCode('CUSTOM', resolver), '')
  assert.equal(categoryCode('TA40987010000K', resolver), '987')
  assert.equal(matchAutoCategory('TA40987010000K', resolver), null)
  assert.equal(matchAutoCategory(exact.toLowerCase(), resolver), null)
  assert.equal(matchAutoCategory(exact + 'A', resolver), null)
  assert.deepEqual(matchAutoCategory(primary, dict), {
    code: '960', kind: 'primary', matchedCode: '960',
  })
  assert.deepEqual(matchAutoCategory(extra, resolver), {
    code: '960', kind: 'extra', matchedCode: '965',
  })
  for (const id of [exact, collision])
    assert.deepEqual(matchAutoCategory(id, resolver), { code: '960', kind: 'exact' })
  for (const id of [primary, extra, exact, collision, 'TA40966010000K']) {
    assert.equal(autoCategoryCode(id, dict), '960')
    assert.equal(categoryCode(id, resolver), '960')
  }
  const map = new Map(dict.map((c) => [c.code, c]))
  for (const other of [primary, extra]) {
    const rows = parse([exact, other, exact].join('\n'), map, manual)
    assert.equal(rows[0].c, '960')
    assert.deepEqual(rows[0].flags, [])
    assert.ok(rows[1].flags.includes('同类多号'))
    assert.deepEqual(rows[2].flags, ['重复行'])
  }
  assert.deepEqual(parse('\t' + exact, map, resolver)[0].flags, ['非纯图号'])
  assert.deepEqual(parse('UNKNOWN', map)[0].flags, ['未识别', '格式待核'])
  assert.equal(parse(collision, map)[0].c, '960')
  assert.deepEqual(grouped([extra, exact], resolver).get('960'), [extra, exact])
  assert.deepEqual(diff([extra], [exact], resolver), [
    { c: '960', from: [extra], to: [exact], kind: '变更' },
  ])
})

test('saveCategory normalizes, validates and persists additional codes and exact drawing IDs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ta-category-rules-'))
  const file = join(dir, 'rules.sqlite')
  let s = new Store(file, false)
  try {
    const write = writer(s)
    const other = { ...tools, original: '311', code: '311', name: '前桥' }
    for (const value of ['12', '1234', '96A', '', 965, null])
      assert.throws(() => write('saveCategory', { ...tools, extraCodes: [value] }), /附加分类号必须遵守/)
    for (const value of ['a/b', '.id', 'a b', 'a'.repeat(81), '', 42, null])
      assert.throws(() => write('saveCategory', { ...tools, exactIds: [value] }), /精确图号仅支持/)
    for (const extraCodes of ['965', null, Array(51).fill('965')])
      assert.throws(() => write('saveCategory', { ...tools, extraCodes }), /附加分类号/)
    for (const exactIds of [exact, null, Array(201).fill(exact)])
      assert.throws(() => write('saveCategory', { ...tools, exactIds }), /精确图号/)
    assert.throws(() => write('saveCategory', { ...tools, extraCodes: [' 960 '] }), /主分类代号重复/)
    assert.throws(() => write('saveCategory', { ...tools, extraCodes: ['311'] }), /311 已被「311/)
    write('saveCategory', {
      ...tools,
      extraCodes: ['966', ' 965 ', '966'],
      exactIds: [' ' + exact, axle, exact],
    })
    const saved = s.dict().find((c) => c.code === '960')!
    assert.deepEqual(saved.extraCodes, ['965', '966'])
    assert.deepEqual(saved.exactIds, [exact, axle])
    assert.equal(autoCategoryCode(axle, s.dict()), '960')
    assert.throws(() => write('saveCategory', { ...other, extraCodes: ['966'] }), /966 已被「960/)
    assert.throws(() => write('saveCategory', { ...other, exactIds: [exact] }), /已归属「960/)
    assert.throws(
      () => write('saveCategory', { code: '965', name: '重复', module: '工具' }),
      /965 已作为附加分类号归属「960/,
    )
    s.db.close()
    s = new Store(file, false)
    assert.deepEqual(s.dict().find((c) => c.code === '960'), saved)
    writer(s)('saveCategory', { ...tools, extraCodes: [], exactIds: [] })
    const cleared = s.read('dict', '960')
    assert.ok(!('extraCodes' in cleared) && !('exactIds' in cleared))
    s.put('dict', '960', { ...cleared, extraCodes: [null, ' 965 ', 0], exactIds: [' ', false] })
    assert.deepEqual(s.dict().find((c) => c.code === '960'), { ...cleared, extraCodes: ['965'] })
  } finally {
    if (s.db.isOpen) s.db.close()
    rmSync(dir, { recursive: true })
  }
})

for (const id of [extra, exact]) {
  const bom = { id: 'V-TOOLS', version: 'A', items: [id, axle], defaultPartVersion: 'A' }
  const edit = { original: id, confirmed: id, id, affected: 1, platformId: 'auto', version: 'A' }

  test(`${id} resolves across BOM analysis, notices and engineering decisions`, (t) => {
    const s = new Store(':memory:', false)
    t.after(() => s.db.close())
    const write = writer(s)
    write('saveCategory', configured)
    write('import', bom)
    write('rule', relation)
    write('decision', { left: axle, right: id, state: '已验证匹配', note: '通过' })
    const state = s.state()
    const resolver = categoryResolver(state.dict, state.partCategories)
    const idx = indexBoms(state.boms, resolver)
    assert.deepEqual(idx.byCode.get('960'), [id])
    const edges = links(id, bom.items, state.rules, idx, state.decisions, resolver)
    assert.ok(edges.some((e) => e.id === axle && e.target === '311' && e.status === '已验证匹配'))
    const impact = impacts([primary, axle], bom.items, state.rules, idx, state.decisions, resolver)
    assert.ok(impact.out.some((e) => e.source === id && e.id === axle))
    assert.ok(bundles(id, bom.items, state.rules, idx, resolver).some((b) => b.ids.includes(axle)))
    assert.ok(trace(state, id).some((r) => r.ids.includes(axle)))
    const together = [{ ...bom, items: [...bom.items, primary] }]
    assert.deepEqual(discover(together, id, 1, resolver).map((r) => r.b), [axle])
    state.engineering.cases.push({
      id: 'case1', title: '工具提醒', stage: '', condition: '', cause: '', fix: '', basis: '',
      result: '', platform: '', vehicles: [], parts: [], classes: ['960'], ports: [], published: true,
    })
    assert.ok(notices(state, [id], '', bom.id).some((row) => row.includes('工具提醒')))
    assert.throws(() => write('saveCategory', tools), /跨分类变更/)
    assert.deepEqual(s.state().dict, state.dict)
    write('saveCategory', { ...configured, note: '补充说明' })
    write('editPart', { ...edit, id: primary })
    assert.ok(s.state().decisions.some((d) => d.right === primary))
  })

  test(`${id} blocks deletion and explicit manual overrides during import and edit`, (t) => {
    const s = new Store(':memory:', false)
    t.after(() => s.db.close())
    const write = writer(s)
    write('saveCategory', configured)
    const partCategories = { [id]: '311' }
    assert.throws(() => write('import', { ...bom, partCategories }), /按分类规则自动识别/)
    write('import', bom)
    assert.throws(() => write('editPart', { ...edit, categoryCode: '311' }), /按分类规则自动识别/)
    assert.throws(() => write('deleteCategory', { code: '960' }), /在产整机/)
  })

  test(`${id} rejects conflicting assignments and clears only redundant ones`, (t) => {
    const s = new Store(':memory:', false)
    t.after(() => s.db.close())
    const write = writer(s)
    write('import', {
      ...bom,
      items: [id, 'CUSTOM'],
      partCategories: { [id]: '311', CUSTOM: '960' },
    })
    const before = s.state()
    assert.throws(() => write('saveCategory', configured), /已手动指定为其他分类（311）/)
    assert.deepEqual(s.state(), before)
    write('editPart', { ...edit, categoryCode: '960' })
    write('saveCategory', configured)
    assert.deepEqual(s.state().partCategories, [{ id: 'CUSTOM', code: '960' }])
    const renamed = id === exact ? extra : exact
    write('editPart', { ...edit, original: 'CUSTOM', confirmed: 'CUSTOM', id: renamed })
    assert.deepEqual(s.state().partCategories, [])
  })

  test(`${id} stays in its category when referenced by a drawing-specific rule`, (t) => {
    const s = new Store(':memory:', false)
    t.after(() => s.db.close())
    const write = writer(s)
    write('saveCategory', configured)
    write('import', bom)
    const parts = { a: id, b: axle }
    write('eng:ignore', parts)
    assert.equal(s.state().engineering.ignored.length, 1)
    write('eng:approve', { ...relation, ...parts, confirmed: true, scope: '图号' })
    const engineering = s.state().engineering
    assert.deepEqual(engineering.ignored, [])
    assert.equal(engineering.rules[0].a, '960')
    assert.throws(() => write('saveCategory', tools), /跨分类变更/)
    if (id === extra) {
      const other = { ...tools, original: '311', code: '311', exactIds: [extra] }
      assert.throws(() => write('saveCategory', other), /跨分类变更/)
    }
  })

  test(`${id} is protected by open alerts until closure`, (t) => {
    const s = new Store(':memory:', false)
    t.after(() => s.db.close())
    const write = writer(s)
    write('saveCategory', configured)
    write('import', bom)
    const engineering = s.state().engineering
    const alert = {
      id: 'alert1', analysis: 'analysis1', parts: [axle, id], port: '', title: '复核', date: '2026-01-01',
    }
    s.put('engineering', 'main', { ...engineering, alerts: [alert] })
    assert.throws(() => write('saveCategory', tools), /跨分类变更/)
    s.put('engineering', 'main', { ...engineering, alerts: [{ ...alert, closed: '2026-01-02' }] })
    write('saveCategory', tools)
    assert.equal(autoCategoryCode(id, s.dict()), '')
  })
}

test('deleteCategory blocks deleting a category when retired BOM parts retain open alerts or decisions', (t) => {
  const s = new Store(':memory:', false)
  t.after(() => s.db.close())
  const write = writer(s)
  const shadowed = 'TA40311010000K'
  const bracket = 'DM10312010000K'

  write('saveCategory', {
    code: '987',
    name: '历史特例总成',
    module: '自定义',
    exactIds: [shadowed],
  })
  write('import', { id: 'V-RET', version: 'A', items: [shadowed, bracket] })

  // 1. Open alert survives BOM retirement and must block deleteCategory
  const alert = {
    id: 'alert-ret',
    analysis: 'an-ret',
    parts: [shadowed, bracket],
    port: '',
    title: '复核',
    date: '2026-01-01',
  }
  s.put('engineering', 'main', { ...s.state().engineering, alerts: [alert] })
  write('retire', { id: 'V-RET' })
  assert.throws(() => write('deleteCategory', { code: '987' }), /跨分类变更/)

  // Close alert -> now test decision protection after rule revoke & BOM retirement
  s.put('engineering', 'main', {
    ...s.state().engineering,
    alerts: [{ ...alert, closed: '2026-01-02' }],
  })
  write('import', { id: 'V-RET2', version: 'A', items: [shadowed, bracket] })
  write('eng:approve', {
    a: shadowed,
    b: bracket,
    confirmed: true,
    scope: '图号',
    kind: '配套',
    check: '校验接口',
  })
  write('decision', { left: shadowed, right: bracket, state: '已验证匹配', note: '已确认' })
  const ruleId = s.state().engineering.rules[0].id
  write('eng:revoke', { id: ruleId, confirmed: true })
  write('retire', { id: 'V-RET2' })
  assert.throws(() => write('deleteCategory', { code: '987' }), /跨分类变更/)

  // Removing decision allows deletion cleanly
  s.db.prepare("DELETE FROM docs WHERE kind='decisions'").run()
  write('deleteCategory', { code: '987' })
  assert.equal(s.state().dict.find((c) => c.code === '987'), undefined)
})
