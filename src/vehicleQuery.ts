import type { Bom } from '../server/domain.ts'

export type Parameter = {
  id?: number
  codes?: string[]
  data: Record<string, string>
}
export type LinkFilter = 'all' | 'linked' | 'missing'

export function linkMatches(filter: LinkFilter, present: boolean) {
  return filter === 'all' || (filter === 'linked') === present
}

export function splitCodes(raw = ''): string[] {
  return [
    ...new Set(
      raw
        .split(/[\r\n,，、;；]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ]
}

export function machineCodes(m?: Parameter): string[] {
  if (!m) return []
  if (Array.isArray(m.codes)) return m.codes
  return splitCodes(m.data.codes)
}

// Join child vehicle codes (整机唯一编码) to their parent model (机型).
// Case folding applies only to free-text searches.
export function vehicleIndex<T extends Parameter>(boms: Bom[], machines: T[]) {
  const lists = new Map(boms.map((b) => [b.id, b]))
  const models = new Map(machines.map((m) => [m.data.name, m]))
  const parameters = new Map<string, T>()
  const modelBoms = new Map<string, Bom[]>()
  for (const m of machines) {
    const codes = Array.isArray(m.codes)
      ? m.codes
      : m.data.codes !== undefined
        ? splitCodes(m.data.codes)
        : [m.data.name]
    const linked: Bom[] = []
    for (const c of codes) {
      if (!parameters.has(c)) parameters.set(c, m)
      const b = lists.get(c)
      if (b) linked.push(b)
    }
    modelBoms.set(m.data.name, linked)
  }
  const vehicleText = new Map<string, string>()
  for (const b of boms) {
    const parent = parameters.get(b.id)
    const parentValues = parent
      ? Object.entries(parent.data)
          .filter(([k]) => k !== 'codes')
          .map(([, v]) => v)
      : []
    vehicleText.set(
      b.id,
      [b.id, b.version, ...b.items, ...parentValues].join('\n').toLowerCase(),
    )
  }
  const modelText = new Map<string, string>()
  for (const m of machines) {
    const linked = modelBoms.get(m.data.name) ?? []
    const codes = machineCodes(m)
    modelText.set(
      m.data.name,
      [
        m.data.name,
        ...codes,
        ...Object.values(m.data),
        ...linked.flatMap((b) => [b.id, b.version, ...b.items]),
      ]
        .join('\n')
        .toLowerCase(),
    )
  }
  function search(input: string) {
    const words = input.toLowerCase().trim().split(/\s+/).filter(Boolean)
    return (id: string, extra = '') => {
      if (!words.length) return true
      const value = vehicleText.get(id) ?? modelText.get(id) ?? ''
      const labels = extra.toLowerCase()
      return words.every((term) => value.includes(term) || labels.includes(term))
    }
  }
  function searchModel(input: string) {
    const words = input.toLowerCase().trim().split(/\s+/).filter(Boolean)
    return (name: string, extra = '') => {
      if (!words.length) return true
      const value = modelText.get(name) ?? ''
      const labels = extra.toLowerCase()
      return words.every((term) => value.includes(term) || labels.includes(term))
    }
  }
  return { parameters, lists, models, modelBoms, search, searchModel }
}

export function parameterSummary(m?: Parameter) {
  if (!m) return ''
  const { power, engine, brand, cab, drive, series } = m.data
  const powerText = power ? (/(?:ps|hp|kw)/i.test(power) ? power : power + ' PS') : ''
  const engineText =
    brand && engine && !engine.includes(brand) ? brand + ' ' + engine : engine || brand
  return (
    [powerText, engineText, series || cab || drive].filter(Boolean).join(' · ') || '已建参数档案'
  )
}
