<script setup lang="ts">
import { computed, ref, shallowRef, watch, onMounted } from 'vue'
import {
  PanelsTopLeft,
  Tractor,
  Boxes,
  GitCompareArrows,
  Workflow,
  ClipboardPaste,
  ChevronRight,
  ChevronDown,
  Search,
  ArrowRightLeft,
  Plus,
  Copy,
  Save,
  Undo2,
  X,
  Database,
  BookOpen,
  FolderOpen,
  Info,
  Layers,
  ScanLine,
  Network,
  Trash2,
  Menu,
} from 'lucide-vue-next'
import Machine from './Machine.vue'
import DrawingChecks from './DrawingChecks.vue'
import ResourceEditor from './ResourceEditor.vue'
import PlatformPicker from './PlatformPicker.vue'
import { Tags, Tag, Pencil } from 'lucide-vue-next'
import { platformIndex, tagKey, prefixOf } from '../server/platforms.ts'
import type { Platform } from '../server/platforms.ts'
import {
  code,
  parse,
  applicable,
  versions,
  currentVersion,
  demoCases,
  diff,
  indexBoms,
  links,
  impacts,
  states,
  grouped,
  unique,
  pair,
  bundles,
  followPaths,
} from '../server/domain.ts'
import type { State, Bom, Plan, Rule } from '../server/domain.ts'
const state = shallowRef<State>()
const d = computed(() => state.value!)
const dict = computed(() => new Map(d.value.dict.map((x) => [x.code, x])))
const idx = computed(() => indexBoms(d.value.boms))
const checks = computed(() => new Map((d.value.partChecks ?? []).map((r) => [r.id, r.checks])))
const cat = (c: string) => dict.value.get(c)
const name = (c: string) => cat(c)?.name || '未识别'
const label = (id: string) => name(code(id))
const mod = (id: string) => cat(code(id))?.module || '未识别'
const nav = [
  ['方案工作台', PanelsTopLeft],
  ['整机资源库', Tractor],
  ['总成资源库', Boxes],
  ['整机对比', GitCompareArrows],
  ['关联与知识', Workflow],
  ['清单导入', ClipboardPaste],
  ['平台标签', Tags],
] as const
const page = ref(0),
  dialog = ref(''),
  toast = ref(''),
  failure = ref(''),
  busy = ref(false),
  mobile = ref(false),
  error = ref('')
const q = ref(''),
  key = ref(''),
  group = ref(''),
  tab = ref('结构示意'),
  only = ref(false),
  size = ref(60)
const base = ref<Bom>(),
  items = ref<string[]>([]),
  focus = ref(''),
  planName = ref(''),
  dirty = ref(false),
  undo = ref<{ items: string[]; focus: string }[]>([])
const a = ref(''),
  b = ref(''),
  target = ref(''),
  part = ref(''),
  mode = ref(''),
  other = ref(''),
  memo = ref(''),
  verdict = ref(states[0])
const history = ref<{ stamp: string; bom: Bom }[]>([]),
  detail = ref<Bom>()
const rule = ref<Rule>({ a: '311', b: '312', kind: '安装', check: '' })
const form = ref({ id: '', version: '', raw: '' })
const versionText = (value: string) => currentVersion(value) || '—'
const editing = ref<Bom | string>()
function openResource(resource: Bom | string) {
  editing.value = resource
  pop(typeof resource === 'string' ? '修改总成' : '修改整机')
}
async function saveResource(payload: { original: string; id: string; platformId: string }) {
  const vehicle = typeof editing.value !== 'string'
  const { original, id, platformId } = payload
  if (!(await change(vehicle ? 'editVehicle' : 'editPart', payload))) return
  if (vehicle) {
    if (a.value === original) a.value = id
    if (b.value === original) b.value = id
    if (form.value.id === original) {
      form.value.id = id
      importTag.value = platformId
    }
  }
  selectedRows.value = []
  if (id !== original) {
    q.value = id
    libTag.value = '*'
    group.value = ''
    only.value = false
  }
  review.value = false
  say('已更新资源库 · ' + id)
}
let timeout = 0
function say(s: string) {
  toast.value = s
  clearTimeout(timeout)
  timeout = window.setTimeout(() => (toast.value = ''), 3800)
}
function pop(s = '') {
  dialog.value = s
  if (s === '选择参考整机') refTag.value = '*'
  key.value = ''
  error.value = ''
}
function go(i: number) {
  libTag.value = '*'
  page.value = i
  q.value = ''
  group.value = ''
  only.value = false
  size.value = 60
  mobile.value = false
  pop()
  window.scrollTo(0, 0)
}
const planScope = ref('')

function select(id: string) {
  focus.value = id
  tab.value = '结构示意'
}
function pin(c: string) {
  select(code(focus.value) === c ? focus.value : items.value.find((v) => code(v) === c) || focus.value)
}
const example = (id: string) => (d.value.demo ? demoCases.find((c) => c.id === id) : undefined)
const examples = computed(() => (d.value.demo ? demoCases.filter((c) => find(c.id)) : []))
function openExample(id: string) {
  const bom = find(id)
  if (bom) load(bom)
}
function load(bom: Bom, p?: Plan, force = false) {
  if (dirty.value && !force && !confirm('当前方案有未保存的修改，确定离开吗？')) return
  base.value = bom
  targetTag.value = p?.platformId ?? vehicleTag(bom.id)
  planPinned.value = p?.platformId !== undefined
  items.value = [...(p?.items || bom.items)]
  planName.value = p?.name || bom.id + ' · 方案 01'
  dirty.value = false
  undo.value = []
  focus.value =
    p?.focus ||
    items.value.find((x) => code(x) === (example(bom.id)?.focus || '311')) ||
    items.value[0] ||
    ''
  tab.value = '结构示意'
  go(0)
}
async function request(path: string, init?: RequestInit) {
  const r = await fetch(path, init),
    body = await r.json()
  if (!r.ok) throw Error(body)
  return body
}
async function change(action: string, payload: unknown, keep = false) {
  if (busy.value) return false
  busy.value = true
  error.value = ''
  try {
    state.value = await request('/api/change', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, payload, rev: d.value.rev }),
    })
    if (!keep) pop()
    return true
  } catch (e) {
    error.value = String(e)
    return false
  } finally {
    busy.value = false
  }
}
onMounted(async () => {
  try {
    state.value = await request('/api/state')
    a.value = d.value.boms[0]?.id || ''
    b.value = d.value.boms[1]?.id || ''
    if (a.value) load(d.value.boms[0])
    else go(5)
  } catch (e) {
    failure.value = String(e)
  }
})
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') pop()
})
window.onbeforeunload = (e) => {
  if (dirty.value) {
    e.preventDefault()
    e.returnValue = true
  }
}
const find = (id: string) => d.value.boms.find((x) => x.id === id)
const edges = computed(() =>
  links(focus.value, items.value, d.value.rules, idx.value, d.value.decisions),
)
const effects = computed(() =>
  impacts(base.value?.items || [], items.value, d.value.rules, idx.value, d.value.decisions),
)
const changes = computed(() => effects.value.changes)
const changed = computed(() => changes.value.map((x) => x.c))
const edgeList = computed(() => (tab.value === '变更影响' ? effects.value.out : edges.value))
type Edge = ReturnType<typeof links>[number]
const picked = ref<Edge>()

const status = (s: string) =>
  s === '已知不匹配' ? 'bad' : s === '已验证匹配' ? 'green' : s === '历史有搭配' ? 'blue' : 'amber'
function evidence(e: Edge) {
  picked.value = e
  other.value = e.id
  memo.value = e.record?.note || ''
  verdict.value = e.record?.state || states[0]
  pop('搭配依据')
}
const match = (s: string, query = q.value) => s.toUpperCase().includes(query.trim().toUpperCase())
const matching = (id: string, s = q.value) =>
  match(id + ' ' + mod(id) + ' ' + label(id) + ' ' + code(id), s)
