import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeGuideLines,
  buildImportPayload,
  extractDrawingSuggestion,
  isLikelyHeader,
  linesToRaw,
  syncLinesFromRaw,
  validateVehicleId,
} from '../src/workbench/importGuide.ts'
import type { Category } from '../server/domain.ts'

const dict = new Map<string, Category>([
  ['311', { code: '311', name: '前桥', module: '底盘', note: '', groupName: '行走' }],
  ['312', { code: '312', name: '后桥', module: '底盘', note: '', groupName: '行走' }],
])

test('header detection and tab/path drawing suggestion handle common PLM paste issues', () => {
  assert.equal(isLikelyHeader('总成图号'), true)
  assert.equal(isLikelyHeader('图号\t名称'), true)
  assert.equal(isLikelyHeader('DM10311010000K'), false)
  assert.equal(extractDrawingSuggestion('DM10311010000K\t前桥总成'), 'DM10311010000K')
  assert.equal(extractDrawingSuggestion('前桥 / DM10311010000K'), 'DM10311010000K')
  assert.equal(extractDrawingSuggestion('总成图号\t名称'), '')
  assert.equal(extractDrawingSuggestion('纯中文异常'), '')
})

test('validateVehicleId detects invalid format and case-only conflicts', () => {
  assert.match(validateVehicleId('非法编码', [], []), /整机编码/)
  assert.match(
    validateVehicleId('test-01', [{ id: 'TEST-01', version: 'A', items: [] }], []),
    /大小写不同/,
  )
  assert.match(
    validateVehicleId('t-02', [], [{ id: 1, rev: 0, data: { name: 'M1' }, codes: ['T-02'] }]),
    /大小写不同/,
  )
  assert.equal(
    validateVehicleId('TEST-01', [{ id: 'TEST-01', version: 'A', items: [] }], []),
    '',
  )
})

test('analyzeGuideLines classifies errors, review items, new default A/S and overrides accurately', () => {
  let seq = 1
  const lines = syncLinesFromRaw(
    [
      '总成图号',
      'DM10311010000K\t前桥',
      'DM10311020000K', // existing with version S
      'DM10312010000K', // new, prefix matches platform P1
      'XY99311010000K', // new, prefix unlabeled -> review
      'XY99999010000', // new, unknown category + non-standard format + unlabeled -> review
      'DM10312010000K', // duplicate of row 4 -> review
      'OLD0311010000K', // aliased -> error
      'LEG0312010000K', // existing active without version -> review (版本待核实)
    ].join('\n'),
    () => seq++,
  )
  assert.equal(lines.length, 9)
  assert.equal(linesToRaw(lines).split('\n').length, 9)

  const run = (
    defaultPartVersion: 'A' | 'S',
    partVersionOverrides: Record<string, string> = {},
    partPlatformOverrides: Record<string, string> = {},
  ) =>
    analyzeGuideLines({
      lines,
      dict,
      activeParts: new Set(['DM10311020000K', 'LEG0312010000K']),
      partVersions: new Map([['DM10311020000K', 'S']]),
      aliases: { 'part:OLD0311010000K': 'DM10311090000K' },
      previousItems: new Set(),
      originFn: (id) => (id.startsWith('DM10') || id.startsWith('LEG0') ? 'P1' : ''),
      autoPlatformFn: (id) => (id.startsWith('DM10') ? 'P1' : ''),
      defaultPartVersion,
      partVersionOverrides,
      partPlatformOverrides,
      reviewedKeys: {},
    })

  const resA = run('A', { XY99311010000K: 'S转A' }, { XY99311010000K: 'P2' })
  assert.equal(resA.rows[0].status, 'error')
  assert.equal(resA.rows[0].likelyHeader, true)
  assert.equal(resA.rows[1].status, 'error')
  assert.equal(resA.rows[1].suggestedId, 'DM10311010000K')
  assert.equal(resA.rows[2].status, 'ok')
  assert.equal(resA.rows[2].existingVersion, 'S')
  assert.equal(resA.rows[2].effectiveVersion, 'S')
  assert.equal(resA.rows[3].status, 'new')
  assert.equal(resA.rows[3].effectiveVersion, 'A')
  // Row 5 has manual platform P2 so platform is resolved, only 同类多号 with row 3? Wait: row 3 is 311, row 5 is 311!
  assert.equal(resA.rows[4].resolvedPlatformId, 'P2')
  assert.equal(resA.rows[4].effectiveVersion, 'S转A')
  assert.equal(resA.rows[4].isVersionOverridden, true)
  assert.equal(resA.rows[5].status, 'review')
  assert.ok(resA.rows[5].flags.includes('未识别'))
  assert.ok(resA.rows[5].flags.includes('格式待核'))
  assert.ok(resA.rows[5].flags.includes('平台未标注'))
  assert.equal(resA.rows[6].status, 'review')
  assert.ok(resA.rows[6].flags.includes('重复行'))
  assert.equal(resA.rows[7].status, 'error')
  assert.equal(resA.rows[7].aliasTarget, 'DM10311090000K')
  assert.equal(resA.rows[8].status, 'review')
  assert.ok(resA.rows[8].flags.includes('版本待核实'))
  assert.equal(resA.summary.errorCount, 3)
  assert.equal(resA.summary.newCount, 3)
  assert.equal(resA.summary.newVersionCounts.A, 2)
  assert.equal(resA.summary.newVersionCounts['S转A'], 1)
  assert.equal(resA.summary.customNewCount, 1)

  // Switch batch default to 全S
  const resS = run('S', {}, {})
  assert.equal(resS.rows[3].effectiveVersion, 'S')
  assert.equal(resS.rows[4].effectiveVersion, 'S')
  assert.equal(resS.rows[2].effectiveVersion, 'S') // existing stays S
  assert.equal(resS.summary.newVersionCounts.S, 3)
  assert.equal(resS.summary.newVersionCounts.A, 0)
})

