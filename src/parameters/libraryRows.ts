import type { Field, Row } from './state'

// The library groups the existing import fields by system, then by component.
const sections = [
  ['', '', ['power', 'source']],
  ['动力系统', '发动机', ['brand', 'engine', 'volume', 'rpm']],
  ['传动系统', '', ['drive', 'gears', 'speed', 'tires']],
  ['液压模块', '提升力', ['lift610', 'lift']],
  ['液压模块', '多路阀', ['valves']],
  ['液压模块', '液压输出', ['flow']],
  ['', '', ['hitch']],
  ['车身系统', '', ['cab']],
  ['整机参数', '重量', ['mass', 'minMass', 'maxMass']],
  ['整机参数', '尺寸', ['base', 'front', 'rear', 'radius', 'length', 'width', 'height']],
  ['', '', ['note']],
] as const

const labels: Record<string, string> = {
  lift610: '距悬挂点 610 mm 处提升力',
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

// Tire sizes may themselves contain slashes. Split only explicitly identified axles.
export function tireValues(tires = ''): Row {
  const pair = tires.trim().match(/^前([^前后]+)后([^前后]+)$/u)
  if (!pair) return { tires }
  const stripLabel = (text: string) => text.replace(/^(?:轮胎|轮|胎)?(?:规格)?[\s:：]*/, '').trim()
  const frontTire = stripLabel(pair[1])
    .replace(/[/／,，、;；]$/, '')
    .trim()
  const rearTire = stripLabel(pair[2])
  return frontTire && rearTire ? { frontTire, rearTire, tires: '' } : { tires }
}

export function libraryValues(data: Row): Row {
  return {
    ...data,
    ...tireValues(data.tires),
    engineName: [data.brand, data.engine].filter(Boolean).join(' / '),
  }
}

type Heading = Pick<Field, 'key' | 'label' | 'unit'>
type Metric = { key: string; headings: Heading[] }
type Section = { name: string; rows: Metric[] }
type System = { key: string; name: string; sections: Section[] }

function metric(key: string, label: string, unit = ''): Metric {
  return { key, headings: [{ key, label, unit }] }
}

export function libraryRows(fields: Field[], hasUnsplitTires: boolean) {
  const selected = new Map(
    fields.map((f) => [f.key, [metric(f.key, labels[f.key] ?? f.label, f.unit)]]),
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
  if (selected.has('tires')) {
    const tires = [metric('frontTire', '前轮胎规格'), metric('rearTire', '后轮胎规格')]
    if (hasUnsplitTires) tires.push(metric('tires', '配套轮胎（原文）'))
    selected.set('tires', tires)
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
