import { ref, computed, watch } from 'vue'
import { invoke, boms } from './bridge'
import { linkMatches, vehicleIndex, type LinkFilter } from '../vehicleQuery.ts'
import { sourceKey, tireValues } from './libraryRows'
import fields from './fields.json'
export { fields }
export type Field = (typeof fields)[number]
export type Row = Record<string, string>
export interface Machine {
  id: number
  rev: number
  codes: string[]
  data: Row
}
export function numericValue(raw?: string): number | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  const plain = Number(trimmed)
  if (Number.isFinite(plain)) return plain
  const stripped = trimmed.replace(/[（(][^）)]*[）)]/g, ' ')
  const m = stripped.match(/\d+(?:\.\d+)?/) ?? trimmed.match(/\d+(?:\.\d+)?/)
  if (!m) return null
  const n = Number(m[0])
  return Number.isFinite(n) ? n : null
}
export type Rule = { key: string; op: string; a: string; b: string; hard: boolean; weight: number }
export type Hit = {
  id: number
  score: number
  eligible: boolean
  details: { points: number; reason: string; pass: boolean }[]
}
export type Plan = { version: [number, number] | null; action: string; details: string[] }
export type Report = {
  added: number
  updated: number
  skipped: number
  errors: string[]
  plans: Plan[]
}
export const platforms = ref<string[]>([])
export const field = (key: string) => fields.find((f) => f.key === key)!
export const groups = [...new Set(fields.map((f) => f.group))]
export const allKeys = fields.map((f) => f.key)
export const title = (f: Field) => f.label + (f.unit ? ' (' + f.unit + ')' : '')
export const unit = (f: Field) => (f.unit ? ' ' + f.unit : '')
export const slug = (m: Machine) => [m.id, m.rev]
export const db = ref<Machine[]>([]),
  demo = ref(false),
  path = ref(''),
  page = ref(0),
  ready = ref(false)
export const byId = computed(() => new Map(db.value.map((m) => [m.id, m])))
export const modal = ref(''),
  notice = ref(''),
  problem = ref(''),
  busy = ref(false)
export const chosen = ref<number[]>([]),
  active = ref<Machine>(),
  editing = ref<Machine>(),
  draft = ref<Row>({})
export const selected = computed(() => chosen.value.map((i) => byId.value.get(i)!).filter(Boolean))
export const filters = ref<Rule[]>([]),
  q = ref(''),
  showFilters = ref(false),
  matches = ref<Hit[]>([])
export const queryIds = ref<Set<string>>()
export const listFilter = ref<LinkFilter>('all')
export const platformFilter = ref<string | null>(null)
const vehicles = computed(() => vehicleIndex(boms.value, db.value))
export const rules = ref<Rule[]>([]),
  ranked = ref<Hit[]>([]),
  scored = ref(false),
  filterError = ref(''),
  scoreError = ref('')
export const fixedKeys = ['platform', 'name']
const savedKeys = JSON.parse(localStorage.getItem('columns-v2') || 'null')
export const visible = ref(
  Array.isArray(savedKeys)
    ? allKeys.filter((key) => fixedKeys.includes(key) || savedKeys.includes(key))
    : [...allKeys],
)
export const compareKeys = ref([...allKeys]),
  diffOnly = ref(false),
  useDelta = ref(false)
export const sortKey = ref(''),
  ascending = ref(true),
  current = ref(1)
export type ExportScope = 'all' | 'selected' | 'filtered' | 'compare'
export const scope = ref<ExportScope>('all')
export const exportKeys = ref<string[]>([])
export const compareExport = computed(() => scope.value === 'compare')
export const pendingDelete = ref<Machine[]>([])
export const searchBusy = ref(false)
let timer: number,
  serial = 0