test('buildImportPayload includes defaultPartVersion, valid overrides and platform bindings only for included items', () => {
  let seq = 1
  const lines = syncLinesFromRaw('DM10311020000K\nDM10312010000K\nXY99311010000K', () => seq++)
  const { rows } = analyzeGuideLines({
    lines,
    dict,
    activeParts: new Set(['DM10311020000K']),
    partVersions: new Map([['DM10311020000K', 'S']]),
    aliases: {},
    previousItems: new Set(),
    originFn: (id) => (id.startsWith('DM10') ? 'P1' : ''),
    autoPlatformFn: (id) => (id.startsWith('DM10') ? 'P1' : ''),
    defaultPartVersion: 'A',
    partVersionOverrides: {
      DM10311020000K: 'A', // existing version must NOT be emitted
      XY99311010000K: 'S',
      STALE000000000: 'S', // not in items, must NOT be emitted
    },
    partPlatformOverrides: {
      XY99311010000K: 'P1',
      STALE000000000: 'P1',
    },
    reviewedKeys: {},
  })

  const payload = buildImportPayload({
    id: 'TEST-100',
    platformId: 'P1',
    modelId: null,
    version: 'A',
    rows,
    defaultPartVersion: 'A',
    partVersionOverrides: {
      DM10311020000K: 'A',
      XY99311010000K: 'S',
      STALE000000000: 'S',
    },
    partPlatformOverrides: {
      XY99311010000K: 'P1',
      STALE000000000: 'P1',
    },
  })

  assert.deepEqual(payload, {
    id: 'TEST-100',
    platformId: 'P1',
    modelId: null,
    version: 'A',
    items: ['DM10311020000K', 'DM10312010000K', 'XY99311010000K'],
    defaultPartVersion: 'A',
    partVersions: { XY99311010000K: 'S' },
    partBindings: { XY99311010000K: 'P1' },
  })
})

test('review confirmation invalidates automatically when another row creates a new duplicate warning', () => {
  const lines = [
    { key: 1, text: 'DM10311010000K' },
    { key: 2, text: 'XY99312010000K' },
  ]
  const baseArgs = {
    dict,
    activeParts: new Set<string>(),
    partVersions: new Map<string, string>(),
    aliases: {},
    previousItems: new Set<string>(),
    originFn: (id: string) => (id.startsWith('DM10') ? 'P1' : ''),
    autoPlatformFn: (id: string) => (id.startsWith('DM10') ? 'P1' : ''),
    defaultPartVersion: 'A' as const,
    partVersionOverrides: {},
    partPlatformOverrides: {},
  }
  const before = analyzeGuideLines({ ...baseArgs, lines, reviewedKeys: {} })
  assert.equal(before.rows[1].status, 'review')
  assert.equal(before.rows[1].isReviewed, false)
  const confirmed = { 2: before.rows[1].reviewSignature }
  const afterConfirm = analyzeGuideLines({ ...baseArgs, lines, reviewedKeys: confirmed })
  assert.equal(afterConfirm.rows[1].isReviewed, true)
  assert.equal(afterConfirm.summary.unconfirmedReviewCount, 0)

  // Editing row 1 to match row 2 adds 重复行 to row 2, invalidating its previous review confirmation
  const edited = [
    { key: 1, text: 'XY99312010000K' },
    { key: 2, text: 'XY99312010000K' },
  ]
  const afterEdit = analyzeGuideLines({ ...baseArgs, lines: edited, reviewedKeys: confirmed })
  assert.ok(afterEdit.rows[1].flags.includes('重复行'))
  assert.equal(afterEdit.rows[1].isReviewed, false)
  assert.equal(afterEdit.summary.unconfirmedReviewCount, 2)
})

