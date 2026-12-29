import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  shallowRef,
  watch,
  type InjectionKey,
} from 'vue'
import { vehicleIndex, linkMatches, type LinkFilter } from '../vehicleQuery.ts'
import type ParameterPanel from '../ParameterPanel.vue'
import { effective, notices } from '../../server/engineering.ts'
import {
  autoCategoryCode,
  categoryCode,
  categoryMap,
  categoryResolver,
  matchAutoCategory,
  parse,
  applicable,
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
  type State,
  type Bom,
  type Plan,
  type Rule,
} from '../../server/domain.ts'
import { persistPanelMode, readPanelMode, request, type PanelMode } from './api.ts'
import {
  analyzeGuideLines,
  buildImportPayload,
  linesToRaw,
  syncLinesFromRaw,
  validateVehicleId,
  type DefaultPartVersion,
  type GuideLine,
} from './importGuide.ts'
import { usePlatformState } from './usePlatformState.ts'

export type Edge = ReturnType<typeof links>[number]

export function createWorkbench() {
  const state = shallowRef<State>()
  const d = computed(() => state.value!)
  const dict = computed(() => new Map(d.value.dict.map((x) => [x.code, x])))
  const partCategories = computed(() => categoryMap(d.value.partCategories))
  const categoryRes = computed(() => categoryResolver(d.value.dict, d.value.partCategories))
  const partCode = (id: string) => categoryCode(id, categoryRes.value)
  const partAutoMatch = (id: string) => matchAutoCategory(id, categoryRes.value)
  const idx = computed(() => indexBoms(d.value.boms, categoryRes.value))
  const checks = computed(() => new Map((d.value.partChecks ?? []).map((r) => [r.id, r.checks])))
  const partVersions = computed(() => new Map((d.value.partVersions ?? []).map((r) => [r.id, r.version])))
  const versionFilter = ref('*')

  const cat = (c: string) => dict.value.get(c)
  const name = (c: string) => cat(c)?.name || '未识别'
  const label = (id: string) => name(partCode(id))
  const mod = (id: string) => cat(partCode(id))?.module || '未识别'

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
  const form = ref({ id: '', version: '', raw: '', modelId: null as number | null })
  const modelAssign = ref<number | null>(null)
  const modelAssignCodes = ref<string[]>([])
  const editing = ref<Bom | string>()
  const planPinned = ref(false)
  const planScope = ref('')
  const libraryIds = ref<string[]>()
  const paramStatus = ref<LinkFilter>('all')
  const parameterVisit = ref(0)
  const parameterPanel = ref<InstanceType<typeof ParameterPanel>>()
  const entry = ref(''),
    ack = ref(false)
  const modalEl = ref<HTMLElement>()
  let lastFocused: HTMLElement | null = null
  let timeout = 0

  function say(s: string) {
    toast.value = s
    clearTimeout(timeout)
    timeout = window.setTimeout(() => (toast.value = ''), 3800)
  }

  function pop(s = '') {
    ack.value = false
    const opening = !dialog.value && !!s
    const closing = !!dialog.value && !s
    if (opening && document.activeElement instanceof HTMLElement) lastFocused = document.activeElement
    dialog.value = s
    if (s === '选择参考整机') ps.refTag.value = '*'
    key.value = ''
    error.value = ''
    if (opening) nextTick(() => modalEl.value?.focus({ preventScroll: true }))
    else if (closing) {
      const el = lastFocused
      lastFocused = null
      nextTick(() => el?.focus({ preventScroll: true }))
    }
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

  const ps = usePlatformState({
    d,
    idx,
    base,
    items,
    form,
    dirty,
    planPinned,
    change,
    pop,
    say,
  })
  const {
    platforms,
    targetTag,
    importTag,
    sourceScope,
    libTag,
    refTag,
    selectedRows,
    tagName,
    vehicleTag,
    origin,
    relation,
    sameCount,
    orderRefs,
    ordered,
  } = ps

  function openResource(resource: Bom | string) {
    editing.value = resource
    pop(typeof resource === 'string' ? '修改总成' : '修改整机')
  }

  function beginBindModel(codes: string[]) {
    modelAssignCodes.value = codes
    const firstParent = codes.length === 1 ? vehicles.value.parameters.get(codes[0]) : undefined
    modelAssign.value = firstParent?.id ?? null
    pop('归属机型')
  }

  async function bindModel() {
    if (
      await change('bindModel', {
        modelId: modelAssign.value,
        codes: modelAssignCodes.value,
      })
    ) {
      selectedRows.value = []
      say(modelAssign.value ? '已更新整机所属机型' : '已解除整机机型归属')
    }
  }

  async function saveResource(payload: {
    original: string
    id: string
    platformId: string
    modelId?: number | null
  }) {
    const vehicle = typeof editing.value !== 'string'
    const { original, id, platformId } = payload
    if (!(await change(vehicle ? 'editVehicle' : 'editPart', payload))) return
    if (vehicle) {
      if (a.value === original) a.value = id
      if (b.value === original) b.value = id
      if (form.value.id === original) {
        form.value.id = id
        importTag.value = platformId
        if ('modelId' in payload) form.value.modelId = payload.modelId ?? null
      }
    }
    selectedRows.value = []
    if (id !== original) {
      q.value = id
      libTag.value = '*'
      versionFilter.value = '*'
      group.value = ''
      only.value = false
    }
    review.value = false
    say('已更新资源库 · ' + id)
  }

  function go(i: number) {
    libraryIds.value = undefined
    paramStatus.value = 'all'
    if (i === 7) parameterVisit.value++
    entry.value = ''
    libTag.value = '*'
    versionFilter.value = '*'
    page.value = i
    q.value = ''
    group.value = ''
    only.value = false
    size.value = 60
    mobile.value = false
    pop()
    window.scrollTo(0, 0)
  }

  function openLibrary(i: number, id: string) {
    go(i)
    libTag.value = id
  }

  function select(id: string) {
    focus.value = id
    tab.value = '结构示意'
  }

  function pin(c: string) {
    select(
      partCode(focus.value) === c
        ? focus.value
        : items.value.find((v) => partCode(v) === c) || focus.value,
    )
  }

  const find = (id: string) => d.value.boms.find((x) => x.id === id)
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
      items.value.find((x) => partCode(x) === (example(bom.id)?.focus || '311')) ||
      items.value[0] ||
      ''
    tab.value = '结构示意'
    go(0)
  }

  function onGlobalKeydown(e: KeyboardEvent) {
    if (e.key !== 'Escape') return
    if (dialog.value) pop()
    else if (mobile.value) mobile.value = false
  }

  function onBeforeUnload(e: BeforeUnloadEvent) {
    if (dirty.value) {
      e.preventDefault()
      e.returnValue = true
    }
  }

  onMounted(async () => {
    window.addEventListener('keydown', onGlobalKeydown)
    window.addEventListener('beforeunload', onBeforeUnload)
    try {
      const fresh = await request('/api/state')
      if (!fresh.engineering) throw Error('请先重启本地服务，再刷新工作台')
      state.value = fresh
      a.value = d.value.boms[0]?.id || ''
      b.value = d.value.boms[1]?.id || ''
      if (a.value) load(d.value.boms[0])
      else go(5)
    } catch (e) {
      failure.value = String(e)
    }
  })

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onGlobalKeydown)
    window.removeEventListener('beforeunload', onBeforeUnload)
    clearTimeout(timeout)
  })

  const currentRules = computed(() => effective(d.value, targetTag.value, items.value))
  const edges = computed(() =>
    links(
      focus.value,
      items.value,
      currentRules.value,
      idx.value,
      d.value.decisions,
      categoryRes.value,
    ),
  )
  const effects = computed(() =>
    impacts(
      base.value?.items || [],
      items.value,
      currentRules.value,
      idx.value,
      d.value.decisions,
      categoryRes.value,
    ),
  )
  const changes = computed(() => effects.value.changes)
  const changed = computed(() => changes.value.map((x) => x.c))
  const edgeList = computed(() => (tab.value === '变更影响' ? effects.value.out : edges.value))
  const picked = ref<Edge>()

  function evidence(e: Edge) {
    picked.value = e
    other.value = e.id
    memo.value = e.record?.note || ''
    verdict.value = e.record?.state || states[0]
    pop('搭配依据')
  }

  const match = (s: string, query = q.value) => s.toUpperCase().includes(query.trim().toUpperCase())
  const matching = (id: string, s = q.value) =>
    match(id + ' ' + mod(id) + ' ' + label(id) + ' ' + partCode(id), s)

  const display = computed(() =>
    items.value
      .map((id, i) => ({ id, i }))
      .filter(
        ({ id }) =>
          matching(id) &&
          (!group.value || mod(id) === group.value) &&
          (!planScope.value || relation(id) === planScope.value) &&
          (!only.value || changed.value.includes(partCode(id))),
      ),
  )
  const source = computed(() => items.value.map(partCode))
  const modules = computed(() => unique(items.value.map(mod)))
  const candidates = computed(() => {
    const choices =
      mode.value === 'add'
        ? [...idx.value.byId.keys()]
        : idx.value.byCode.get(partCode(target.value)) || []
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
  const limit = ref(100)
  const swapRules = computed(() =>
    applicable(partCode(target.value), items.value, currentRules.value, categoryRes.value).filter(
      (r) => !r.parts?.length || r.parts.includes(target.value),
    ),
  )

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
      arr.some((v, j) => i !== j && partCode(v) === partCode(id)) &&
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
    const n = planName.value.trim()
    if (d.value.plans.some((p) => p.name === n) && !confirm('确认覆盖同名方案？')) return
    if (
      await change('plan', {
        name: n,
        base: base.value,
        items: items.value,
        focus: focus.value,
        platformId: targetTag.value,
      })
    ) {
      dirty.value = false
      planName.value = n
      planPinned.value = true
      say('已保存到本机方案库')
    }
  }

  async function erasePlan(p: Plan) {
    if (confirm('删除方案 ' + p.name + '？')) await change('deletePlan', { name: p.name })
  }

  const exported = computed(() => items.value.join('\r\n'))
  const currentIds = computed(() =>
    items.value.map((x) => d.value.engineering.aliases?.['part:' + x] ?? x),
  )
  const warningCount = computed(
    () =>
      d.value.decisions.filter(
        (t) =>
          t.state === '已知不匹配' &&
          currentIds.value.includes(t.left) &&
          currentIds.value.includes(t.right),
      ).length,
  )
  const messages = (arr: string[], archive = false) =>
    notices(d.value, arr, targetTag.value, base.value?.id || '', archive)
  const warnings = computed(() => (state.value ? messages(items.value) : []))

  async function copy() {
    try {
      const latest = await request('/api/state')
      if (latest.rev !== d.value.rev) {
        state.value = latest
        ack.value = false
        error.value = '资料有更新，已刷新提醒。请重新核对后复制。'
        return
      }
    } catch {
      error.value = '未能核对最新复核事项，请检查本地服务。'
      return
    }
    if (warningCount.value || (warnings.value.length && !ack.value)) return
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

  const vehicles = computed(() => vehicleIndex(d.value.boms, d.value.parameters))
  const tableBoms = computed(() => {
    const index = vehicles.value
    const matcher = index.search(q.value)
    const ids = libraryIds.value ? new Set(libraryIds.value) : undefined
    return d.value.boms.filter(
      (r) =>
        (!ids || ids.has(r.id)) &&
        (libTag.value === '*' || libTag.value === vehicleTag(r.id)) &&
        linkMatches(paramStatus.value, index.parameters.has(r.id)) &&
        matcher(r.id, [example(r.id)?.title, tagName(vehicleTag(r.id))].join(' ')),
    )
  })
  const linkedParameters = computed(() =>
    tableBoms.value.map((b) => b.id).filter((id) => vehicles.value.parameters.has(id)),
  )
  function openRelated(i: number, ids?: string[]) {
    go(i)
    libraryIds.value = ids
  }

  const parts = computed(() =>
    [...idx.value.byId.keys()].filter(
      (x) =>
        (libTag.value === '*' || libTag.value === origin(x)) &&
        (versionFilter.value === '*' || (partVersions.value.get(x) ?? '') === versionFilter.value) &&
        (!only.value || checks.value.has(x)) &&
        (matching(x) || match(tagName(origin(x))) || checks.value.get(x)?.some((s) => match(s))) &&
        (!group.value || mod(x) === group.value),
    ),
  )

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
    const l = grouped(find(a.value)?.items || [], categoryRes.value),
      r = grouped(find(b.value)?.items || [], categoryRes.value)
    return unique([...l.keys(), ...r.keys()])
      .sort()
      .map((c) => {
        const x = l.get(c) || [],
          y = r.get(c) || []
        return { c, x, y, equal: [...x].sort().join('|') === [...y].sort().join('|') }
      })
      .filter((t) => (!only.value || !t.equal) && match([t.c, name(t.c), ...t.x, ...t.y].join(' ')))
  })

  const rows = computed(() => parse(form.value.raw, dict.value))
  const previous = computed(() => find(form.value.id))
  const activePartSet = computed(() => new Set(idx.value.byId.keys()))
  const importStep = ref<1 | 2 | 3>(1)
  const defaultPartVersion = ref<DefaultPartVersion>('A')
  const partVersionOverrides = ref<Record<string, string>>({})
  const partPlatformOverrides = ref<Record<string, string>>({})
  const partCategoryOverrides = ref<Record<string, string>>({})
  const reviewedKeys = ref<Record<number, string>>({})
  const guideLines = ref<GuideLine[]>([])
  let nextGuideKey = 1
  let syncingFromGuide = false

  function syncRawFromGuide(lines: GuideLine[]) {
    syncingFromGuide = true
    try {
      guideLines.value = lines
      form.value.raw = linesToRaw(lines)
    } finally {
      syncingFromGuide = false
    }
  }

  function resetImportGuide() {
    importStep.value = 1
    defaultPartVersion.value = 'A'
    partVersionOverrides.value = {}
    partPlatformOverrides.value = {}
    partCategoryOverrides.value = {}
    reviewedKeys.value = {}
    guideLines.value = []
    review.value = false
  }

  watch(
    () => form.value.raw,
    (raw) => {
      if (syncingFromGuide) return
      guideLines.value = syncLinesFromRaw(raw, () => nextGuideKey++)
      reviewedKeys.value = {}
      if (!guideLines.value.length) importStep.value = 1
      else if (importStep.value === 3) importStep.value = 2
    },
    { immediate: true, flush: 'sync' },
  )

  const vehicleIdError = computed(() =>
    validateVehicleId(form.value.id, d.value.boms, d.value.parameters),
  )

  const guideAnalysis = computed(() =>
    analyzeGuideLines({
      lines: guideLines.value,
      dict: dict.value,
      activeParts: activePartSet.value,
      partVersions: partVersions.value,
      partCategories: partCategories.value,
      aliases: d.value.engineering?.aliases ?? {},
      previousItems: new Set(previous.value?.items ?? []),
      originFn: (id) => origin(id),
      autoPlatformFn: (id) => platforms.value.auto(id),
      defaultPartVersion: defaultPartVersion.value,
      partVersionOverrides: partVersionOverrides.value,
      partPlatformOverrides: partPlatformOverrides.value,
      partCategoryOverrides: partCategoryOverrides.value,
      reviewedKeys: reviewedKeys.value,
    }),
  )
  const guideRows = computed(() => guideAnalysis.value.rows)
  const guideSummary = computed(() => guideAnalysis.value.summary)

  const delta = computed(() => {
    const mergedCats = new Map(partCategories.value)
    for (const [partId, catCode] of Object.entries(partCategoryOverrides.value)) {
      if (catCode && !autoCategoryCode(partId, categoryRes.value)) mergedCats.set(partId, catCode)
      else if (catCode === '') mergedCats.delete(partId)
    }
    return diff(
      previous.value?.items || [],
      guideRows.value.filter((x) => !x.invalid && !x.aliasTarget).map((x) => x.id),
      categoryResolver(d.value.dict, mergedCats),
    )
  })
  const review = ref(false)
  watch(
    [() => form.value.id, () => form.value.version, () => form.value.modelId, importTag],
    () => {
      review.value = false
      if (importStep.value === 3) importStep.value = guideLines.value.length ? 2 : 1
    },
  )

  function setDefaultPartVersion(v: DefaultPartVersion) {
    defaultPartVersion.value = v
    const next: Record<string, string> = {}
    for (const [k, val] of Object.entries(partVersionOverrides.value)) {
      if (activePartSet.value.has(k) && !partVersions.value.get(k)) next[k] = val
    }
    partVersionOverrides.value = next
  }

  function setPartVersionOverride(partId: string, v: string) {
    const next = { ...partVersionOverrides.value }
    const isNew = !activePartSet.value.has(partId) && !partVersions.value.get(partId)
    if (!v || (isNew && v === defaultPartVersion.value)) delete next[partId]
    else next[partId] = v
    partVersionOverrides.value = next
  }

  function setPartPlatformOverride(partId: string, platformId: string) {
    const next = { ...partPlatformOverrides.value }
    if (platformId === '__default__') delete next[partId]
    else next[partId] = platformId
    partPlatformOverrides.value = next
  }

  function setPartCategoryOverride(partId: string, catCode: string) {
    const next = { ...partCategoryOverrides.value }
    const existing = partCategories.value.get(partId) ?? ''
    if (catCode === existing) delete next[partId]
    else next[partId] = catCode
    partCategoryOverrides.value = next
  }

  function updateGuideLine(key: number, text: string) {
    const nextLines = guideLines.value.map((l) => (l.key === key ? { ...l, text } : l))
    if (reviewedKeys.value[key]) {
      const nextReviewed = { ...reviewedKeys.value }
      delete nextReviewed[key]
      reviewedKeys.value = nextReviewed
    }
    syncRawFromGuide(nextLines)
    if (importStep.value === 3) importStep.value = 2
  }

  function removeGuideLine(key: number) {
    const nextLines = guideLines.value.filter((l) => l.key !== key)
    if (reviewedKeys.value[key]) {
      const nextReviewed = { ...reviewedKeys.value }
      delete nextReviewed[key]
      reviewedKeys.value = nextReviewed
    }
    syncRawFromGuide(nextLines)
    if (!nextLines.length) importStep.value = 1
    else if (importStep.value === 3) importStep.value = 2
  }

  function applyAllQuickFixes() {
    const byKey = new Map(guideRows.value.map((r) => [r.key, r]))
    const nextLines: GuideLine[] = []
    for (const line of guideLines.value) {
      const info = byKey.get(line.key)
      if (!info) continue
      if (info.likelyHeader || info.empty) continue
      if (info.aliasTarget) nextLines.push({ ...line, text: info.aliasTarget })
      else if (info.suggestedId) nextLines.push({ ...line, text: info.suggestedId })
      else nextLines.push(line)
    }
    reviewedKeys.value = {}
    syncRawFromGuide(nextLines)
    if (!nextLines.length) importStep.value = 1
    else if (importStep.value === 3) importStep.value = 2
  }

  function fillUnlabeledPlatformsWithMachine() {
    const targetPlatform = importTag.value || (previous.value ? vehicleTag(form.value.id) : '')
    if (!targetPlatform) return
    const next = { ...partPlatformOverrides.value }
    for (const r of guideRows.value) {
      if (r.needsPlatform) next[r.id] = targetPlatform
    }
    partPlatformOverrides.value = next
  }

  function toggleReviewed(key: number) {
    const row = guideRows.value.find((r) => r.key === key)
    const next = { ...reviewedKeys.value }
    if (!row || row.status !== 'review' || next[key] === row.reviewSignature) delete next[key]
    else next[key] = row.reviewSignature
    reviewedKeys.value = next
  }

  function confirmAllReviewRows() {
    const next = { ...reviewedKeys.value }
    for (const r of guideRows.value) {
      if (r.status === 'review') next[r.key] = r.reviewSignature
    }
    reviewedKeys.value = next
  }

  function goImportStep(step: 1 | 2 | 3) {
    if (step === 1) {
      importStep.value = 1
      review.value = false
      return
    }
    if (!guideRows.value.length) return
    if (step === 2) {
      importStep.value = 2
      review.value = false
      return
    }
    if (
      !form.value.id ||
      !form.value.version ||
      vehicleIdError.value ||
      guideRows.value.length > 500 ||
      guideSummary.value.errorCount > 0
    )
      return
    importStep.value = 3
    review.value = true
  }

  async function submit() {
    if (importStep.value < 3) {
      goImportStep(importStep.value === 1 ? 2 : 3)
      return
    }
    const f = form.value
    if (
      !f.id ||
      !f.version ||
      vehicleIdError.value ||
      !guideRows.value.length ||
      guideRows.value.length > 500 ||
      guideSummary.value.errorCount > 0
    )
      return
    if (
      vehicleTag(f.id) &&
      importTag.value &&
      vehicleTag(f.id) !== importTag.value &&
      !confirm('将同步修改整机参数与清单的所属平台，确认继续？')
    )
      return
    if (previous.value && !confirm('替换整机 ' + f.id + ' 当前的全部清单？请确认没有漏选行。'))
      return
    const isUpdate = !!previous.value
    const newPartsCount = guideSummary.value.newCount
    const payload = buildImportPayload({
      id: f.id,
      platformId: importTag.value,
      modelId: f.modelId,
      version: f.version,
      rows: guideRows.value,
      defaultPartVersion: defaultPartVersion.value,
      partVersionOverrides: partVersionOverrides.value,
      partPlatformOverrides: partPlatformOverrides.value,
      partCategoryOverrides: partCategoryOverrides.value,
    })
    if (await change('import', payload)) {
      const id = f.id
      form.value = { id: '', version: '', raw: '', modelId: null }
      resetImportGuide()
      a.value = id
      if (!b.value) b.value = d.value.boms.find((x) => x.id !== id)?.id || ''
      go(1)
      q.value = id
      say(
        newPartsCount
          ? `${isUpdate ? '已更新整机清单' : '已新增整机配置'}，并初始化 ${newPartsCount} 个新总成版本`
          : '已更新整机资源库',
      )
    }
  }

  async function saveCategory(payload: {
    original?: string
    code: string
    name: string
    module: string
    groupName?: string
    note?: string
    extraCodes?: string[]
    exactIds?: string[]
  }) {
    if (await change('saveCategory', payload, true)) {
      say(
        payload.original
          ? '已更新库内总成分类 ' + payload.code
          : '已新增库内总成分类 ' + payload.code,
      )
      return true
    }
    return false
  }
  async function deleteCategory(catCode: string) {
    if (await change('deleteCategory', { code: catCode }, true)) {
      const next: Record<string, string> = {}
      for (const [k, v] of Object.entries(partCategoryOverrides.value)) {
        if (v !== catCode) next[k] = v
      }
      partCategoryOverrides.value = next
      say('已删除库内总成分类 ' + catCode)
      return true
    }
    return false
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
          (idx.value.byId.get(picked.value.source) || []).filter((b) =>
            b.items.includes(other.value),
          ),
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
    bundles(focus.value, items.value, currentRules.value, idx.value, categoryRes.value)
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
  const paths = computed(() => followPaths(changed.value, source.value, currentRules.value))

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
          match(
            r.id + ' ' + (example(r.id)?.title || '') + ' ' + tagName(vehicleTag(r.id)),
            key.value,
          ),
      ),
    ),
  )

  watch([page, base, targetTag], () => (planScope.value = ''))
  watch([libTag, q, group, page, only, versionFilter, paramStatus, libraryIds], () => {
    size.value = 60
    selectedRows.value = []
  })
  watch(
    () => form.value.id,
    (id, old) => {
      if (!id || find(id) || find(old) || vehicleTag(id) || vehicleTag(old))
        importTag.value = vehicleTag(id)
      const nextParent = vehicles.value.parameters.get(id)?.id ?? null
      const prevParent = vehicles.value.parameters.get(old)?.id ?? null
      if (!id || nextParent !== null || prevParent !== null || find(id) || find(old))
        form.value.modelId = nextParent
    },
  )
  watch(importTag, () => (review.value = false))
  watch([sourceScope, key], () => (limit.value = 100))

  const panelMode = ref(readPanelMode())
  function setPanelMode(m: PanelMode) {
    panelMode.value = m
    if (!persistPanelMode(m)) say('浏览器无法保存三维总成显示设置，本次切换仍然有效。')
  }

  watch(
    () => state.value?.rev,
    () => {
      if (base.value && !planPinned.value)
        targetTag.value = vehicleTag(
          d.value.engineering.aliases?.['vehicle:' + base.value.id] ?? base.value.id,
        )
    },
  )
  watch([items, targetTag, warnings], () => (ack.value = false))

  function preview(id: string, i: number) {
    const arr = items.value.slice()
    if (i < 0) arr.push(id)
    else arr[i] = id
    return arr
  }
  const partial = computed(() =>
    items.value.map(
      (id) =>
        set.value?.eligible.find((r) => checked.value.includes(r.c) && r.from[0] === id)?.to[0] ||
        id,
    ),
  )
  function candidateChecks(id: string, arr: string[]) {
    return applicable(
      partCode(id),
      arr,
      effective(d.value, targetTag.value, arr),
      categoryRes.value,
    )
      .filter((r) => r.ruleId && (!r.parts?.length || r.parts.includes(id)))
      .map((r) => r.kind + ' · ' + r.check)
  }

  function enter(i: number, id: string) {
    if (i === 7 && page.value === 7 && parameterPanel.value?.inspectVehicle(id)) {
      pop()
      return
    }
    go(i)
    if (i === 7 && vehicles.value.parameters.has(id)) libraryIds.value = [id]
    entry.value = id
  }
  async function engSave(action: string, p: unknown) {
    const ok = await change('eng:' + action, p, true)
    if (ok) say('已保存')
    else alert(error.value)
    return ok
  }
  async function sync() {
    try {
      state.value = await request('/api/state')
    } catch {
      error.value = '数据已保存，请刷新工作台'
    }
  }
  function show(id: string, act = 'bom', otherId = '') {
    const x = find(id)
    if (act === 'compare' && x && find(otherId)) {
      a.value = id
      b.value = otherId
      go(3)
    } else if (x && act === 'plan') load(x)
    else if (x) inspect(x)
    else if (
      act === 'import' ||
      d.value.parameters.some((m) => (m.codes ?? []).includes(id) || m.data.name === id)
    ) {
      if (form.value.raw && !confirm('清单导入有未保存内容，确认切换？')) return
      const parent = d.value.parameters.find((m) => (m.codes ?? []).includes(id) || m.data.name === id)
      resetImportGuide()
      form.value = { id, version: '', raw: '', modelId: parent?.id ?? null }
      const parentPlatform = parent?.data.platform
        ? d.value.platforms.find((t) => t.name === parent.data.platform)?.id || ''
        : ''
      importTag.value = vehicleTag(id) || parentPlatform
      go(5)
    } else say('当前在产库没有此编码')
  }

  return {
    state,
    d,
    dict,
    idx,
    checks,
    partVersions,
    partCategories,
    partCode,
    versionFilter,
    name,
    label,
    mod,
    page,
    dialog,
    toast,
    failure,
    busy,
    mobile,
    error,
    q,
    key,
    group,
    tab,
    only,
    size,
    base,
    items,
    focus,
    planName,
    dirty,
    undo,
    a,
    b,
    target,
    part,
    other,
    memo,
    verdict,
    history,
    detail,
    rule,
    form,
    modelAssign,
    modelAssignCodes,
    beginBindModel,
    bindModel,
    editing,
    planScope,
    libraryIds,
    paramStatus,
    parameterVisit,
    parameterPanel,
    entry,
    ack,
    modalEl,
    say,
    pop,
    openResource,
    saveResource,
    go,
    openLibrary,
    select,
    pin,
    example,
    examples,
    openExample,
    load,
    edges,
    effects,
    changes,
    changed,
    edgeList,
    picked,
    evidence,
    match,
    display,
    source,
    modules,
    candidates,
    rowIndex,
    limit,
    swapRules,
    replace,
    apply,
    rollback,
    swapLinked,
    save,
    erasePlan,
    exported,
    warningCount,
    messages,
    warnings,
    copy,
    vehicles,
    tableBoms,
    linkedParameters,
    openRelated,
    parts,
    allChecked,
    selectShown,
    draftChecks,
    editChecks,
    saveChecks,
    view,
    inspect,
    retire,
    comp,
    rows,
    previous,
    delta,
    review,
    submit,
    importStep,
    defaultPartVersion,
    partVersionOverrides,
    partPlatformOverrides,
    partCategoryOverrides,
    reviewedKeys,
    vehicleIdError,
    guideRows,
    guideSummary,
    setDefaultPartVersion,
    setPartVersionOverride,
    setPartPlatformOverride,
    setPartCategoryOverride,
    updateGuideLine,
    removeGuideLine,
    applyAllQuickFixes,
    fillUnlabeledPlatformsWithMachine,
    toggleReviewed,
    confirmAllReviewRows,
    goImportStep,
    saveCategory,
    deleteCategory,
    categoryRes,
    partAutoMatch,
    editRule,
    addRule,
    decide,
    supporting,
    archived,
    filteredRules,
    options,
    matched,
    pos,
    set,
    checked,
    paths,
    chooseSet,
    showSet,
    applySet,
    refsForPart,
    referenceList,
    panelMode,
    setPanelMode,
    preview,
    partial,
    candidateChecks,
    enter,
    engSave,
    sync,
    show,
    ...ps,
    platforms,
  }
}

export type Workbench = ReturnType<typeof createWorkbench>
export const WORKBENCH_KEY: InjectionKey<Workbench> = Symbol('workbench')

export function provideWorkbench() {
  const wb = createWorkbench()
  provide(WORKBENCH_KEY, wb)
  return wb
}

export function useWorkbench() {
  const wb = inject(WORKBENCH_KEY)
  if (!wb) throw Error('Workbench context missing')
  return wb
}
