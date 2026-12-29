import type { Field, Row } from './state'

export const hiddenLibraryKeys = ['codes', 'source', 'lift', 'hitch'] as const
const hiddenLibrarySet = new Set<string>(hiddenLibraryKeys)

// The library groups all fields by system, then by component/subsystem.
const sections = [
  ['', '', ['powerRange', 'series']],
  [
    '动力系统',
    '发动机',
    ['brand', 'engine', 'volume', 'rpm', 'power', 'emission', 'aftertreatment', 'torque'],
  ],
  ['动力系统', '附件', ['intake', 'fuelTank']],
  [
    '传动系统',
    '',
    [
      'drive',
      'driveType',
      'gears',
      'speed',
      'pto',
      'frontAxle',
      'fourWdControl',
      'diffLockControl',
      'maxTire',
    ],
  ],
  ['液压系统', '系统', ['hydraulicType']],
  ['液压系统', '提升器', ['lifterControl', 'hitchCategory', 'lift610', 'liftPointKg']],
  ['液压系统', '多路阀', ['valveType', 'valves', 'flow', 'continuousFlow', 'systemPressure']],
  ['工作装置', '', ['traction', 'trailerHitch']],
  ['车身系统', '', ['cab', 'hood']],
  ['整机参数', '重量', ['mass', 'minMass', 'maxMass', 'maxLoadMass']],
  ['整机参数', '尺寸', ['base', 'front', 'rear', 'radius', 'length', 'width', 'height']],
  ['整机参数', '轮胎', ['tires']],
  ['', '', ['note']],
] as const

const labels: Record<string, string> = {
  lift610: '距悬挂点 610 mm 处提升力',
  liftPointKg: '悬挂点处提升力',
  lift: '悬挂点处提升力',
  hitch: '牵引 / 拖挂',
  cab: '驾驶室 / 安全架',
  length: '整机长',
  width: '整机宽',
  height: '整机高',
}

export function sourceKey(key: string) {
  return key === 'frontTire' || key === 'rearTire' ? 'tires' : key
}

export function libraryValues(data: Row): Row {
  const brand = data.brand?.trim() || ''
  const engine = data.engine?.trim() || ''
  const engineName =
    brand && engine && !engine.includes(brand) ? `${brand} / ${engine}` : engine || brand
  return {
    ...data,
    engineName,
  }
}

type Heading = Pick<Field, 'key' | 'label' | 'unit'>
type Metric = { key: string; headings: Heading[] }
type Section = { name: string; rows: Metric[] }
type System = { key: string; name: string; sections: Section[] }

function metric(key: string, label: string, unit = ''): Metric {
  return { key, headings: [{ key, label, unit }] }
}

export function libraryRows(fields: Field[]) {
  const selected = new Map(
    fields
      .filter((f) => !hiddenLibrarySet.has(f.key))
      .map((f) => [f.key, [metric(f.key, labels[f.key] ?? f.label, f.unit)]]),
  )
  if (selected.has('brand') && selected.has('engine')) {
    selected.set('brand', [
      {
        key: 'engineName',
        headings: [
          { key: 'brand', label: '发动机品牌', unit: '' },
          { key: 'engine', label: '型号', unit: '' },
        ],
      },
    ])
    selected.delete('engine')
  }

  const systems: System[] = []
  for (const [system, section, keys] of sections) {
    const rows = keys.flatMap((key) => selected.get(key) ?? [])
    if (!rows.length) continue
    let group = systems[systems.length - 1]
    if (!system || group?.name !== system) {
      group = { key: system || keys[0], name: system, sections: [] }
      systems.push(group)
    }
    group.sections.push({ name: section, rows })
  }
  return systems
}
