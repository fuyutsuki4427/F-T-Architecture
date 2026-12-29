import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Store } from '../server/store.ts'
import {
  bundles,
  categoryCode,
  categoryMap,
  diff,
  grouped,
  impacts,
  indexBoms,
  links,
  parse,
} from '../server/domain.ts'
import { discover, trace } from '../server/engineering.ts'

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