const display = computed(() =>
  items.value
    .map((id, i) => ({ id, i }))
    .filter(
      ({ id }) =>
        matching(id) &&
        (!group.value || mod(id) === group.value) &&
        (!planScope.value || relation(id) === planScope.value) &&
        (!only.value || changed.value.includes(code(id))),
    ),
)
const source = computed(() => items.value.map(code))
const modules = computed(() => unique(items.value.map(mod)))
const candidates = computed(() => {
  const choices =
    mode.value === 'add' ? [...idx.value.byId.keys()] : idx.value.byCode.get(code(target.value)) || []
  return ordered(
    choices.filter(
      (id) =>
        (matching(id, key.value) || match(tagName(origin(id)), key.value)) &&
        id !== target.value &&
        (!sourceScope.value || relation(id) === sourceScope.value),
    ),
  )
})
const rowIndex = ref(-1)
const swapRules = computed(() => applicable(code(target.value), items.value, d.value.rules))
function replace(id: string, i = items.value.indexOf(id)) {
  sourceScope.value = ''
  limit.value = 100
  rowIndex.value = i
  target.value = id
  mode.value = i >= 0 ? 'swap' : 'add'
  pop(i >= 0 ? '替换总成' : '添加总成')
}
function apply(id: string, stay = false) {
  if (!id && items.value.length === 1) return say('方案至少保留一项')
  const i = rowIndex.value,
    arr = items.value.slice()
  if (
    id &&
    arr.some((v, j) => i !== j && code(v) === code(id)) &&
    !confirm('本方案包含同分类总成，仍保留多行吗？')
  )
    return
  undo.value.push({ items: items.value.slice(), focus: focus.value })
  if (i >= 0) arr.splice(i, 1, ...(id ? [id] : []))
  else arr.push(id)
  items.value = arr
  if (!stay || !arr.includes(focus.value)) focus.value = id || arr[0]
  dirty.value = true
  only.value = false
  group.value = ''
  q.value = ''
  pop()
  tab.value = '结构示意'
  say(id ? '已更新方案，联动关系已重算' : '已从方案移除')
}
function rollback() {
  const last = undo.value.pop()
  if (last) {
    items.value = last.items
    focus.value = last.focus
    dirty.value = true
  }
}
function swapLinked(id: string) {
  const e = picked.value!
  rowIndex.value = items.value.indexOf(e.id)
  apply(id, true)
}
async function save() {
  const name = planName.value.trim()
  if (d.value.plans.some((p) => p.name === name) && !confirm('确认覆盖同名方案？')) return
  if (
    await change('plan', {
      name,
      base: base.value,
      items: items.value,
      focus: focus.value,
      platformId: targetTag.value,
    })
  ) {
    dirty.value = false
    planName.value = name
    planPinned.value = true
    say('已保存到本机方案库')
  }
}
async function erasePlan(p: Plan) {
  if (confirm('删除方案 ' + p.name + '？')) await change('deletePlan', { name: p.name })
}
const exported = computed(() => items.value.join('\r\n'))
const warningCount = computed(
  () =>
    d.value.decisions.filter(
      (t) => t.state === '已知不匹配' && items.value.includes(t.left) && items.value.includes(t.right),
    ).length,
)
async function copy() {
  try {
    await navigator.clipboard.writeText(exported.value)
    say('已复制 ' + items.value.length + ' 行纯图号')
    pop()
  } catch {
    const t = document.querySelector<HTMLTextAreaElement>('#export')
    t?.select()
    error.value = '浏览器未允许复制，请按 Ctrl+C 复制已选文本。'
  }
}
const tableBoms = computed(() =>
  d.value.boms.filter(
    (r) =>
      (libTag.value === '*' || libTag.value === vehicleTag(r.id)) &&
      (match(
        r.id + ' ' + (example(r.id)?.title || '') + ' ' + r.version + ' ' + tagName(vehicleTag(r.id)),
      ) ||
        r.items.some((x) => match(x))),
  ),
)
const parts = computed(() =>
  [...idx.value.byId.keys()].filter(
    (x) =>
      (libTag.value === '*' || libTag.value === origin(x)) &&
      (!only.value || checks.value.has(x)) &&
      (matching(x) || match(tagName(origin(x))) || checks.value.get(x)?.some((s) => match(s))) &&
      (!group.value || mod(x) === group.value),
  ),
)
const draftChecks = ref('')
function editChecks(id: string) {
  part.value = id
  draftChecks.value = checks.value.get(id)?.join('\n') || ''
  pop('图号设计检查事项')
}
async function saveChecks(clear = false) {
  const id = part.value
  if (clear && !confirm('确认清除 ' + id + ' 的全部设计检查事项？')) return
  const lines = clear
    ? []
    : draftChecks.value
        .split(/\r\n?|\n/)
        .map((s) => s.trim())
        .filter(Boolean)
  if (!clear && !lines.length) return
  if (await change('partChecks', { id, checks: lines }))
    say(id + (clear ? ' 的检查事项已清除' : ' 已保存 ' + lines.length + ' 条检查事项'))
}
function view(id: string) {
  part.value = id
  pop('总成应用记录')
}
async function inspect(v: Bom) {
  detail.value = v
  history.value = []
  pop('整机明细')
  try {
    history.value = await request('/api/history/' + v.id)
  } catch (e) {
    error.value = String(e)
  }
}
async function retire(v: Bom) {
  if (!confirm('从在产配置和统计中移除 ' + v.id + '？保留变更存档。')) return
  if (await change('retire', { id: v.id })) {
    a.value = d.value.boms[0]?.id || ''
    b.value = d.value.boms[1]?.id || ''
    say('已移出在产库')
  }
}
const comp = computed(() => {
  const l = grouped(find(a.value)?.items || []),
    r = grouped(find(b.value)?.items || [])
  return unique([...l.keys(), ...r.keys()])
    .sort()
    .map((c) => {
      const x = l.get(c) || [],
        y = r.get(c) || []
      return { c, x, y, equal: x.toSorted().join('|') === y.toSorted().join('|') }
    })
    .filter((t) => (!only.value || !t.equal) && match([t.c, name(t.c), ...t.x, ...t.y].join(' ')))
})
const rows = computed(() => parse(form.value.raw, dict.value))
const previous = computed(() => find(form.value.id))
const delta = computed(() =>
  diff(
    previous.value?.items || [],
    rows.value.map((x) => x.id),
  ),
)
const review = ref(false)
watch(form, () => (review.value = false), { deep: true })
async function submit() {
  if (!review.value) {
    review.value = true
    return
  }
  const f = form.value
  if (previous.value && !confirm('替换整机 ' + f.id + ' 当前的全部清单？请确认没有漏选行。')) return
  if (
    await change('import', {
      id: f.id,
      platformId: importTag.value,
      version: f.version,
      items: rows.value.map((x) => x.id),
    })
  ) {
    const id = f.id
    form.value = { id: '', version: '', raw: '' }
    a.value = id
    if (!b.value) b.value = d.value.boms.find((x) => x.id !== id)?.id || ''
    go(1)
    q.value = id
    say('已更新整机资源库')
  }
}
function editRule(r?: Rule) {
  rule.value = r ? { ...r } : { a: '311', b: '', kind: '安装', check: '' }
  pop('编辑关联规则')
}
async function addRule() {
  const r = rule.value
  if (
    d.value.rules.find((t) => pair(r.a, r.b) === pair(t.a, t.b)) &&
    !confirm('该分类对已有规则，将更新检查内容，确认继续？')
  )
    return
  if (await change('rule', r)) say('已更新双向关联规则')
}
async function decide() {
  const e = picked.value!
  if (
    await change('decision', {
      left: e.source,
      right: e.id,
      state: verdict.value,
      note: memo.value,
    })
  )
    say('已记录这对图号的工程结论')
}
const supporting = computed(() =>
  picked.value
    ? orderRefs(
        (idx.value.byId.get(picked.value.source) || []).filter((b) => b.items.includes(other.value)),
      )
    : [],
)
const archived = computed(
  () =>
    base.value &&
    (!find(base.value.id) || JSON.stringify(base.value) !== JSON.stringify(find(base.value.id))),
)
const filteredRules = computed(() =>
  d.value.rules.filter((r) => match([r.a, r.b, r.kind, name(r.a), name(r.b), r.check].join(' '))),
)

const options = computed(() =>
  bundles(focus.value, items.value, d.value.rules, idx.value)
    .map((t) => ({ ...t, refs: orderRefs(t.refs), local: sameCount(t.refs) }))
    .sort(
      (x, y) =>
        Number(y.exact) - Number(x.exact) ||
        Number(y.local > 0) - Number(x.local > 0) ||
        x.gap.length - y.gap.length ||
        y.local - x.local,
    ),
)
const matched = computed(() => options.value.find((x) => x.exact))
const pos = ref(0)
const set = computed(() => options.value[pos.value])
const checked = ref<string[]>([])
const paths = computed(() => followPaths(changed.value, source.value, d.value.rules))
function chooseSet(ev: Event) {
  pos.value = Number((ev.target as HTMLSelectElement).value)
  checked.value = []
}
function showSet() {
  checked.value = []
  pos.value = 0
  pop('整组搭配追溯')
}
function applySet() {
  const replacements = new Map(
    set.value.eligible.filter((e) => checked.value.includes(e.c)).map((e) => [e.from[0], e.to[0]]),
  )
  if (!replacements.size) return
  undo.value.push({ items: items.value.slice(), focus: focus.value })
  items.value = items.value.map((i) => replacements.get(i) || i)
  dirty.value = true
  pop()
  tab.value = '变更影响'
  say('已替换 ' + replacements.size + ' 个关联件，可一次撤销')
}

