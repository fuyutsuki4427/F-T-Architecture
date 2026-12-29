import type { Platform, Binding } from './platforms.ts'
export type Category = {
  code: string
  name: string
  module: string
  note: string
  groupName: string
  extraCodes?: string[]
  exactIds?: string[]
}
export type Rule = {
  a: string
  b: string
  kind: string
  check: string
  preset?: boolean
  parts?: string[]
  ruleId?: string
}
export type PartChecks = { id: string; checks: string[] }
export type Decision = { left: string; right: string; state: string; note: string }
export const versions = ['S', 'S转A', 'A']
export const currentVersion = (v: string) => (versions.includes(v) ? v : '')
export type Bom = { id: string; version: string; items: string[] }
export type Plan = { platformId?: string; name: string; base: Bom; items: string[]; focus: string }
export type State = {
  engineering: import('./engineering.ts').Engineering
  parameters: import('./parameters.ts').Machine[]
  resourceEditing: boolean
  demo: boolean
  rev: number
  dict: Category[]
  boms: Bom[]
  platforms: Platform[]
  bindings: Binding[]
  plans: Plan[]
  rules: Rule[]
  partChecks: PartChecks[]
  partVersions: { id: string; version: string }[]
  partCategories?: { id: string; code: string }[]
  decisions: Decision[]
}

export const demoCases = [
  { id: 'SIM-A-0001', title: '柴油驾驶室', focus: '311', frame: false, electric: false },
  { id: 'SIM-ROPS', title: '柴油安全架', focus: '461', frame: true, electric: false },
  { id: 'SIM-EV-CAB', title: '纯电驾驶室', focus: '243', frame: false, electric: true },
  { id: 'SIM-EV-ROPS', title: '纯电安全架', focus: '461', frame: true, electric: true },
]
export const electricCodes = '241 242 243 244 245 246 247'.split(' ')
export const dieselCodes = '100 101 110 220 503 211 212 481'.split(' ')

export const states = ['已验证匹配', '条件匹配', '已知不匹配']
export const code = (item: string) => (/^\d{3}$/.test(item.slice(4, 7)) ? item.slice(4, 7) : '')
export type CategoryResolver = {
  overrides: ReadonlyMap<string, string>
  exactIds: ReadonlyMap<string, string>
  codeAliases: ReadonlyMap<string, string>
}
export type CategoryMap = ReadonlyMap<string, string> | CategoryResolver
export const categoryMap = (list?: { id: string; code: string }[]): Map<string, string> =>
  new Map((list ?? []).map((r) => [r.id, r.code]))

export function categoryResolver(
  dict?: Iterable<Category>,
  list?: { id: string; code: string }[] | ReadonlyMap<string, string>,
): CategoryResolver {
  const overrides = Array.isArray(list) ? categoryMap(list) : list ?? categoryMap()
  const exactIds = new Map<string, string>()
  const codeAliases = new Map<string, string>()
  for (const c of dict ?? []) {
    codeAliases.set(c.code, c.code)
    for (const extra of c.extraCodes ?? []) codeAliases.set(extra, c.code)
    for (const exact of c.exactIds ?? []) exactIds.set(exact, c.code)
  }
  return { overrides, exactIds, codeAliases }
}

export type AutoCategoryMatch = {
  code: string
  kind: 'primary' | 'extra' | 'exact'
  matchedCode?: string
}

export function matchAutoCategory(
  item: string,
  dictOrResolver?: Iterable<Category> | CategoryResolver,
): AutoCategoryMatch | null {
  const resolver = dictOrResolver && 'exactIds' in dictOrResolver
    ? dictOrResolver
    : categoryResolver(dictOrResolver)
  const exact = resolver.exactIds.get(item)
  if (exact) return { code: exact, kind: 'exact' }
  const raw = code(item)
  const canonical = resolver.codeAliases.get(raw)
  if (!canonical) return null
  return { code: canonical, kind: canonical === raw ? 'primary' : 'extra', matchedCode: raw }
}

export function autoCategoryCode(
  item: string,
  dictOrResolver?: Iterable<Category> | CategoryResolver,
): string {
  return matchAutoCategory(item, dictOrResolver)?.code ?? ''
}

