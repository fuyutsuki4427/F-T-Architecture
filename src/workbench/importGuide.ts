import {
  categoryResolver,
  code,
  currentVersion,
  matchAutoCategory,
  valid,
  type AutoCategoryMatch,
} from '../../server/domain.ts'
import type { Bom, Category } from '../../server/domain.ts'
import type { Machine } from '../../server/parameters.ts'

export type DefaultPartVersion = 'A' | 'S'
export type GuideLine = { key: number; text: string }
export type GuideStatus = 'error' | 'review' | 'new' | 'ok'

export type GuideRow = {
  key: number
  row: number
  raw: string
  id: string
  autoCode: string
  c: string
  isAutoRecognized: boolean
  autoMatchKind?: AutoCategoryMatch['kind']
  matchedCode?: string
  isCategoryOverridden: boolean
  empty: boolean
  invalid: boolean
  aliasTarget: string
  likelyHeader: boolean
  suggestedId: string
  flags: string[]
  blockingReasons: string[]
  reviewReasons: string[]
  reviewSignature: string
  isReviewed: boolean
  isNew: boolean
  existingVersion: string
  effectiveVersion: string
  isVersionOverridden: boolean
  resolvedPlatformId: string
  isPlatformOverridden: boolean
  needsPlatform: boolean
  status: GuideStatus
}

export type GuideSummary = {
  total: number
  uniqueCount: number
  errorCount: number
  reviewCount: number
  unconfirmedReviewCount: number
  newCount: number
  existingCount: number
  newVersionCounts: Record<'A' | 'S' | 'S转A', number>
  customNewCount: number
  platformOverrideCount: number
  categoryOverrideCount: number
  unlabeledCount: number
  quickFixCount: number
}

const HEADER_RE =
  /^(总成图号|总成号|总成编码|图号|物料编码|物料号|件号|代号|零件号|编号|名称|序号|bom|part|item|code|drawing|id)$/i

export function syncLinesFromRaw(raw: string, nextKey: () => number): GuideLine[] {
  return raw.split(/\r\n?|\n/).flatMap((line) => {
    if (!line.trim()) return []
    return [{ key: nextKey(), text: line }]
  })
}

export function linesToRaw(lines: GuideLine[]): string {
  return lines.map((line) => line.text).join('\n')
}

export function isLikelyHeader(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return false
  const first = trimmed.split(/[\t,，;；\s/|\\]+/)[0] || ''
  return HEADER_RE.test(trimmed) || HEADER_RE.test(first)
}

export function extractDrawingSuggestion(text: string): string {
  const trimmed = text.trim()
  if (!trimmed || isLikelyHeader(trimmed)) return ''
  const tokens = trimmed.split(/[\t,，;；\s/|\\]+/).filter(Boolean)
  if (tokens.length <= 1) return ''
  const standard = tokens.find((t) => /^[A-Za-z0-9]{4}\d{5}0000K?$/.test(t) && valid(t))
  if (standard && standard !== trimmed) return standard
  const candidate = tokens.find(
    (t) => valid(t) && /^(?=.*\d)[A-Za-z0-9][A-Za-z0-9._-]{3,79}$/.test(t),
  )
  return candidate && candidate !== trimmed ? candidate : ''
}

export function validateVehicleId(
  id: string,
  boms: Bom[],
  parameters: Machine[],
): string {
  if (!id) return ''
  if (!valid(id)) return '整机编码仅支持英文、数字、点、下划线和短横线，最长 80 位'
  const lower = id.toLowerCase()
  const bomConflict = boms.find((b) => b.id.toLowerCase() === lower && b.id !== id)
  if (bomConflict) return `与现有整机 ${bomConflict.id} 仅大小写不同，请核实`
  for (const m of parameters) {
    const codeConflict = (m.codes ?? []).find((c) => c.toLowerCase() === lower && c !== id)
    if (codeConflict) return `与已有整机编码 ${codeConflict} 仅大小写不同，请核实`
  }
  return ''
}