// Platform labels are metadata. Neither the BOM identity nor NX output includes a label.
const platforms = computed(() => platformIndex(d.value, idx.value))
const targetTag = ref(''),
  importTag = ref(''),
  sourceScope = ref(''),
  libTag = ref('*'),
  refTag = ref('*')
const editTag = ref({ id: '', name: '', prefixes: '' })
const assignment = ref(''),
  assignType = ref<'vehicle' | 'part'>('vehicle'),
  assignKeys = ref<string[]>([])
const selectedRows = ref<string[]>([])
const tagName = (id: string) => platforms.value.title(id)
const vehicleTag = (id: string) => platforms.value.vehicle(id)
const origin = (id: string) => platforms.value.origin(id)
const relation = (id: string) => platforms.value.relation(id, targetTag.value)
const sameCount = (refs: Bom[]) => platforms.value.sameCount(refs, targetTag.value)
const uses = (id: string) => platforms.value.uses(id, targetTag.value)
const orderRefs = (refs: Bom[]) => platforms.value.orderRefs(refs, targetTag.value)
const ordered = (ids: string[]) => platforms.value.sortParts(ids, targetTag.value)
const platformStats = computed(() =>
  d.value.platforms.map((t) => {
    const vehicles = d.value.boms.filter((b) => vehicleTag(b.id) === t.id)
    const parts = [...idx.value.byId.keys()].filter((x) => origin(x) === t.id)
    const borrowed = unique(
      vehicles.flatMap((b) => b.items.filter((x) => origin(x) && origin(x) !== t.id)),
    )
    return { ...t, vehicles: vehicles.length, parts: parts.length, borrowed: borrowed.length }
  }),
)
const totals = computed(() => ({
  same: items.value.filter((x) => relation(x) === '同平台').length,
  cross: items.value.filter((x) => relation(x) === '跨平台').length,
  unknown: items.value.filter((x) => relation(x) === '未判定').length,
}))
const visibleKeys = computed(() =>
  page.value === 1
    ? tableBoms.value.slice(0, size.value).map((b) => b.id)
    : parts.value.slice(0, size.value),
)
const allChecked = computed(
  () => !!visibleKeys.value.length && visibleKeys.value.every((x) => selectedRows.value.includes(x)),
)
function selectShown() {
  selectedRows.value = allChecked.value ? [] : visibleKeys.value.slice()
}
function openEditor(t?: Platform) {
  editTag.value = { id: t?.id || '', name: t?.name || '', prefixes: t?.prefixes.join(' ') || '' }
  pop(t ? '编辑平台' : '新建平台')
}
async function saveTag() {
  const t = editTag.value
  const prefixes = t.prefixes
    .toUpperCase()
    .split(/[,，、;；\s]+/)
    .filter(Boolean)
  if (await change('platform', { ...t, prefixes })) say('平台标签已保存')
}
async function inlineCreate(name: string) {
  if (!(await change('platform', { name, prefixes: [] }, true))) return ''
  say('已创建平台，可直接复用')
  return d.value.platforms.find((t) => tagKey(t.name) === tagKey(name))!.id
}
function beginBind(type: 'vehicle' | 'part', keys: string[]) {
  assignType.value = type
  assignKeys.value = [...keys]
  assignment.value =
    keys.length === 1
      ? type === 'vehicle'
        ? vehicleTag(keys[0])
        : (platforms.value.overrides.get(keys[0]) ?? 'auto')
      : ''
  pop(type === 'vehicle' ? '标注整机平台' : '标注总成来源')
}
async function bindTags() {
  const type = assignType.value,
    keys = assignKeys.value
  const id = assignment.value
  if (
    !confirm(
      '将 ' +
        (keys.length === 1 ? keys[0] : keys.length + ' 个对象') +
        ' 的平台标签设为「' +
        (id === 'auto' ? '按前缀识别' : tagName(id)) +
        '」？',
    )
  )
    return
  const inherit =
    type === 'vehicle' &&
    base.value &&
    keys.includes(base.value.id) &&
    vehicleTag(base.value.id) === targetTag.value &&
    !planPinned.value
  if (await change('bind', { type, keys, platformId: id })) {
    if (inherit) targetTag.value = id
    if (type === 'vehicle' && keys.includes(form.value.id)) importTag.value = id
    selectedRows.value = []
    say('已更新 ' + keys.length + ' 项平台标签')
  }
}
const planPinned = ref(false)
watch([page, base, targetTag], () => (planScope.value = ''))
function editTarget() {
  assignment.value = targetTag.value
  pop('方案目标平台')
}
function useTarget() {
  if (assignment.value !== targetTag.value) {
    targetTag.value = assignment.value
    dirty.value = true
    planPinned.value = true
  }
  pop()
}
function openLibrary(i: number, id: string) {
  go(i)
  libTag.value = id
}
const refsForPart = computed(() => {
  const refs = idx.value.byId.get(part.value) || []
  return unique(refs.map((b) => vehicleTag(b.id)))
    .map((id) => ({ id, refs: refs.filter((b) => vehicleTag(b.id) === id) }))
    .sort((a, b) => b.refs.length - a.refs.length)
})
const referenceList = computed(() =>
  orderRefs(
    d.value.boms.filter(
      (r) =>
        (refTag.value === '*' || refTag.value === vehicleTag(r.id)) &&
        match(r.id + ' ' + (example(r.id)?.title || '') + ' ' + tagName(vehicleTag(r.id)), key.value),
    ),
  ),
)
watch([libTag, q, group, page, only], () => {
  size.value = 60
  selectedRows.value = []
})
watch(
  () => form.value.id,
  (id, old) => {
    if (!id || find(id) || find(old)) importTag.value = vehicleTag(id)
  },
)
watch(importTag, () => (review.value = false))
const scopeChoices = ['同平台', '跨平台', '未判定']
const limit = ref(100)
watch([sourceScope, key], () => (limit.value = 100))