test('unrecognized row clears 未识别 flag when manually assigned a library category and emits partCategories', () => {
  const lines = [
    { key: 1, text: 'DM10311010000K' },
    { key: 2, text: 'EXT-AXLE-01' },
  ]
  const res = analyzeGuideLines({
    lines,
    dict,
    activeParts: new Set(),
    partVersions: new Map(),
    partCategories: new Map(),
    aliases: {},
    previousItems: new Set(),
    originFn: () => 'P1',
    autoPlatformFn: () => 'P1',
    defaultPartVersion: 'A',
    partVersionOverrides: {},
    partPlatformOverrides: {},
    partCategoryOverrides: { 'EXT-AXLE-01': '312', DM10311010000K: '312' },
    reviewedKeys: {},
  })
  assert.equal(res.rows[0].c, '311')
  assert.equal(res.rows[0].isAutoRecognized, true)
  assert.equal(res.rows[0].isCategoryOverridden, false)
  assert.equal(res.rows[1].c, '312')
  assert.equal(res.rows[1].isAutoRecognized, false)
  assert.equal(res.rows[1].isCategoryOverridden, true)
  assert.ok(!res.rows[1].flags.includes('未识别'))
  assert.equal(res.summary.categoryOverrideCount, 1)

  const payload = buildImportPayload({
    id: 'TEST-CAT',
    platformId: 'P1',
    modelId: null,
    version: 'A',
    rows: res.rows,
    defaultPartVersion: 'A',
    partVersionOverrides: {},
    partPlatformOverrides: {},
    partCategoryOverrides: { 'EXT-AXLE-01': '312', DM10311010000K: '312' },
  })
  assert.deepEqual(payload.partCategories, { 'EXT-AXLE-01': '312' })

  // CAT-003: if a draft-assigned category was deleted from dict, buildImportPayload drops it cleanly
  const staleRes = analyzeGuideLines({
    lines: [{ key: 1, text: 'EXT-AXLE-01' }],
    dict,
    activeParts: new Set(),
    partVersions: new Map(),
    partCategories: new Map(),
    aliases: {},
    previousItems: new Set(),
    originFn: () => 'P1',
    autoPlatformFn: () => 'P1',
    defaultPartVersion: 'A',
    partVersionOverrides: {},
    partPlatformOverrides: {},
    partCategoryOverrides: { 'EXT-AXLE-01': '988' },
    reviewedKeys: {},
  })
  assert.equal(staleRes.rows[0].isCategoryOverridden, false)
  const stalePayload = buildImportPayload({
    id: 'TEST-STALE',
    platformId: 'P1',
    modelId: null,
    version: 'A',
    rows: staleRes.rows,
    defaultPartVersion: 'A',
    partVersionOverrides: {},
    partPlatformOverrides: {},
    partCategoryOverrides: { 'EXT-AXLE-01': '988' },
  })
  assert.equal('partCategories' in stalePayload, false)
})

test('extraCodes and exactIds auto-recognize legacy assemblies without 未识别 or 格式待核 warnings', () => {
  const customDict = new Map<string, Category>([
    [
      '960',
      {
        code: '960',
        name: '随机工具及备件',
        module: '附件与涂装',
        groupName: '随机工具及备件',
        note: '',
        extraCodes: ['965'],
        exactIds: ['FT250.49.001'],
      },
    ],
    [
      '311',
      { code: '311', name: '前驱动桥总成', module: '底盘', groupName: '桥', note: '' },
    ],
  ])

  const res = analyzeGuideLines({
    lines: [
      { key: 1, text: 'FT250.49.001' },
      { key: 2, text: 'TA40965010000K' },
      { key: 3, text: 'DM10311010000K' },
    ],
    dict: customDict,
    activeParts: new Set(),
    partVersions: new Map(),
    partCategories: new Map(),
    aliases: {},
    previousItems: new Set(),
    originFn: () => 'P1',
    autoPlatformFn: () => 'P1',
    defaultPartVersion: 'A',
    partVersionOverrides: {},
    partPlatformOverrides: {},
    partCategoryOverrides: { 'FT250.49.001': '311', TA40965010000K: '311' },
    reviewedKeys: {},
  })

  // FT250.49.001 matches 960 via exactIds: auto-recognized, no 未识别, no 格式待核
  assert.equal(res.rows[0].c, '960')
  assert.equal(res.rows[0].isAutoRecognized, true)
  assert.equal(res.rows[0].autoMatchKind, 'exact')
  assert.equal(res.rows[0].isCategoryOverridden, false)
  assert.ok(!res.rows[0].flags.includes('未识别'))
  assert.ok(!res.rows[0].flags.includes('格式待核'))

  // TA40965010000K matches 960 via extraCodes: auto-recognized, triggers 同类多号 against row 1
  assert.equal(res.rows[1].c, '960')
  assert.equal(res.rows[1].isAutoRecognized, true)
  assert.equal(res.rows[1].autoMatchKind, 'extra')
  assert.equal(res.rows[1].matchedCode, '965')
  assert.ok(!res.rows[1].flags.includes('未识别'))
  assert.ok(res.rows[1].flags.includes('同类多号'))

  // Neither auto-recognized row should emit partCategories override
  const payload = buildImportPayload({
    id: 'TEST-LEGACY',
    platformId: 'P1',
    modelId: null,
    version: 'A',
    rows: res.rows,
    defaultPartVersion: 'A',
    partVersionOverrides: {},
    partPlatformOverrides: {},
    partCategoryOverrides: { 'FT250.49.001': '311', TA40965010000K: '311' },
  })
  assert.equal('partCategories' in payload, false)
})