export function analyzeGuideLines(params: {
  lines: GuideLine[]
  dict: Map<string, Category>
  activeParts: Set<string>
  partVersions: Map<string, string>
  partCategories?: Map<string, string>
  aliases: Record<string, string>
  previousItems: Set<string>
  originFn: (id: string) => string
  autoPlatformFn: (id: string) => string
  defaultPartVersion: DefaultPartVersion
  partVersionOverrides: Record<string, string>
  partPlatformOverrides: Record<string, string>
  partCategoryOverrides?: Record<string, string>
  reviewedKeys: Record<number, string>
}): { rows: GuideRow[]; summary: GuideSummary } {
  const {
    lines,
    dict,
    activeParts,
    partVersions,
    partCategories = new Map<string, string>(),
    aliases,
    previousItems,
    originFn,
    autoPlatformFn,
    defaultPartVersion,
    partVersionOverrides,
    partPlatformOverrides,
    partCategoryOverrides = {},
    reviewedKeys,
  } = params

  const resolver = categoryResolver(dict.values(), partCategories)
  const firstRowById = new Map<string, number>()
  const firstRowByClass = new Map<string, number>()
  const rows: GuideRow[] = lines.map((line, idx) => {
    const rowNum = idx + 1
    const raw = line.text
    const id = raw.trim()
    const empty = !id
    const autoCode = empty ? '' : code(id)
    const invalid = empty || /[\t/\\\0]/.test(raw) || !valid(id)
    const likelyHeader = invalid && !empty && isLikelyHeader(raw)
    const suggestedId = invalid && !empty && !likelyHeader ? extractDrawingSuggestion(raw) : ''
    const aliasTarget =
      !invalid && aliases['part:' + id] && !previousItems.has(id) ? aliases['part:' + id] : ''
    const autoMatch = !invalid && !aliasTarget ? matchAutoCategory(id, resolver) : null
    const isAutoRecognized = !!autoMatch && dict.has(autoMatch.code)
    const hasCategoryOverride =
      !invalid &&
      !aliasTarget &&
      !isAutoRecognized &&
      Object.prototype.hasOwnProperty.call(partCategoryOverrides, id)
    const manualCategory =
      !invalid && !aliasTarget && !isAutoRecognized
        ? hasCategoryOverride
          ? partCategoryOverrides[id]
          : (partCategories.get(id) ?? '')
        : ''
    const isCategoryOverridden =
      !invalid && !aliasTarget && !isAutoRecognized && !!manualCategory && dict.has(manualCategory)
    const c = isAutoRecognized ? autoMatch!.code : isCategoryOverridden ? manualCategory : autoCode

    const flags: string[] = []
    const blockingReasons: string[] = []
    const reviewReasons: string[] = []

    if (empty) {
      flags.push('空行')
      blockingReasons.push('图号不能为空，请手动补全或删除此行')
    } else if (invalid) {
      flags.push(likelyHeader ? '疑似表头' : '非纯图号')
      blockingReasons.push(
        likelyHeader
          ? '疑似粘贴了表头文字，建议直接删除此行'
          : suggestedId
            ? `包含多余列或特殊字符，可点击提取图号 ${suggestedId} 或手动修改`
            : '非纯图号（含空格、制表符、路径或中文字符），请手动修正或删除',
      )
    }

    if (aliasTarget) {
      flags.push('已更正图号')
      blockingReasons.push(`该图号已更正为 ${aliasTarget}，请替换后再导入`)
    }

    const existingVersion = !invalid ? currentVersion(partVersions.get(id) ?? '') : ''
    const isNew = !invalid && !aliasTarget && !activeParts.has(id) && !existingVersion

    const hasPlatformOverride =
      !invalid && Object.prototype.hasOwnProperty.call(partPlatformOverrides, id)
    const overridePlatform = hasPlatformOverride ? partPlatformOverrides[id] : undefined
    const resolvedPlatformId = invalid
      ? ''
      : hasPlatformOverride
        ? overridePlatform === 'auto'
          ? autoPlatformFn(id)
          : (overridePlatform ?? '')
        : originFn(id)

    const overrideVersion =
      !invalid && Object.prototype.hasOwnProperty.call(partVersionOverrides, id)
        ? currentVersion(partVersionOverrides[id] ?? '')
        : ''
    const effectiveVersion = existingVersion
      ? existingVersion
      : overrideVersion
        ? overrideVersion
        : isNew
          ? defaultPartVersion
          : ''
    const isVersionOverridden = !existingVersion && !!overrideVersion && (isNew ? overrideVersion !== defaultPartVersion : true)

    if (!invalid && !aliasTarget) {
      if (!dict.has(c)) {
        flags.push('未识别')
        reviewReasons.push('未命中分类代号（第 5–7 位）或精确图号规则，请核对图号或手动指定库内总成分类')
      }
      if (autoMatch?.kind !== 'exact' && !/^[A-Z0-9]{4}\d{5}0000K$/.test(id)) {
        flags.push('格式待核')
        reviewReasons.push('非标准 14 位图号格式，请核对是否有漏字或后缀偏差')
      }
      const prevSame = firstRowById.get(id)
      if (prevSame !== undefined) {
        flags.push('重复行')
        reviewReasons.push(`与第 ${prevSame} 行图号重复，若为同件多装可保留，误粘贴请删除`)
      } else if (c && firstRowByClass.has(c)) {
        flags.push('同类多号')
        reviewReasons.push(`与第 ${firstRowByClass.get(c)} 行同属 ${c} 分类，请核对是否同机多装`)
      }
      if (!resolvedPlatformId) {
        flags.push('平台未标注')
        reviewReasons.push('未通过前缀识别到来源平台，建议手动补全来源平台')
      }
      if (!isNew && !existingVersion && !overrideVersion) {
        flags.push('版本待核实')
        reviewReasons.push('库内已有该总成但尚未标注版本，可在此顺手补全当前版本')
      }
    }

    if (!invalid) {
      if (!firstRowById.has(id)) firstRowById.set(id, rowNum)
      if (c && !firstRowByClass.has(c)) firstRowByClass.set(c, rowNum)
    }

    const status: GuideStatus =
      blockingReasons.length > 0
        ? 'error'
        : reviewReasons.length > 0
          ? 'review'
          : isNew
            ? 'new'
            : 'ok'
    const reviewSignature = reviewReasons.join('|')
    const isReviewed = status === 'review' && reviewedKeys[line.key] === reviewSignature

    return {
      key: line.key,
      row: rowNum,
      raw,
      id,
      autoCode,
      c,
      isAutoRecognized,
      autoMatchKind: isAutoRecognized ? autoMatch?.kind : undefined,
      matchedCode: isAutoRecognized ? autoMatch?.matchedCode : undefined,
      isCategoryOverridden,
      empty,
      invalid,
      aliasTarget,
      likelyHeader,
      suggestedId,
      flags,
      blockingReasons,
      reviewReasons,
      reviewSignature,
      isReviewed,
      isNew,
      existingVersion,
      effectiveVersion,
      isVersionOverridden,
      resolvedPlatformId,
      isPlatformOverridden: hasPlatformOverride,
      needsPlatform: !invalid && !aliasTarget && !resolvedPlatformId,
      status,
    }
  })

  const uniqueValid = new Map<string, GuideRow>()
  for (const r of rows) {
    if (!r.invalid && !r.aliasTarget && !uniqueValid.has(r.id)) uniqueValid.set(r.id, r)
  }

  const newVersionCounts: Record<'A' | 'S' | 'S转A', number> = { A: 0, S: 0, S转A: 0 }
  let newCount = 0
  let existingCount = 0
  let customNewCount = 0
  let platformOverrideCount = 0
  let categoryOverrideCount = 0
  let unlabeledCount = 0
  for (const r of uniqueValid.values()) {
    if (r.isNew) {
      newCount++
      if (r.effectiveVersion === 'A' || r.effectiveVersion === 'S' || r.effectiveVersion === 'S转A') {
        newVersionCounts[r.effectiveVersion]++
      }
      if (r.isVersionOverridden) customNewCount++
    } else {
      existingCount++
    }
    if (r.isPlatformOverridden) platformOverrideCount++
    if (r.isCategoryOverridden) categoryOverrideCount++
    if (!r.resolvedPlatformId) unlabeledCount++
  }

  const errorCount = rows.filter((r) => r.status === 'error').length
  const reviewRows = rows.filter((r) => r.status === 'review')
  const unconfirmedReviewCount = reviewRows.filter((r) => !r.isReviewed).length
  const quickFixCount = rows.filter(
    (r) => r.likelyHeader || r.empty || !!r.suggestedId || !!r.aliasTarget,
  ).length

  return {
    rows,
    summary: {
      total: rows.length,
      uniqueCount: uniqueValid.size,
      errorCount,
      reviewCount: reviewRows.length,
      unconfirmedReviewCount,
      newCount,
      existingCount,
      newVersionCounts,
      customNewCount,
      platformOverrideCount,
      categoryOverrideCount,
      unlabeledCount,
      quickFixCount,
    },
  }
}