const panelModes = [
  ['standard', '标准'],
  ['compact', '缩小'],
  ['hidden', '隐藏'],
] as const
type PanelMode = (typeof panelModes)[number][0]
const panelKey = 't-architecture.machinePanel'
function readPanelMode(): PanelMode {
  try {
    const saved = localStorage.getItem(panelKey)
    return panelModes.find(([mode]) => mode === saved)?.[0] ?? 'standard'
  } catch {
    return 'standard'
  }
}
const panelMode = ref(readPanelMode())
function setPanelMode(mode: PanelMode) {
  panelMode.value = mode
  try {
    localStorage.setItem(panelKey, mode)
  } catch {
    say('浏览器无法保存三维总成显示设置，本次切换仍然有效。')
  }
}
</script>
<template>
  <div v-if="!state" class="empty">{{ failure || '正在读取本机资源库…' }}</div>
  <div v-else class="shell">
    <aside :class="{ open: mobile }">
      <div class="brand">
        <svg viewBox="0 0 40 40" width="34" fill="none">
          <path fill="#60d3b0" d="M2 4h37l-6 9H6zM15 16h10v17l-10 5z" />
          <path fill="#36a79c" d="M28 16h6l-6 10zM7 16h5v10z" /></svg
        >T-Architecture
      </div>
      <div class="navlabel">设计与分析</div>
      <template v-for="([title, icon], i) in nav" :key="i">
        <div class="navlabel" v-if="i === 4">数据维护</div>
        <button class="nav" :class="{ active: page === i }" @click="go(i)">
          <component :is="icon" />{{ title }}
        </button>
      </template>
      <div class="fill"></div>
      <div class="storage">
        <Database />{{ d.demo ? '本机模拟库' : '本机正式库'
        }}<small>{{ d.boms.length }} 个整机配置 · {{ idx.byId.size }} 个总成</small>
      </div>
      <div class="ver"><i></i> 本地服务已连接 <span>v0.6.0</span></div>
    </aside>
    <div class="shade" v-if="mobile" @click="mobile = false"></div>
    <main>
      <header>
        <button class="icon hamburger" @click="mobile = true"><Menu /></button>整机设计 <ChevronRight />
        <strong>{{ nav[page][0] }}</strong><span class="fill"></span>
        <span class="demo" v-if="d.demo"><ScanLine />模拟环境 · 仅供试用</span
        ><span class="tag green" v-else>正式数据</span>
        <button class="sub" @click="pop('使用说明')"><BookOpen />使用说明</button>
      </header>
      <div class="content">
        <div class="title">
          <h1>{{ page === 0 ? '整机方案工作台' : nav[page][0] }}</h1>
          <template v-if="page === 0"
            ><span v-if="dirty" class="tag amber">未保存</span><span class="fill"></span>
            <button @click="pop('打开方案')"><FolderOpen />打开方案</button
            ><button :disabled="!base" @click="pop('保存方案')"><Save />保存</button>
            <button class="primary" :disabled="!base" @click="pop('复制到 NXTools')">
              <Copy />复制到 NXTools
            </button></template
          >
          <template v-if="page === 1"
            ><span class="fill"></span
            ><button class="primary" @click="go(5)"><Plus />导入清单</button></template
          >
          <template v-if="page === 6"
            ><span class="fill"></span
            ><button class="primary" @click="openEditor()"><Plus />新建平台</button></template
          >
          <template v-if="page === 4"
            ><span class="fill"></span><button @click="pop('分类字典')"><BookOpen />分类字典</button
            ><button @click="go(2)">图号检查事项</button
            ><button class="primary" @click="editRule()"><Plus />新增规则</button></template
          >
        </div>
        <div v-if="error && !dialog" class="notice">{{ error }}</div>
        <div v-if="!d.resourceEditing" class="notice">
          当前服务版本较旧。请先保存方案，重启本地服务后刷新页面，再修改资源或导入清单。
        </div>
        <template v-if="page === 0">
          <div v-if="!base" class="card empty">
            选择量产配置开始搭建方案 <button @click="go(1)">整机资源库</button
            ><button @click="go(5)">导入清单</button>
          </div>
          <template v-else>
            <div class="baseline">
              <span>参考整机</span
              ><button class="selector" @click="pop('选择参考整机')">
                <Tractor />{{ base.id }}<ChevronDown />
              </button>
              <button class="targetTag" @click="editTarget" title="切换方案目标平台">
                <Tag />目标平台 · {{ tagName(targetTag) }}<ChevronDown />
              </button>
              <span class="version">版本 {{ versionText(base.version) }}</span
              ><span class="tag amber" v-if="archived">基准已变化</span><span class="fill"></span>
              <span
                >方案总成 <b>{{ items.length }}</b></span
              ><span class="divider"></span
              ><span
                >已变更 <b>{{ changes.length }}</b></span
              >
              <button class="icon" title="撤销上一次修改" @click="rollback" :disabled="!undo.length">
                <Undo2 />
              </button>
            </div>
            <div class="workspace">
              <section class="col" :class="{ 'panel-hidden': panelMode === 'hidden' }">
                <div class="card machine-card">
                  <div class="cardtitle machine-title">
                    <h2><Layers />三维总成</h2>
                    <span class="fill"></span>
                    <div v-if="panelMode !== 'hidden'" class="legend">
                      <i></i>当前总成 <i></i>直接关联 <i></i>已变更
                    </div>
                    <div class="panel-modes" role="group" aria-label="三维总成显示方式">
                      <button
                        v-for="[mode, title] in panelModes"
                        :key="mode"
                        :aria-pressed="panelMode === mode"
                        @click="setPanelMode(mode)"
                      >
                        {{ title }}
                      </button>
                    </div>
                  </div>
                  <div v-if="panelMode !== 'hidden'">
                    <div class="casebar" v-if="examples.length" aria-label="模拟案例">
                      <span>模拟案例</span>
                      <button
                        v-for="c in examples"
                        :key="c.id"
                        :aria-pressed="base.id === c.id"
                        :title="c.id"
                        @click="openExample(c.id)"
                      >
                        {{ c.title }}
                      </button>
                    </div>
                    <Machine
                      :compact="panelMode === 'compact'"
                      :reference="base.id"
                      :selected="code(focus)"
                      :available="source"
                      :targets="edges.map((e) => e.target)"
                      :changed="changed"
                      :focus="focus"
                      :items="items"
                      @select="pin"
                      @choose="select"
                    />
                  </div>
                </div>
                <div class="card listcard">
                  <div class="cardtitle">
                    <h2>
                      方案清单 <small>{{ display.length }}</small>
                    </h2>
                    <span class="fill"></span
                    ><label class="checkbox"><input type="checkbox" v-model="only" />仅看变更</label
                    ><button class="sub" @click="replace('')"><Plus />添加总成</button>
                  </div>
                  <div class="counts">
                    <button
                      v-for="(scope, i) in scopeChoices"
                      :class="['tag', ['green', 'blue', 'grey'][i]]"
                      :aria-pressed="planScope === scope"
                      @click="planScope = planScope === scope ? '' : scope"
                    >
                      {{ scope }} {{ [totals.same, totals.cross, totals.unknown][i] }}</button
                    ><button class="link" v-if="planScope" @click="planScope = ''">显示全部</button
                    ><small v-if="!targetTag">选择目标平台后可判断来源</small>
                  </div>
                  <div class="tools">
                    <div class="search">
                      <Search /><input placeholder="搜索图号、分类或名称" v-model="q" />
                    </div>
                    <select v-model="group">
                      <option value="">全部模块</option>
                      <option v-for="m in modules">{{ m }}</option>
                    </select>
                  </div>
                  <div class="scroll list">
                    <table>
                      <thead>
                        <tr>
                          <th>分类</th>
                          <th>总成名称</th>
                          <th>总成图号</th>
                          <th>操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr
                          v-for="{ id, i } in display"
                          :key="i"
                          :class="{ sel: id === focus }"
                          @click="select(id)"
                        >
                          <td>
                            <code>{{ code(id) || '—' }}</code>
                          </td>
                          <td>
                            {{ label(id) }}
                            <span v-if="changed.includes(code(id))" class="tag amber">变更</span>
                          </td>
                          <td class="mono">
                            {{ id
                            }}<small class="origin" :class="{ cross: relation(id) === '跨平台' }"
                              >{{ tagName(origin(id)) }} · {{ relation(id) }}</small
                            >
                          </td>
                          <td><button class="link" @click.stop="replace(id, i)">替换</button></td>
                        </tr>
                      </tbody>
                    </table>
                    <div class="empty" v-if="!display.length">无符合条件的总成</div>
                  </div>
                </div>
              </section>
              <section class="card side">
                <div class="twotabs">
                  <button :class="{ chosen: tab === '结构示意' }" @click="tab = '结构示意'">
                    <Network />总成联动</button
                  ><button :class="{ chosen: tab === '变更影响' }" @click="tab = '变更影响'">
                    变更影响 <em>{{ changes.length }}</em>
                  </button>
                </div>
                <template v-if="tab === '结构示意'">
                  <div class="selected">
                    <div class="line">
                      <span class="badge">{{ code(focus) || '?' }}</span><strong>{{
                        label(focus)
                      }}</strong>
                    </div>
                    <div class="line">
                      <button class="link mono" @click="view(focus)">{{ focus }}</button><span
                        class="fill"
                      ></span
                      ><button class="compact" @click="replace(focus)"><ArrowRightLeft />替换</button>
                    </div>
                    <DrawingChecks :id="focus" :index="checks" title="当前图号" />
                    <button
                      v-if="d.partChecks && idx.byId.has(focus)"
                      class="link check-link"
                      @click="editChecks(focus)"
                    >
                      <Pencil />{{ checks.has(focus) ? '编辑' : '添加' }}图号检查事项
                    </button>
                  </div>
                  <div class="sourcebar">
                    <Tag />来源 · {{ tagName(origin(focus))
                    }}<span
                      class="tag"
                      :class="
                        relation(focus) === '同平台'
                          ? 'green'
                          : relation(focus) === '跨平台'
                            ? 'blue'
                            : 'grey'
                      "
                      >{{ relation(focus) }}</span
                    ><span class="fill"></span
                    ><button class="link" v-if="targetTag" @click="view(focus)">
                      目标平台 {{ uses(focus) }} 个配置
                    </button>
                  </div>
                  <button v-if="edges.length" class="bundle" @click="showSet">
                    <Layers />整组同配 · {{ matched?.refs.length || 0 }} 个配置<span class="fill"></span
                    >追溯配套件<ChevronRight />
                  </button>
                  <div class="sectiontitle">
                    直接关联 · {{ edges.length }}<span class="fill"></span
                    ><small>同配数 / 来源配置数</small>
                  </div>
                </template>
                <template v-else>
                  <div class="pad" v-if="!changes.length">
                    暂无变更。替换左侧任一总成，查看所有改动涉及的关联项。
                  </div>
                  <div class="delta" v-for="ch in changes">
                    <b>{{ ch.kind }} · {{ name(ch.c) }}</b
                    ><small>{{ ch.from.join('、') || '—' }} → {{ ch.to.join('、') || '—' }}</small>
                    <DrawingChecks
                      v-for="id in unique([...ch.from, ...ch.to])"
                      :key="id"
                      :id="id"
                      :index="checks"
                      :title="ch.to.includes(id) ? '方案件' : '原件'"
                    />
                  </div>
                  <div v-if="changes.length" class="sectiontitle">
                    需复核的直接关系 · {{ effects.out.length }}
                  </div>
                </template>
                <div class="edges">
                  <button
                    class="edge"
                    v-for="e in edgeList"
                    @click="e.status === '源件移除' ? say(e.check) : evidence(e)"
                  >
                    <div class="line">
                      <code>{{ e.target }}</code><b>{{ name(e.target) }}</b
                      ><span class="fill"></span
                      ><span class="tag" :class="status(e.status)">{{ e.status }}</span>
                    </div>
                    <div class="line">
                      <small
                        >{{ tab === '变更影响' ? code(e.source) + ' → ' : '' }}{{ e.kind }} ·
                        {{ e.id || '未列出' }}</small
                      ><span class="fill"></span><small>{{ e.n }} / {{ e.total }}</small
                      ><ChevronRight />
                    </div>
                  </button>
                  <div class="pad muted" v-if="tab === '结构示意' && !edges.length">
                    该分类暂未维护联动规则。<button class="link" @click="go(4)">维护关联</button>
                  </div>
                </div>
                <div v-if="tab === '变更影响' && paths.length" class="pad">
                  <b>间接关联 · 两级路径</b>
                  <details v-for="p in paths">
                    <summary>{{ p.c }} → {{ p.via }} → {{ p.end }} {{ name(p.end) }}</summary>
                    <small>{{ name(p.via) }} → {{ name(p.end) }} · {{ p.check }}</small>
                  </details>
                </div>
                <div class="hint">
                  <Info />历史同配只表示两件在同一配置中出现。点击关系可查搭配明细与设计注意事项。
                </div>
              </section>
            </div></template
          ></template
        >
        <section v-else-if="page === 6" class="card">
          <div class="pad">
            <h2><Tags />平台管理</h2>
            <p class="muted">
              整机所属平台由你指定。总成来源按完整图号的人工标注优先，其次匹配已登记的四位前缀。方案可独立切换目标平台。
            </p>
            <div class="line">
              <button @click="openLibrary(1, '')">
                未标注整机 · {{ d.boms.filter((r) => !vehicleTag(r.id)).length }}
              </button>
              <button @click="openLibrary(2, '')">
                未标注总成 · {{ [...idx.byId.keys()].filter((i) => !origin(i)).length }}
              </button>
            </div>
          </div>
          <div class="scroll">
            <table>
              <thead>
                <tr>
                  <th>平台名称</th>
                  <th>图号前缀</th>
                  <th>在产整机</th>
                  <th>来源总成</th>
                  <th>借入图号数</th>
                  <th>维护</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="t in platformStats" :key="t.id">
                  <td>
                    <span class="labelTag"><Tag />{{ t.name }}</span>
                  </td>
                  <td>
                    <code>{{ t.prefixes.join(' · ') || '—' }}</code>
                  </td>
                  <td>
                    <button class="link" @click="openLibrary(1, t.id)">{{ t.vehicles }} 个配置</button>
                  </td>
                  <td>
                    <button class="link" @click="openLibrary(2, t.id)">{{ t.parts }} 个图号</button>
                  </td>
                  <td>{{ t.borrowed }}</td>
                  <td>
                    <button class="link" @click="openEditor(t)"><Pencil />编辑</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-if="!d.platforms.length" class="empty">
            还没有平台标签 <button @click="openEditor()">创建第一个平台</button>
          </div>
          <div class="hint">
            <Info />借入图号数按平台内所有在产整机使用的外平台总成去重统计，排除来源未标注的图号。方案草稿不计入统计。
          </div>
        </section>
        <section v-else-if="page !== 5" class="card">
          <div class="tools wrap">
            <template v-if="page === 3">
              <select
                v-for="j in [0, 1]"
                :value="j ? b : a"
                @change="
                  j
                    ? (b = ($event.target as HTMLSelectElement).value)
                    : (a = ($event.target as HTMLSelectElement).value)
                "
              >
                <option v-for="r in d.boms" :value="r.id">
                  {{ r.id }} · {{ versionText(r.version) }}
                </option>
              </select>
              <label class="checkbox"><input type="checkbox" v-model="only" />仅看不同</label></template
            >
            <div class="search">
              <Search /><input
                v-model="q"
                :placeholder="
                  page === 1
                    ? '整机编码、版本或完整总成号'
                    : page === 2
                      ? '搜索图号、分类、名称或检查事项'
                      : '搜索分类、名称或图号'
                "
              />
            </div>
            <select v-if="page === 1 || page === 2" v-model="libTag" aria-label="平台筛选">
              <option value="*">全部平台</option>
              <option value="">未标注</option>
              <option v-for="t in d.platforms" :value="t.id">{{ t.name }}</option>
            </select>
            <button
              v-if="(page === 1 || page === 2) && selectedRows.length"
              @click="beginBind(page === 1 ? 'vehicle' : 'part', selectedRows)"
            >
              批量标注 ({{ selectedRows.length }})
            </button>
            <select v-if="page === 2" v-model="group">
              <option value="">全部模块</option>
              <option v-for="m in unique(d.dict.map((v) => v.module))">{{ m }}</option>
            </select>
            <label v-if="page === 2" class="checkbox">
              <input type="checkbox" v-model="only" />仅看有检查事项
            </label>
            <span class="muted"
              >共
              {{ [0, tableBoms.length, parts.length, comp.length, filteredRules.length][page] }}
              条</span
            >
          </div>
          <div class="scroll library">
            <table v-if="page === 1">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="全选已显示的整机"
                      :checked="allChecked"
                      @change="selectShown"
                    />
                  </th>
                  <th>整机唯一编码</th>
                  <th>所属平台</th>
                  <th>当前版本</th>
                  <th>总成行数</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="v in tableBoms.slice(0, size)" @click="inspect(v)">
                  <td @click.stop>
                    <input
                      type="checkbox"
                      :aria-label="'选择 ' + v.id"
                      v-model="selectedRows"
                      :value="v.id"
                    />
                  </td>
                  <td class="mono">{{ v.id }}</td>
                  <td>
                    <button class="labelTag" @click.stop="beginBind('vehicle', [v.id])">
                      <Tag />{{ tagName(vehicleTag(v.id)) }}
                    </button>
                  </td>
                  <td>
                    <span
                      :class="[
                        'tag',
                        v.version === 'A' ? 'green' : currentVersion(v.version) ? 'blue' : 'amber',
                      ]"
                      :title="currentVersion(v.version) ? '' : '旧版本尚未核实，请点击修改选择当前版本'"
                      >{{ versionText(v.version) }}</span
                    >
                  </td>
                  <td>{{ v.items.length }}</td>
                  <td>
                    <button class="link" @click.stop="load(v)">创建方案</button>　<button
                      class="link"
                      @click.stop="inspect(v)"
                    >
                      明细及历史
                    </button>
                    <button
                      class="resource-edit"
                      :disabled="!d.resourceEditing"
                      @click.stop="openResource(v)"
                    >
                      <Pencil />修改
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
            <table v-if="page === 2">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="全选已显示的总成"
                      :checked="allChecked"
                      @change="selectShown"
                    />
                  </th>
                  <th>总成图号</th>
                  <th>来源平台</th>
                  <th>分类</th>
                  <th>一级部件</th>
                  <th>模块</th>
                  <th>设计检查事项</th>
                  <th>应用配置</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="id in parts.slice(0, size)" @click="view(id)">
                  <td @click.stop>
                    <input
                      type="checkbox"
                      :aria-label="'选择 ' + id"
                      v-model="selectedRows"
                      :value="id"
                    />
                  </td>
                  <td class="mono">{{ id }}</td>
                  <td>
                    <button class="labelTag" @click.stop="beginBind('part', [id])">
                      <Tag />{{ tagName(origin(id)) }}
                    </button>
                  </td>
                  <td>{{ code(id) }}</td>
                  <td>{{ label(id) }}</td>
                  <td>{{ mod(id) }}</td>
                  <td>
                    <button class="link" :disabled="!d.partChecks" @click.stop="editChecks(id)">
                      {{ checks.has(id) ? checks.get(id)?.length + ' 条 · 编辑' : '添加事项' }}
                    </button>
                  </td>
                  <td>
                    <button class="link">{{ idx.byId.get(id)?.length }} 个配置 <ChevronRight /></button>
                  </td>
                  <td>
                    <button
                      class="resource-edit"
                      :disabled="!d.resourceEditing"
                      @click.stop="openResource(id)"
                    >
                      <Pencil />修改
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
            <div v-if="page === 2 && !parts.length" class="empty">没有符合筛选条件的总成</div>
            <table v-if="page === 3">
              <thead>
                <tr>
                  <th>分类</th>
                  <th>总成名称</th>
                  <th>{{ a }} · {{ tagName(vehicleTag(a)) }}</th>
                  <th>{{ b }} · {{ tagName(vehicleTag(b)) }}</th>
                  <th>对比</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in comp">
                  <td>{{ r.c }}</td>
                  <td>{{ name(r.c) }}</td>
                  <td class="mono">{{ r.x.join('、') || '未列' }}</td>
                  <td class="mono">{{ r.y.join('、') || '未列' }}</td>
                  <td>
                    <span :class="['tag', r.equal ? 'green' : 'amber']">{{
                      r.equal ? '相同' : '差异'
                    }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
            <table v-if="page === 4">
              <thead>
                <tr>
                  <th>分类 A</th>
                  <th>分类 B</th>
                  <th>关系</th>
                  <th>设计检查事项 · 初始规则待审核</th>
                  <th>维护</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in filteredRules" @click="editRule(r)">
                  <td>{{ r.a }} {{ name(r.a) }}</td>
                  <td>{{ r.b }} {{ name(r.b) }}</td>
                  <td>
                    <span class="tag blue">{{ r.kind }}</span>
                  </td>
                  <td>{{ r.check }}</td>
                  <td><button class="link">编辑</button></td>
                </tr>
              </tbody>
            </table>
            <button
              class="loadmore"
              v-if="size < (page === 1 ? tableBoms.length : page === 2 ? parts.length : 0)"
              @click="size += 100"
            >
              加载更多
            </button>
          </div>
        </section>
        <template v-else
          ><div class="notice" v-if="d.demo">
            当前为模拟库，请仅粘贴测试数据。真实验证请单独启动空白正式库。
          </div>
          <div class="importgrid">
            <div class="card pad">
              <h2>粘贴单台整机清单</h2>
              <p class="muted">从 PLM 导出表格中复制一列纯图号，不含标题、版本和路径，每行一件。</p>
              <label>整机唯一编码<input v-model.trim="form.id" placeholder="例如 TEST-001" /></label>
              <b>整机所属平台</b
              ><PlatformPicker
                :busy="busy"
                :tags="d.platforms"
                v-model="importTag"
                :create="inlineCreate"
              />
              <label
                >当前版本<select v-model="form.version">
                  <option disabled value="">请选择</option>
                  <option v-for="v in versions" :key="v">{{ v }}</option>
                </select></label
              >
              <label
                >总成号列<textarea
                  rows="10"
                  v-model="form.raw"
                  placeholder="在此处按 Ctrl + V"
                ></textarea>
              </label>
              <button
                class="primary"
                @click="submit"
                :disabled="
                  busy ||
                  !form.id ||
                  !form.version ||
                  !d.resourceEditing ||
                  !rows.length ||
                  rows.length > 500 ||
                  rows.some((r) => r.invalid)
                "
              >
                {{ review ? (previous ? '确认更新清单' : '确认新增配置') : '查看导入差异' }}
              </button>
            </div>
            <div class="card">
              <div class="cardtitle">
                <h2>{{ review ? '差异确认' : '清单预览' }} · {{ rows.length }} 行</h2>
                <span class="fill"></span
                ><span class="tag amber" v-if="previous"
                  >已有 {{ versionText(previous.version) }} → {{ form.version || '请选择版本' }}</span
                >
              </div>
              <div class="hint">
                重复行保留原数量，表外分类保留原号。非纯图号请先核对。单次上限 500 行。
              </div>
              <div class="scroll library">
                <table v-if="!review">
                  <thead>
                    <tr>
                      <th>行</th>
                      <th>图号</th>
                      <th>分类</th>
                      <th>提示</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="r in rows">
                      <td>{{ r.row }}</td>
                      <td>
                        {{ r.id
                        }}<small
                          >{{ tagName(origin(r.id)) }} ·
                          {{ platforms.relation(r.id, importTag) }}</small
                        >
                      </td>
                      <td>{{ name(r.c) }}</td>
                      <td :class="{ red: r.invalid }">{{ r.flags.join(' · ') || '通过' }}</td>
                    </tr>
                  </tbody>
                </table>
                <template v-else
                  ><div class="delta" v-for="r in delta">
                    {{ r.kind }} · {{ r.c }} {{ name(r.c)
                    }}<small>{{ r.from.join('、') || '—' }} → {{ r.to.join('、') || '—' }}</small>
                  </div>
                  <div class="empty" v-if="!delta.length">图号和数量均无变化</div></template
                >
              </div>
            </div>
          </div></template
        >
      </div>
    </main>
    <div v-if="dialog" class="overlay" @mousedown.self="pop()">
      <section class="modal" role="dialog" aria-modal="true" :aria-label="dialog" @keydown.esc="pop()">
        <div class="cardtitle">
          <h2>{{ dialog }}</h2>
          <span class="fill"></span><button class="icon" aria-label="关闭" @click="pop()"><X /></button>
        </div>
        <div class="body">
          <div class="notice" v-if="error">{{ error }}</div>
          <ResourceEditor
            v-if="(dialog === '修改整机' || dialog === '修改总成') && editing"
            :resource="editing"
            :state="d"
            :platforms="platforms"
            :busy="busy"
            @cancel="pop()"
            @save="saveResource"
          />
          <template v-if="dialog === '图号设计检查事项'">
            <b>{{ label(part) }}</b> · <code>{{ part }}</code>
            <p class="muted">
              只对这个完整图号生效，所有使用它的方案共享。每行一条，最多 20 条，每条最多 500 字。
            </p>
            <label
              >设计检查事项
              <textarea
                v-model="draftChecks"
                rows="7"
                placeholder="填写检查内容、适用条件或依据，可粘贴多行"
              ></textarea>
            </label>
            <div class="line">
              <button
                v-if="checks.has(part)"
                class="link red"
                :disabled="busy"
                @click="saveChecks(true)"
              >
                清除全部事项
              </button>
              <span class="fill"></span>
              <button @click="pop()">取消</button>
              <button class="primary" :disabled="busy || !draftChecks.trim()" @click="saveChecks()">
                保存事项
              </button>
            </div>
          </template>
          <template v-if="dialog === '编辑平台' || dialog === '新建平台'"
            ><label
              >平台名称<input
                v-model="editTag.name"
                maxlength="32"
                placeholder="例如 TE、TM 或自定义名称"
            /></label>
            <label
              >图号前缀（选填）<input v-model="editTag.prefixes" placeholder="例如 TE3A TE3B"
            /></label>
            <p class="muted">
              多个前缀用空格或逗号分隔。每个前缀只归属一个平台。修改前缀会重新识别未人工指定来源的总成。改名会同步到所有引用该标签的整机和方案。
            </p>
            <button class="primary" @click="saveTag" :disabled="busy || !editTag.name.trim()">
              保存平台
            </button></template
          >
          <template
            v-if="dialog === '方案目标平台' || dialog === '标注整机平台' || dialog === '标注总成来源'"
          >
            <template v-if="dialog === '方案目标平台'">
              <b>{{ base?.id }} · 参考整机所属平台 {{ tagName(vehicleTag(base?.id || '')) }}</b>
              <p>目标平台只影响当前方案的借用判断和资源排序，保存方案后可继续使用。</p>
            </template>
            <template v-else>
              <b>{{ assignKeys.length === 1 ? assignKeys[0] : '已选 ' + assignKeys.length + ' 项' }}</b>
              <p v-if="assignType === 'part'">
                按图号指定来源会应用于所有引用此图号的配置。选「按前缀识别」可取消人工指定。<span
                  v-if="assignKeys.length === 1"
                  >当前前缀 {{ prefixOf(assignKeys[0]) || '未识别' }} 对应
                  {{ tagName(platforms.auto(assignKeys[0])) }}。</span
                >
              </p>
              <p v-else>设置整机所属平台，不更改清单中总成的来源平台。</p>
            </template>
            <PlatformPicker
              :busy="busy"
              :tags="d.platforms"
              v-model="assignment"
              :create="inlineCreate"
              :allow-auto="dialog === '标注总成来源'"
            />
            <button
              class="primary"
              :disabled="busy"
              @click="dialog === '方案目标平台' ? useTarget() : bindTags()"
            >
              确认应用
            </button>
          </template>
          <template v-if="dialog === '选择参考整机' || dialog === '打开方案'">
            <input v-model="key" placeholder="输入整机代号、案例名或方案名" />
            <template v-if="dialog === '选择参考整机'">
              <select v-model="refTag" aria-label="参考整机平台">
                <option value="*">全部平台 · 目标平台优先</option>
                <option value="">未标注</option>
                <option v-for="t in d.platforms" :value="t.id">{{ t.name }}</option>
              </select>
              <div v-for="r in referenceList.slice(0, 80)" class="entry">
                <span class="labelTag">{{ tagName(vehicleTag(r.id)) }}</span>
                <b>{{ r.id }} {{ example(r.id)?.title }}</b
                >{{ versionText(r.version) }} · {{ r.items.length }} 项<span class="fill"></span
                ><button @click="load(r)">以此创建</button>
              </div>
              <small>显示前 80 条，输入完整编号可定位更多配置。</small></template
            >
            <template v-else>
              <div v-for="p in d.plans.filter((r) => match(r.name, key))" class="entry">
                <b>{{ p.name }}</b>{{ p.base.id
                }}<span class="labelTag">{{ tagName(p.platformId ?? vehicleTag(p.base.id)) }}</span
                ><span class="fill"></span><button @click="load(p.base, p)">打开</button
                ><button class="icon" @click="erasePlan(p)"><Trash2 /></button>
              </div>
              <p v-if="!d.plans.length">暂无已保存方案</p>
              <button @click="pop('选择参考整机')">从整机创建新方案</button>
            </template></template
          >
          <template v-if="dialog === '保存方案'"
            ><label>方案名称<input v-model="planName" maxlength="80" /></label>
            <p>目标平台 · {{ tagName(targetTag) }}。保存参考快照及当前清单，不计入在产配置统计。</p>
            <button class="primary" @click="save" :disabled="busy || !planName.trim()">
              确认保存
            </button></template
          >
          <template v-if="dialog === '复制到 NXTools'">
            <div class="notice" v-if="d.demo">模拟图号仅用于格式验证，请勿插入实际工作装配。</div>
            <div class="notice" v-if="warningCount">
              存在 {{ warningCount }} 对已知不匹配，请先处理。
            </div>
            <p>
              共 {{ items.length }} 行 · 保留顺序与重复图号。无表头、无修订。未连接
              Teamcenter，不能确认修订状态及接口兼容性。
            </p>
            <textarea id="export" readonly rows="10" :value="exported"></textarea
            ><button class="primary" @click="copy" :disabled="!!warningCount">
              <Copy />复制纯图号
            </button></template
          >
          <template v-if="dialog === '替换总成' || dialog === '添加总成'">
            <div class="line" v-if="target">
              <b>{{ label(target) }}</b><code>{{ target }}</code
              ><span class="fill"></span><button class="link red" @click="apply('')">从方案移除</button>
            </div>
            <DrawingChecks v-if="target" :id="target" :index="checks" title="原件" />
            <details v-if="target && swapRules.length" class="swap-rules">
              <summary>分类关联检查 · {{ swapRules.length }} 条</summary>
              <p v-for="r in swapRules" :key="r.target">
                <b>{{ r.target }} {{ name(r.target) }} · {{ r.kind }}</b>
                <small>{{ r.check }}</small>
              </p>
            </details>
            <p class="muted">
              {{
                target ? '按同分类列出在产资源，应用后重新计算关联。' : '从在产资源中选择要添加的总成。'
              }}
            </p>
            <div class="line">
              <b>目标平台 · {{ tagName(targetTag) }}</b
              ><small>同平台优先，跨平台仍可选</small>
            </div>
            <input v-model="key" placeholder="按图号、分类、名称或平台筛选" />
            <div class="choiceTabs">
              <button
                v-for="v in ['', ...scopeChoices]"
                :class="{ active: sourceScope === v }"
                @click="sourceScope = v"
              >
                {{ v || '全部来源' }}
              </button>
            </div>
            <div class="entry" v-for="id in candidates.slice(0, limit)" :key="id">
              <div class="candidate-info">
                <b>{{ id }}</b>　<span
                  :class="[
                    'tag',
                    relation(id) === '同平台' ? 'green' : relation(id) === '跨平台' ? 'blue' : 'grey',
                  ]"
                  >{{ tagName(origin(id)) }} · {{ relation(id) }}</span
                >
                <small
                  >{{ label(id) }} ·
                  <template v-if="targetTag">目标平台 {{ uses(id) }} 个 / </template>全部
                  {{ idx.byId.get(id)?.length }} 个配置</small
                >
                <DrawingChecks :id="id" :index="checks" title="候选件" />
              </div>
              <button @click="apply(id)">{{ target ? '应用替换' : '添加' }}</button>
            </div>
            <button v-if="limit < candidates.length" @click="limit += 100">加载更多</button>
            <p v-if="!candidates.length">暂无符合条件的其他资源</p></template
          >
          <template v-if="dialog === '搭配依据' && picked">
            <div class="line">
              <b>{{ label(picked.source) }} ↔ {{ name(picked.target) }}</b
              ><span class="tag" :class="status(picked.status)">{{ picked.status }}</span>
            </div>
            <p class="mono">{{ picked.source }} ↔ {{ picked.id || '未列出' }}</p>
            <div class="hint"><Info />{{ picked.kind }} · {{ picked.check }}</div>
            <DrawingChecks :id="picked.source" :index="checks" title="主件" />
            <DrawingChecks :id="picked.id" :index="checks" title="当前关联件" />
            <p v-if="picked.record">已录依据 · {{ picked.record.note }}</p>
            <h3>同配记录</h3>
            <select v-model="other">
              <option
                v-for="x in unique([picked.id, ...ordered(picked.options)]).filter(Boolean)"
                :value="x"
              >
                {{ x }} · {{ tagName(origin(x)) }} · {{ relation(x) }}
                {{ x === picked.id ? '· 当前' : '' }}
              </option>
            </select>
            <DrawingChecks v-if="other !== picked.id" :id="other" :index="checks" title="候选关联件" />
            <div class="line">
              <p>
                全部 {{ supporting.length }} / {{ picked.total }} 个配置共同使用<small v-if="targetTag"
                  >{{ tagName(targetTag) }} 内 {{ sameCount(supporting) }} /
                  {{ uses(picked.source) }} 个配置共同使用</small
                >
              </p>
              <span class="fill"></span>
              <button v-if="other && other !== picked.id" @click="swapLinked(other)">
                应用此关联件
              </button>
            </div>
            <div class="refs">
              <button v-for="v in supporting" class="link" @click="inspect(v)">
                {{ v.id }} · {{ tagName(vehicleTag(v.id)) }}
              </button>
            </div>
            <template v-if="picked.id && other === picked.id"
              ><h3>记录当前图号对的工程结论</h3>
              <select v-model="verdict">
                <option v-for="s in states">{{ s }}</option></select
              ><textarea
                v-model="memo"
                placeholder="填写适用条件、版本与验证依据"
                maxlength="500"
              ></textarea>
              <button @click="decide" class="primary" :disabled="!memo.trim() || busy">
                保存结论
              </button></template
            ></template
          >
          <template v-if="dialog === '总成应用记录'">
            <h3>{{ part }} · {{ label(part) }}</h3>
            <DrawingChecks :id="part" :index="checks" title="当前图号" />
            <button v-if="d.partChecks && idx.byId.has(part)" class="sub" @click="editChecks(part)">
              <Pencil />{{ checks.has(part) ? '编辑' : '添加' }}图号检查事项
            </button>
            <button class="labelTag" :disabled="!idx.byId.has(part)" @click="beginBind('part', [part])">
              <Tag />来源平台 · {{ tagName(origin(part)) }} ·
              {{ platforms.overrides.has(part) ? '手动指定' : '前缀识别' }}
            </button>
            <p>当前应用于 {{ idx.byId.get(part)?.length || 0 }} 个在产配置</p>
            <details v-for="g in refsForPart" :open="g.id === targetTag">
              <summary>
                {{ tagName(g.id) }} · {{ g.refs.length }} 个配置
                {{ origin(part) && g.id && g.id !== origin(part) ? ' · 跨平台借用' : '' }}
              </summary>
              <div class="refs">
                <button class="link" v-for="v in g.refs" @click="inspect(v)">{{ v.id }}</button>
              </div>
            </details></template
          >
          <template v-if="dialog === '整机明细' && detail">
            <div class="line">
              <b>{{ detail.id }}</b>版本 {{ versionText(detail.version)
              }}<button class="labelTag" @click="beginBind('vehicle', [detail.id])">
                <Tag />{{ tagName(vehicleTag(detail.id)) }}</button
              ><span class="fill"></span><button class="primary" @click="load(detail)">创建方案</button>
            </div>
            <details v-if="history.length">
              <summary>历史快照 · {{ history.length }}</summary>
              <div v-for="(h, i) in history" class="delta">
                {{ h.bom.id }} · {{ h.bom.version || '—' }} · {{ h.stamp }} UTC
                <small v-for="ch in diff(h.bom.items, (i ? history[i - 1].bom : detail).items)"
                  >{{ ch.kind }} {{ ch.from.join('、') }} → {{ ch.to.join('、') }}</small
                >
              </div>
            </details>
            <table>
              <tbody>
                <tr v-for="id in detail.items" @click="view(id)">
                  <td>{{ code(id) }}</td>
                  <td>{{ label(id) }}</td>
                  <td>
                    {{ id
                    }}<small
                      >{{ tagName(origin(id)) }} ·
                      {{ platforms.relation(id, vehicleTag(detail.id)) }}</small
                    >
                  </td>
                </tr>
              </tbody>
            </table>
            <button class="red" @click="retire(detail)">停产移出</button></template
          >
          <template v-if="dialog === '编辑关联规则'">
            <label v-for="k in ['a', 'b'] as const"
              >分类 {{ k.toUpperCase()
              }}<select v-model="rule[k]">
                <option v-for="c in d.dict" :value="c.code">{{ c.code }} · {{ c.name }}</option>
              </select></label
            >
            <label>关系类型<input v-model="rule.kind" maxlength="20" /></label
            ><label>检查事项<textarea v-model="rule.check" maxlength="500"></textarea></label>
            <p>双向生效。选择新的分类对将新增一条规则。</p>
            <button class="primary" @click="addRule" :disabled="busy">保存规则</button></template
          >
          <template v-if="dialog === '分类字典'"
            ><input v-model="key" placeholder="查找分类、名称或模块" />
            <p>附录 A 转录 · {{ d.dict.length }} 个代号 · 待核实受控版本</p>
            <table>
              <tbody>
                <tr v-for="c in d.dict.filter((x) => match(x.code + x.name + x.module, key))">
                  <td>{{ c.module }}</td>
                  <td>{{ c.code }}</td>
                  <td>
                    {{ c.name }}<small>{{ c.note }}</small>
                  </td>
                </tr>
              </tbody>
            </table></template
          >
          <template v-if="dialog === '整组搭配追溯'">
            <b>{{ focus }} · {{ label(focus) }}</b>
            <DrawingChecks :id="focus" :index="checks" title="主件" />
            <p class="muted">
              取当前总成及所有直接关联分类，逐份核对同一配置内的图号和数量。整组同配只说明清单一致，缺项也须复核。
            </p>
            <template v-if="set">
              <select :value="pos" @change="chooseSet" aria-label="选择历史组合">
                <option v-for="(x, i) in options" :value="i">
                  {{ x.refs[0].id }} 等 {{ x.refs.length }} 个配置 ·
                  {{ targetTag ? '目标平台 ' + x.local + ' 个 · ' : '' }}
                  {{ x.exact ? '整组相同' : x.gap.length + ' 项差异'
                  }}{{ x.complete ? '' : ' · 清单缺项' }}
                </option>
              </select>
              <div class="refs">
                <button class="link" v-for="v in set.refs" @click="inspect(v)">
                  {{ v.id }} · {{ tagName(vehicleTag(v.id)) }}
                </button>
              </div>
              <p v-if="set.exact" class="hint">该组图号与当前方案相同。确认所有适用接口后再借用。</p>
              <template v-else
                ><h3>按此配置联动替换</h3>
                <p class="muted">仅允许选择一对一的替换。缺项、多号和当前主件保持原样，需单独核对。</p>
                <div v-for="r in set.gap" :key="r.c" class="group-change">
                  <label
                    ><input
                      type="checkbox"
                      v-model="checked"
                      :value="r.c"
                      :disabled="!set.eligible.includes(r)"
                    />{{ r.c }} {{ name(r.c) }}
                    <small class="mono"
                      >{{ r.from.join('、') || '未列' }} → {{ r.to.join('、') || '未列' }}</small
                    ><small v-for="id in r.to"
                      >{{ tagName(origin(id)) }} · {{ relation(id) }}</small
                    ></label
                  >
                  <DrawingChecks
                    v-for="id in unique(r.from)"
                    :key="'from' + id"
                    :id="id"
                    :index="checks"
                    title="原件"
                  />
                  <DrawingChecks
                    v-for="id in unique(r.to)"
                    :key="'to' + id"
                    :id="id"
                    :index="checks"
                    title="历史配套件"
                  />
                </div>
                <div class="line">
                  <button @click="checked = set.eligible.map((r) => r.c)">全选可替换项</button
                  ><button class="primary" :disabled="!checked.length" @click="applySet">
                    应用 {{ checked.length }} 项变更
                  </button>
                </div>
              </template></template
            >
            <p v-else>在产库中尚未收录此图号，无法获取历史组合。</p></template
          >
          <template v-if="dialog === '使用说明'"
            ><h3>1　选择基准</h3>
            <p>
              点击参考整机编码切换配置。模拟库的案例栏可切换柴油、纯电的驾驶室和安全架配置。DM
              图号均为合成数据。
            </p>
            <h3>平台标签</h3>
            <p>
              在「平台标签」登记名称和可选图号前缀。在整机库、总成库点击标签或多选批量标注。方案默认沿用参考整机平台，点击目标平台可切换。跨平台借用仍可选，使用记录仅作为参考。
            </p>
            <h3>三维查看</h3>
            <p>
              在「三维总成」标题栏选择「缩小」可腾出更多空间查看清单。选择「隐藏」后，点击同一位置的「标准」或「缩小」即可恢复。当前浏览器会记住选择。
            </p>
            <p>
              拖动旋转，右键平移，滚轮缩放。点模型或标注切换总成，用下拉框精确定位。可切换分系统视图、拖动拆分滑块，点「单独查看」检查内部件。大图按
              Esc 返回。三维模型仅按分类示意，不推断图号间的实际尺寸或干涉。
            </p>
            <h3>2　试换前桥</h3>
            <p>
              在「总成资源库」或「总成联动」按完整图号维护设计检查事项。直接替换、选用关联件或整组替换时，先核对原件和候选件下方的事项。未填写事项的图号仍需自行核对。
            </p>
            <p>
              点击 311
              前桥，选择替换。检查总成联动，点击任一关联项可查看搭配证据、选取历史配套件。变更影响汇总所有改动和两级关系。
            </p>
            <h3>3　保存与交接</h3>
            <p>
              保存方案后可随时重新打开。复制纯图号后在 NXTools
              中使用快速整机方案。历史记录、规则和示意图不能代替接口校核。
            </p>
            <h3>4　维护资源</h3>
            <p>
              粘贴完整单列清单，填写整机编码并选择 S、S转A 或
              A。点击资源库中的「修改」可预览差异并确认保存。总成改号会同步更正所有在产引用，只换一台请修改该整机的清单。
            </p></template
          >
        </div>
      </section>
    </div>
    <div class="toast" role="status" v-if="toast">{{ toast }}</div>
  </div>
</template>
