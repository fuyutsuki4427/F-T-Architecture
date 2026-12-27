import { computed, ref, type ComputedRef, type Ref } from 'vue'
import { platformIndex, tagKey } from '../../server/platforms.ts'
import type { Platform } from '../../server/platforms.ts'
import { unique, type Bom, type State, type indexBoms } from '../../server/domain.ts'

type BomIndex = ReturnType<typeof indexBoms>

export function usePlatformState(deps: {
  d: ComputedRef<State>
  idx: ComputedRef<BomIndex>
  base: Ref<Bom | undefined>
  items: Ref<string[]>
  form: Ref<{ id: string; version: string; raw: string }>
  dirty: Ref<boolean>
  planPinned: Ref<boolean>
  change: (action: string, payload: unknown, keep?: boolean) => Promise<boolean>
  pop: (s?: string) => void
  say: (s: string) => void
}) {
  const { d, idx, base, items, form, dirty, planPinned, change, pop, say } = deps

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

  return {
    platforms,
    targetTag,
    importTag,
    sourceScope,
    libTag,
    refTag,
    editTag,
    assignment,
    assignType,
    assignKeys,
    selectedRows,
    tagName,
    vehicleTag,
    origin,
    relation,
    sameCount,
    uses,
    orderRefs,
    ordered,
    platformStats,
    totals,
    openEditor,
    saveTag,
    inlineCreate,
    beginBind,
    bindTags,
    editTarget,
    useTarget,
  }
}
