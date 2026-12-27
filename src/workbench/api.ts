import {
  PanelsTopLeft,
  Tractor,
  Boxes,
  GitCompareArrows,
  Workflow,
  ClipboardPaste,
  Tags,
  TableProperties,
  Plug,
  Route,
  ScanSearch,
  ChartColumn,
  NotebookTabs,
} from 'lucide-vue-next'
import { currentVersion } from '../../server/domain.ts'

export const nav = [
  ['方案工作台', PanelsTopLeft],
  ['整机资源库', Tractor],
  ['总成资源库', Boxes],
  ['整机对比', GitCompareArrows],
  ['关联与知识', Workflow],
  ['清单导入', ClipboardPaste],
  ['平台标签', Tags],
  ['整机参数库', TableProperties],
  ['接口档案', Plug],
  ['更改影响分析', Route],
  ['关联发现', ScanSearch],
  ['通用化分析', ChartColumn],
  ['设计经验', NotebookTabs],
] as const

export const scopeChoices = ['同平台', '跨平台', '未判定'] as const

export const panelModes = [
  ['standard', '标准'],
  ['compact', '缩小'],
  ['hidden', '隐藏'],
] as const

export type PanelMode = (typeof panelModes)[number][0]

const panelKey = 't-architecture.machinePanel'

export function readPanelMode(): PanelMode {
  try {
    const saved = localStorage.getItem(panelKey)
    return panelModes.find(([mode]) => mode === saved)?.[0] ?? 'standard'
  } catch {
    return 'standard'
  }
}

export function persistPanelMode(mode: PanelMode): boolean {
  try {
    localStorage.setItem(panelKey, mode)
    return true
  } catch {
    return false
  }
}

export const versionText = (value: string) => currentVersion(value) || '—'

export const statusClass = (s: string) =>
  s === '已知不匹配' ? 'bad' : s === '已验证匹配' ? 'green' : s === '历史有搭配' ? 'blue' : 'amber'

export async function request(path: string, init?: RequestInit) {
  const r = await fetch(path, init),
    body = await r.json()
  if (!r.ok) throw Error(body)
  return body
}