export function buildImportPayload(params: {
  id: string
  platformId: string
  modelId: number | null
  version: string
  rows: GuideRow[]
  defaultPartVersion: DefaultPartVersion
  partVersionOverrides: Record<string, string>
  partPlatformOverrides: Record<string, string>
  partCategoryOverrides?: Record<string, string>
}) {
  const {
    id,
    platformId,
    modelId,
    version,
    rows,
    defaultPartVersion,
    partVersionOverrides,
    partPlatformOverrides,
    partCategoryOverrides = {},
  } = params
  const items = rows.map((r) => r.id)
  const uniqueIds = new Set(items)
  const existingVersions = new Map<string, string>()
  const rowById = new Map<string, GuideRow>()
  for (const r of rows) {
    if (!existingVersions.has(r.id)) existingVersions.set(r.id, r.existingVersion)
    if (!rowById.has(r.id)) rowById.set(r.id, r)
  }

  const partVersions: Record<string, string> = {}
  for (const partId of uniqueIds) {
    if (existingVersions.get(partId)) continue
    const explicit = currentVersion(partVersionOverrides[partId] ?? '')
    if (explicit) partVersions[partId] = explicit
  }

  const partBindings: Record<string, string> = {}
  for (const partId of uniqueIds) {
    if (Object.prototype.hasOwnProperty.call(partPlatformOverrides, partId)) {
      partBindings[partId] = partPlatformOverrides[partId]
    }
  }

  const partCategories: Record<string, string> = {}
  for (const partId of uniqueIds) {
    const row = rowById.get(partId)
    if (!row || row.isAutoRecognized) continue
    if (Object.prototype.hasOwnProperty.call(partCategoryOverrides, partId)) {
      const val = partCategoryOverrides[partId]
      if (val === '' || (row.isCategoryOverridden && row.c === val)) {
        partCategories[partId] = val
      }
    }
  }

  return {
    id,
    platformId,
    modelId,
    version,
    items,
    defaultPartVersion,
    ...(Object.keys(partVersions).length ? { partVersions } : {}),
    ...(Object.keys(partBindings).length ? { partBindings } : {}),
    ...(Object.keys(partCategories).length ? { partCategories } : {}),
  }
}
