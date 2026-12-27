import type { Bom } from '../server/domain.ts'

type Parameter = { data: Record<string, string> }
export type LinkFilter = 'all' | 'linked' | 'missing'

export function linkMatches(filter: LinkFilter, present: boolean) {
  return filter === 'all' || (filter === 'linked') === present
}

// Join on the exact code. Case folding applies only to free-text searches.
export function vehicleIndex<T extends Parameter>(boms: Bom[], machines: T[]) {
  const parameters = new Map(machines.map((m) => [m.data.name, m]))
  const lists = new Map(boms.map((b) => [b.id, b]))
  const text = new Map<string, string>()
  for (const id of new Set([...lists.keys(), ...parameters.keys()])) {
    const b = lists.get(id)
    text.set(
      id,
      [id, ...Object.values(parameters.get(id)?.data ?? {}), b?.version, ...(b?.items ?? [])]
        .join('\n')
        .toLowerCase(),
    )
  }
  function search(input: string) {
    const words = input.toLowerCase().trim().split(/\s+/).filter(Boolean)
    return (id: string, extra = '') => {
      if (!words.length) return true
      const value = text.get(id) ?? ''
      const labels = extra.toLowerCase()
      return words.every((term) => value.includes(term) || labels.includes(term))
    }
  }
  return { parameters, lists, search }
}

export function parameterSummary(m?: Parameter) {
  if (!m) return ''
  const { power, engine, brand, cab, drive } = m.data
  return (
    [power && power + ' PS', engine || brand, cab || drive].filter(Boolean).join(' · ') ||
    '已建参数档案'
  )
}
