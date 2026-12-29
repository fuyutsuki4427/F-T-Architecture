import { categoryCode, categoryResolver, pair, unique, indexBoms, applicable } from './domain.ts'
import type { State, Rule, Bom, CategoryMap } from './domain.ts'
import { platformIndex } from './platforms.ts'
export type Field = { name: string; unit: string; mate: string; value: string }
export type Spec = {
  id: string
  name: string
  shared: boolean
  fields: Field[]
  note: string
  basis: string
}
export type Port = { id: string; part: string; name: string; target: string; spec: string }
export type Requirement = Rule & { id: string; platform: string; parts: string[] }
export type Case = {
  id: string
  title: string
  stage: string
  condition: string
  cause: string
  fix: string
  basis: string
  result: string
  platform: string
  vehicles: string[]
  parts: string[]
  classes: string[]
  ports: string[]
  published: boolean
}
type Route = { ids: string[]; refs: string[]; checks: string[]; cycle: boolean }
export type Analysis = {
  id: string
  date: string
  source: string
  note: string
  result: string
  routes: Route[]
  focus: string[]
  parts: Record<string, string>
  vehicles: Record<string, string>
  ports: (Port & { detail: Spec })[]
}
export type Alert = {
  id: string
  analysis: string
  parts: string[]
  port: string
  title: string
  date: string
  closed?: string
  result?: string
  basis?: string
}
export type Engineering = {
  aliases?: Record<string, string>
  specs: Spec[]
  ports: Port[]
  rules: Requirement[]
  ignored: string[]
  special: { part: string; reason: string }[]
  cases: Case[]
  analyses: Analysis[]
  alerts: Alert[]
}
export function emptyEngineering(): Engineering {
  return {
    specs: [],
    ports: [],
    rules: [],
    ignored: [],
    special: [],
    cases: [],
    analyses: [],
    alerts: [],
  }
}
export function effective(s: State, platform: string, items: string[]): Rule[] {
  const p = s.platforms.find((t) => t.id === platform)
  return [
    ...s.rules.map((r) => ({ ...r, kind: '分类 · ' + r.kind })),
    ...s.engineering.rules
      .filter(
        (r) => (!r.platform || r.platform === platform) && r.parts.every((id) => items.includes(id)),
      )
      .map((r) => ({
        ...r,
        ruleId: r.id,
        kind: (r.platform ? '平台 ' + p?.name : r.parts.length ? '图号' : '分类') + ' · ' + r.kind,
      })),
  ]
}
export function trace(s: State, source: string, expanded: string[][] = []) {
  const map = new Map<string, Route>()
  const byVehicle = new Map(
    s.bindings.filter((b) => b.type === 'vehicle').map((b) => [b.key, b.platformId]),
  )
  const more = new Set(expanded.map((p) => p.join('|')))
  const catMap = categoryResolver(s.dict, s.partCategories)
  for (const b of s.boms) {
    if (!b.items.includes(source)) continue
    const platform = byVehicle.get(b.id) || ''
    const rules = effective(s, platform, b.items)
    const visit = (ids: string[], checks: string[]) => {
      const k = ids.join('|'),
        last = ids[ids.length - 1]!
      const cycle = ids.indexOf(last) < ids.length - 1
      const row = map.get(k) ?? { ids, refs: [] as string[], checks: [] as string[], cycle }
      row.refs.push(b.id)
      row.checks = unique([...row.checks, ...checks])
      map.set(k, row)
      if (cycle || (ids.length >= 3 && !more.has(k))) return
      const edges = applicable(categoryCode(last, catMap), b.items, rules, catMap)
      for (const next of unique(b.items)) {
        const match = edges.filter(
          (r) =>
            r.target === categoryCode(next, catMap) &&
            (!r.parts?.length || (r.parts.includes(last) && r.parts.includes(next))),
        )
        if (match.length)
          visit(
            [...ids, next],
            match.map((r) => r.kind + ' · ' + r.check),
          )
      }
    }
    visit([source], [])
  }
  return [...map.values()].sort((a, b) => a.ids.length - b.ids.length || b.refs.length - a.refs.length)
}
export function notices(
  s: State,
  items: string[],
  platform: string,
  vehicle: string,
  includeArchive = false,
) {
  const e = s.engineering
  const catMap = categoryResolver(s.dict, s.partCategories)
  items = items.map((x) =>
    e.aliases && Object.prototype.hasOwnProperty.call(e.aliases, 'part:' + x) ? e.aliases['part:' + x] : x,
  )
  vehicle = e.aliases?.['vehicle:' + vehicle] ?? vehicle
  const rows = e.alerts
    .filter((a) => !a.closed && a.parts.every((x) => items.includes(x)))
    .map(
      (a) =>
        '待复核 · ' + a.parts.join(' ↔ ') + ' · ' + a.title + ' · ' + new Date(a.date).toLocaleString(),
    )
  for (const c of e.cases) {
    if (
      (!c.published && !includeArchive) ||
      (c.platform && c.platform !== platform) ||
      (c.vehicles.length && !c.vehicles.includes(vehicle))
    )
      continue
    if (
      c.parts.length + c.classes.length + c.ports.length &&
      !items.some(
        (i) =>
          c.parts.includes(i) ||
          c.classes.includes(categoryCode(i, catMap)) ||
          e.ports.some((p) => p.part === i && c.ports.includes(p.id)),
      )
    )
      continue
    rows.push(
      (c.published ? '经验提醒' : '案例档案') +
        ' · ' +
        c.title +
        ' · ' +
        [c.condition, c.fix, c.basis].filter(Boolean).join(' / '),
    )
  }
  return rows
}
export function discover(boms: Bom[], left: string, min: number, catMap?: CategoryMap) {
  const idx = indexBoms(boms, catMap),
    rows: { a: string; b: string; n: number; x: number; y: number; key: string }[] = []
  for (const [a, refs] of idx.byId) {
    if ((left && a !== left) || refs.length < min) continue
    const counts = new Map<string, number>()
    const catA = categoryCode(a, catMap)
    for (const r of refs)
      for (const b of unique(r.items)) {
        const catB = categoryCode(b, catMap)
        if ((left || a < b) && catA !== catB && catA && catB)
          counts.set(b, (counts.get(b) || 0) + 1)
      }
    for (const [b, n] of counts)
      if (n >= min) rows.push({ a, b, n, x: refs.length, y: idx.byId.get(b)!.length, key: pair(a, b) })
  }
  return rows.sort((a, b) => b.n ** 2 / (b.x * b.y) - a.n ** 2 / (a.x * a.y) || b.n - a.n)
}
export const ratio = (x: number, y: number) => (y ? ((100 * x) / y).toFixed(1) + '%' : '—')
export function overlap(a: string[], b: string[]) {
  const right = new Set(b),
    shared = unique(a).filter((i) => right.has(i)),
    total = unique([...a, ...b])
  return {
    shared,
    total,
    rate: ratio(shared.length, total.length),
    left: ratio(shared.length, new Set(a).size),
    right: ratio(shared.length, right.size),
  }
}
export function reuse(s: State, boms: Bom[]) {
  const idx = indexBoms(boms),
    tags = platformIndex(s, idx)
  const groups = s.platforms
    .map((t) => {
      const refs = boms.filter((b) => tags.vehicle(b.id) === t.id)
      const ids = unique(refs.flatMap((b) => b.items))
      const unknown = ids.filter((id) => !tags.origin(id))
      const borrowed = ids.filter((id) => tags.relation(id, t.id) === '跨平台')
      return {
        ...t,
        refs,
        ids,
        unknown,
        borrowed,
        rate: ratio(borrowed.length, ids.length - unknown.length),
      }
    })
    .filter((t) => t.refs.length)
  return { idx, tags, groups }
}
export function compareFields(a: Field[], b: Field[], opposite: boolean) {
  const used = new Set<Field>()
  const rows = a.map((x) => {
    const y = b.find(
      (v) =>
        !used.has(v) &&
        (opposite
          ? x.mate
            ? x.mate === v.name
            : v.mate
              ? v.mate === x.name
              : v.name === x.name
          : x.name === v.name),
    )
    if (y) used.add(y)
    return {
      a: x as Field | undefined,
      b: y,
      diff: !y || !x.value || !y.value || x.value !== y.value || x.unit !== y.unit,
    }
  })
  for (const v of b) if (!used.has(v)) rows.push({ a: undefined, b: v, diff: true })
  return rows
}
