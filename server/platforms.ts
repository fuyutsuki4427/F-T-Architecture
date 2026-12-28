import type { Bom, State, Index } from './domain.ts'
export type Platform = { id: string; name: string; prefixes: string[] }
export type Binding = { type: 'vehicle' | 'part'; key: string; platformId: string }

export const normalize = (s: string) => s.normalize('NFKC').trim().replace(/\s+/gu, ' ')
export const tagKey = (s: string) => normalize(s).toUpperCase()
export const prefixOf = (id: string) =>
  /^[A-Za-z0-9]{4}\d{5}0000K?$/.test(id) ? id.slice(0, 4).toUpperCase() : ''
export function platformIndex(state: Pick<State, 'platforms' | 'bindings'>, idx: Index) {
  const names = new Map(state.platforms.map((t) => [t.id, t.name]))
  const prefix = new Map(state.platforms.flatMap((t) => t.prefixes.map((c) => [c, t.id] as const)))
  const vehicles = new Map<string, string>(),
    overrides = new Map<string, string>()
  for (const r of state.bindings) (r.type === 'vehicle' ? vehicles : overrides).set(r.key, r.platformId)
  const vehicle = (id: string) => vehicles.get(id) || ''
  const auto = (id: string) => prefix.get(prefixOf(id)) || ''
  const origin = (id: string) => overrides.get(id) ?? auto(id)
  const title = (id: string) => names.get(id) || '未标注'
  const evidence = new Map<string, Map<string, number>>()
  for (const [id, refs] of idx.byId) {
    const counts = new Map<string, number>()
    for (const r of refs) {
      const key = vehicle(r.id)
      counts.set(key, (counts.get(key) || 0) + 1)
    }
    evidence.set(id, counts)
  }
  const uses = (id: string, target: string) => (target ? (evidence.get(id)?.get(target) ?? 0) : 0)
  const relation = (id: string, target: string) =>
    !target || !origin(id) ? '未判定' : origin(id) === target ? '同平台' : '跨平台'
  // A proven application on the target platform is useful even for borrowed parts.
  const rank = (id: string, target: string) =>
    !target ? 0 : origin(id) === target ? 0 : uses(id, target) ? 1 : origin(id) ? 2 : 3
  const sortParts = (ids: string[], target: string) =>
    [...ids].sort((a, b) => rank(a, target) - rank(b, target) || uses(b, target) - uses(a, target))
  const sameCount = (refs: Bom[], target: string) =>
    target ? refs.filter((b) => vehicle(b.id) === target).length : 0
  const orderRefs = (refs: Bom[], target: string) =>
    !target
      ? refs
      : [...refs].sort((a, b) => Number(vehicle(b.id) === target) - Number(vehicle(a.id) === target))
  return {
    vehicle,
    origin,
    auto,
    overrides,
    title,
    relation,
    sortParts,
    uses,
    sameCount,
    orderRefs,
    evidence,
  }
}