export function categoryCode(item: string, catMap?: CategoryMap): string {
  if (catMap && 'exactIds' in catMap && 'codeAliases' in catMap)
    return autoCategoryCode(item, catMap) || catMap.overrides.get(item) || code(item)
  return catMap?.get(item) || code(item)
}
export const pair = (a: string, b: string) => [a, b].sort().join('|')
export const unique = <T>(a: T[]) => [...new Set(a)]
export function parse(raw: string, dict: Map<string, Category>, catMap?: CategoryMap) {
  const resolver = catMap && 'exactIds' in catMap ? catMap : categoryResolver(dict.values(), catMap)
  const seen = new Set<string>(),
    classes = new Set<string>()
  return raw.split(/\r\n?|\n/).flatMap((line, i) => {
    const id = line.trim()
    if (!id) return []
    const c = categoryCode(id, resolver)
    const autoMatch = matchAutoCategory(id, resolver)
    const flags: string[] = []
    const invalid = /[\t/\\\0]/.test(line) || !valid(id)
    if (invalid) flags.push('非纯图号')
    if (!dict.has(c)) flags.push('未识别')
    if (autoMatch?.kind !== 'exact' && !/^[A-Z0-9]{4}\d{5}0000K$/.test(id)) flags.push('格式待核')
    if (seen.has(id)) flags.push('重复行')
    else if (c && classes.has(c)) flags.push('同类多号')
    seen.add(id)
    if (c) classes.add(c)
    return [{ row: i + 1, id, c, flags, invalid }]
  })
}
export function valid(x: string) {
  return typeof x === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(x)
}
export function grouped(items: string[], catMap?: CategoryMap) {
  const m = new Map<string, string[]>()
  for (const id of items) {
    const k = categoryCode(id, catMap) || '?' + id
    if (!m.has(k)) m.set(k, [])
    m.get(k)!.push(id)
  }
  return m
}
export function diff(a: string[], b: string[], catMap?: CategoryMap) {
  const x = grouped(a, catMap),
    y = grouped(b, catMap)
  return unique([...x.keys(), ...y.keys()])
    .sort()
    .flatMap((c) => {
      const from = x.get(c) || [],
        to = y.get(c) || []
      if ([...from].sort().join('|') === [...to].sort().join('|')) return []
      return [{ c, from, to, kind: !from.length ? '新增' : !to.length ? '移除' : '变更' }]
    })
}
export function indexBoms(boms: Bom[], catMap?: CategoryMap) {
  const byId = new Map<string, Bom[]>(),
    byCode = new Map<string, string[]>()
  for (const b of boms)
    for (const id of unique(b.items)) {
      if (!byId.has(id)) {
        byId.set(id, [])
        const c = categoryCode(id, catMap)
        if (!byCode.has(c)) byCode.set(c, [])
        byCode.get(c)!.push(id)
      }
      byId.get(id)!.push(b)
    }
  return { byId, byCode }
}
export type Index = ReturnType<typeof indexBoms>
export function adjacent(c: string, rules: Rule[]) {
  return rules.flatMap((r) =>
    r.a === c ? [{ ...r, target: r.b }] : r.b === c ? [{ ...r, target: r.a }] : [],
  )
}
// Do not require the alternative operator station or powertrain on shared components.
// Keep links to present parts, including mixed lists, and missing items within a subsystem.
export function applicable(c: string, items: string[], rules: Rule[], catMap?: CategoryMap) {
  const present = new Set(items.map((i) => categoryCode(i, catMap)))
  const ev = present.has('243') && present.has('241') && !present.has('100')
  return adjacent(c, rules).filter(({ target, preset }) => {
    if (!preset || present.has(target)) return true
    if (target === '451' && present.has('461')) return false
    if (
      ['461', '452', '620'].includes(target) &&
      !present.has('461') &&
      present.has('451') &&
      !['461', '452', '620'].includes(c)
    )
      return false
    if (ev && dieselCodes.includes(target) && !dieselCodes.includes(c)) return false
    if (
      electricCodes.includes(target) &&
      !electricCodes.includes(c) &&
      !electricCodes.some((k) => present.has(k)) &&
      present.has('100')
    )
      return false
    return true
  })
}
export function links(
  source: string,
  items: string[],
  rules: Rule[],
  idx: Index,
  decisions: Decision[],
  catMap?: CategoryMap,
) {
  const refs = idx.byId.get(source) || []
  const targets = applicable(categoryCode(source, catMap), items, rules, catMap)
  const current = grouped(items, catMap)
  const counts = new Map<string, number>()
  for (const b of refs) for (const id of unique(b.items)) counts.set(id, (counts.get(id) || 0) + 1)
  return targets.flatMap((r) => {
    const options = (idx.byCode.get(r.target) || [])
      .filter((v) => counts.has(v))
      .sort((a, b) => counts.get(b)! - counts.get(a)!)
    return (current.get(r.target) || [''])
      .filter((id) => !r.parts?.length || (r.parts.includes(source) && r.parts.includes(id)))
      .map((id) => {
        const record = decisions.find((d) => pair(d.left, d.right) === pair(id, source))
        const n = counts.get(id) || 0
        const status = record?.state || (!id ? '清单未列' : n ? '历史有搭配' : '暂无依据')
        return { ...r, source, id, options, record, n, total: refs.length, status }
      })
  })
}
// Compare every edge touched by a change, even if it is no longer selected.
export function impacts(
  base: string[],
  items: string[],
  rules: Rule[],
  idx: Index,
  decisions: Decision[],
  catMap?: CategoryMap,
) {
  const changes = diff(base, items, catMap)
  const changed = new Set(changes.map((d) => d.c)),
    seen = new Set<string>()
  const out: ReturnType<typeof links> = []
  for (const d of changes)
    for (const source of unique(d.to.length ? d.to : d.from)) {
      for (const e of links(source, items, rules, idx, decisions, catMap)) {
        const key = pair(source, e.id || e.target) + (e.ruleId || '')
        if (seen.has(key)) continue
        seen.add(key)
        out.push(d.to.length ? e : { ...e, status: '源件移除', n: 0, record: undefined })
      }
    }
  const direct = unique(out.map((e) => e.target)).filter((c) => !changed.has(c))
  const indirect = unique(direct.flatMap((c) => adjacent(c, rules).map((e) => e.target))).filter(
    (c) =>
      !direct.includes(c) &&
      !changed.has(c) &&
      items.some((i) => categoryCode(i, catMap) === c),
  )
  return { changes, out, indirect }
}