export function toast(message: string) {
  notice.value = message
  window.clearTimeout(timer)
  timer = window.setTimeout(() => (notice.value = ''), 4500)
}
export function open(id: string) {
  problem.value = ''
  modal.value = id
}
export function inspect(m: Machine) {
  active.value = m
  open('detail')
}
export function edit(m?: Machine, copy = false) {
  editing.value = copy ? undefined : m
  draft.value = m ? { ...m.data } : {}
  if (copy) {
    draft.value.name = ''
    draft.value.codes = ''
  }
  open('edit')
}
export function askDelete(rows: Machine[]) {
  pendingDelete.value = rows
  open('delete')
}
export function toggle(id: number) {
  chosen.value = chosen.value.includes(id)
    ? chosen.value.filter((x) => x !== id)
    : [...chosen.value, id]
}
export function newRule(key = 'power', rank = false): Rule {
  return {
    key,
    op: field(key).kind === 'text' ? 'contains' : 'between',
    a: '',
    b: '',
    hard: !rank,
    weight: 5,
  }
}
export function resetFilters() {
  listFilter.value = 'all'
  platformFilter.value = null
  queryIds.value = undefined
  filters.value = []
  q.value = ''
  showFilters.value = false
}
export async function refresh(switchTo = demo.value) {
  const [file, rows, names] = await invoke<[string, Machine[], string[]]>('library', { demo: switchTo })
  platforms.value = names
  if (platformFilter.value && !names.includes(platformFilter.value)) platformFilter.value = null
  if (switchTo !== demo.value) {
    chosen.value = []
    resetFilters()
    rules.value = []
    page.value = 0
    demo.value = switchTo
  }
  path.value = file
  db.value = rows
  ready.value = true
  chosen.value = chosen.value.filter((i) => byId.value.has(i))
  scored.value = false
  ranked.value = []
  scoreError.value = ''
}
watch(
  visible,
  (keys) => {
    if (sortKey.value && !keys.includes(sourceKey(sortKey.value))) {
      sortKey.value = ''
      current.value = 1
    }
    localStorage.setItem('columns-v2', JSON.stringify(keys))
  },
  { deep: true },
)
export const applied = computed(() =>
  filters.value.filter((r) => r.op === 'known' || r.op === 'missing' || r.a.trim() || r.b.trim()),
)
watch([q, queryIds, listFilter, platformFilter], () => (current.value = 1))
watch([db, () => JSON.stringify(applied.value), demo], () => {
  const id = ++serial
  current.value = 1
  filterError.value = ''
  if (!applied.value.length) {
    matches.value = db.value.map((m) => ({ id: m.id, eligible: true, score: 0, details: [] }))
    searchBusy.value = false
    return
  }
  searchBusy.value = true
  window.setTimeout(async () => {
    if (id !== serial) return
    try {
      const result = await invoke<Hit[]>('search', {
        demo: demo.value,
        query: '',
        rules: applied.value,
        rank: false,
      })
      if (id === serial) matches.value = result
    } catch (e) {
      if (id === serial) {
        filterError.value = String(e)
        matches.value = []
      }
    } finally {
      if (id === serial) searchBusy.value = false
    }
  }, 140)
})
watch(
  rules,
  () => {
    scored.value = false
    ranked.value = []
    scoreError.value = ''
  },
  { deep: true },
)
export async function score() {
  const signature = JSON.stringify(rules.value),
    source = db.value
  try {
    const result = await invoke<Hit[]>('search', {
      demo: demo.value,
      query: '',
      rules: rules.value,
      rank: true,
    })
    if (signature === JSON.stringify(rules.value) && source === db.value) {
      ranked.value = result
      scored.value = true
      scoreError.value = ''
    }
  } catch (e) {
    scoreError.value = String(e)
  }
}
export const results = computed(() => {
  const index = vehicles.value
  const match = index.searchModel(q.value)
  const rows = matches.value
    .map((m) => byId.value.get(m.id)!)
    .filter((m) => {
      if (!m) return false
      const { name, platform } = m.data
      const linkedBoms = index.modelBoms.get(name) ?? []
      return (
        (!queryIds.value || (m.codes ?? []).some((c) => queryIds.value!.has(c))) &&
        linkMatches(listFilter.value, linkedBoms.length > 0) &&
        (platformFilter.value === null || platformFilter.value === (platform || '')) &&
        match(name)
      )
    })
  const key = sortKey.value
  if (key) {
    const collator = new Intl.Collator('zh-CN', { numeric: true })
    const source = sourceKey(key)
    const text = field(source).kind === 'text'
    const values = new Map(
      rows.map(({ id, data }) => [id, source === 'tires' ? tireValues(data.tires)[key] : data[key]]),
    )
    rows.sort((a, b) => {
      const x = values.get(a.id),
        y = values.get(b.id)
      if (!x || !y) return Number(!x) - Number(!y)
      if (!text) {
        const nx = numericValue(x),
          ny = numericValue(y)
        if (nx !== null && ny !== null && nx !== ny) return (nx - ny) * (ascending.value ? 1 : -1)
      }
      return collator.compare(x, y) * (ascending.value ? 1 : -1)
    })
  }
  return rows
})
export function saveBatch(
  rows: Row[],
  policy: string,
  preview: boolean,
  edit: Machine | undefined = undefined,
  expected?: Plan['version'][],
  confirmed?: string,
) {
  return invoke<Report>('save', {
    demo: demo.value,
    rows,
    policy,
    preview,
    edit: edit ? slug(edit) : null,
    confirmed,
    expected: expected ?? null,
  })
}
export async function guard(fn: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  problem.value = ''
  try {
    await fn()
  } catch (e) {
    problem.value = String(e)
  } finally {
    busy.value = false
  }
}
export function finish(message: string) {
  open('')
  toast(message)
}
export const exportRows = computed(() =>
  scope.value === 'all' ? db.value : scope.value === 'filtered' ? results.value : selected.value,
)
export function startExport(source: ExportScope, keys = allKeys) {
  scope.value = source
  exportKeys.value = [...keys]
  open('export')
}
export async function exportFile(rows: Machine[], keys: string[], mode: ExportScope | 'template') {
  const file = await invoke<string | null>('export_sheet', {
    demo: demo.value,
    selection: rows.map(slug),
    keys: ['name', ...keys.filter((k) => k !== 'name')],
    mode,
  })
  if (file) {
    if (mode === 'template') toast('模板已保存至 ' + file)
    else finish('已导出 ' + rows.length + ' 个机型至 ' + file)
  }
}
export function matchingKeys(keys: string[]) {
  return fields.filter((f) => keys.includes(f.key))
}