// All related positions must come from the same active BOM, including multiplicity.
export function bundles(
  source: string,
  items: string[],
  rules: Rule[],
  idx: Index,
  catMap?: CategoryMap,
) {
  const sourceCat = categoryCode(source, catMap)
  const targets = unique(
    applicable(sourceCat, items, rules, catMap)
      .filter((r) => !r.parts?.length || r.parts.includes(source))
      .map((e) => e.target),
  )
  const wanted = new Set([...targets, sourceCat])
  const groups = new Map<string, Bom[]>()
  const signature = (a: string[]) =>
    a
      .filter((i) => wanted.has(categoryCode(i, catMap)))
      .sort()
      .join('|')
  const now = signature(items)
  for (const bom of idx.byId.get(source) || []) {
    const key = signature(bom.items)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(bom)
  }
  return [...groups.entries()]
    .map(([k, refs]) => {
      const ids = k.split('|')
      const gap = diff(
        items.filter((i) => wanted.has(categoryCode(i, catMap))),
        ids,
        catMap,
      )
      const available = targets.filter((c) => ids.some((i) => categoryCode(i, catMap) === c))
      const eligible = gap.filter(
        (r) => r.c !== sourceCat && r.to.length === 1 && r.from.length === 1,
      )
      return {
        ids,
        refs,
        gap,
        eligible,
        exact: k === now,
        complete: available.length === targets.length,
      }
    })
    .sort((x, y) => x.gap.length - y.gap.length || y.refs.length - x.refs.length)
}
export function followPaths(changed: string[], present: string[], rules: Rule[]) {
  return changed.flatMap((c) =>
    adjacent(c, rules)
      .filter((r) => present.includes(r.target))
      .flatMap((r) =>
        adjacent(r.target, rules)
          .filter(
            (next) =>
              present.includes(next.target) &&
              !changed.includes(next.target) &&
              !adjacent(c, rules).some((t) => t.target === next.target),
          )
          .map((next) => ({ c, via: r.target, end: next.target, check: next.check })),
      ),
  )
}
