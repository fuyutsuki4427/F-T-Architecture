<script setup lang="ts">
import { computed, ref } from 'vue'
import { Pencil, Plus, Trash2, Check, X } from 'lucide-vue-next'
import { categoryCode, unique, valid, type Category } from '../../server/domain.ts'
import { useWorkbench } from '../workbench/useWorkbench.ts'

const { d, busy, categoryRes, match, saveCategory, deleteCategory } = useWorkbench()

const search = ref('')
const moduleFilter = ref('')
const mode = ref<'idle' | 'add' | 'edit'>('idle')
const draft = ref({
  original: '',
  code: '',
  name: '',
  module: '',
  groupName: '',
  note: '',
  extraCodesText: '',
  exactIdsText: '',
})

const splitTokens = (raw: string) =>
  raw
    .split(/[\s,，;；、]+/)
    .map((s) => s.trim())
    .filter(Boolean)

const modules = computed(() => unique(d.value.dict.map((c) => c.module)).sort((a, b) => a.localeCompare(b, 'zh-CN')))

const filtered = computed(() =>
  d.value.dict.filter(
    (c) =>
      (!moduleFilter.value || c.module === moduleFilter.value) &&
      match(
        [
          c.code,
          ...(c.extraCodes ?? []),
          ...(c.exactIds ?? []),
          c.name,
          c.module,
          c.groupName,
          c.note,
        ].join(' '),
        search.value,
      ),
  ),
)

const usageMap = computed(() => {
  const map = new Map<
    string,
    { boms: number; manual: number; rules: number; eng: number; reason: string }
  >()
  const ensure = (code: string) => {
    let entry = map.get(code)
    if (!entry) {
      entry = { boms: 0, manual: 0, rules: 0, eng: 0, reason: '' }
      map.set(code, entry)
    }
    return entry
  }
  const catMap = categoryRes.value
  for (const bom of d.value.boms) {
    const seen = new Set<string>()
    for (const item of bom.items) {
      const c = categoryCode(item, catMap)
      if (c && !seen.has(c)) {
        seen.add(c)
        ensure(c).boms++
      }
    }
  }
  for (const r of d.value.partCategories ?? []) {
    if (r.code) ensure(r.code).manual++
  }
  for (const r of d.value.rules) {
    ensure(r.a).rules++
    ensure(r.b).rules++
  }
  const eng = d.value.engineering
  for (const r of eng.rules) {
    ensure(r.a).eng++
    ensure(r.b).eng++
  }
  for (const port of eng.ports) {
    if (port.target) ensure(port.target).eng++
  }
  for (const c of eng.cases) {
    for (const cls of c.classes) ensure(cls).eng++
  }
  for (const r of d.value.decisions) {
    for (const partId of [r.left, r.right]) {
      const c = categoryCode(partId, catMap)
      if (c) ensure(c).eng++
    }
  }
  for (const a of eng.alerts) {
    if (a.closed) continue
    const seen = new Set<string>()
    for (const partId of a.parts) {
      const c = categoryCode(partId, catMap)
      if (c && !seen.has(c)) {
        seen.add(c)
        ensure(c).eng++
      }
    }
  }
  for (const entry of map.values()) {
    const parts: string[] = []
    if (entry.boms) parts.push(`${entry.boms} 台整机`)
    if (entry.manual) parts.push(`${entry.manual} 项手动指定`)
    if (entry.rules) parts.push(`${entry.rules} 条规则`)
    if (entry.eng) parts.push(`${entry.eng} 项工程档案`)
    entry.reason = parts.join(' · ')
  }
  return map
})

const parsedExtraCodes = computed(() => unique(splitTokens(draft.value.extraCodesText)))
const parsedExactIds = computed(() => unique(splitTokens(draft.value.exactIdsText)))

const codeProblem = computed(() => {
  const c = draft.value.code
  if (!c) return '请输入 3 位数字代号（000～999）'
  if (!/^\d{3}$/.test(c)) return '必须严格遵守 3 位数字编号规则（000～999）'
  if (mode.value === 'add') {
    if (d.value.dict.some((item) => item.code === c))
      return `代号 ${c} 已存在，请直接修改原分类或换用其他 3 位代号`
    const owner = d.value.dict.find((item) => item.extraCodes?.includes(c))
    if (owner)
      return `代号 ${c} 已作为附加分类号归属「${owner.code} · ${owner.name}」，请先从该分类移除`
  }
  return ''
})

const extraCodesProblem = computed(() => {
  const list = parsedExtraCodes.value
  if (list.length > 50) return '单个分类最多配置 50 个附加分类号'
  const selfCode = mode.value === 'edit' ? draft.value.original : draft.value.code
  for (const item of list) {
    if (!/^\d{3}$/.test(item)) return `附加分类号「${item}」必须为 3 位数字（000～999）`
    if (item === selfCode) return `附加分类号 ${item} 不能与当前主分类代号重复`
    const owner = d.value.dict.find(
      (c) => c.code !== selfCode && (c.code === item || c.extraCodes?.includes(item)),
    )
    if (owner) return `附加分类号 ${item} 已被「${owner.code} · ${owner.name}」占用`
  }
  return ''
})

const exactIdsProblem = computed(() => {
  const list = parsedExactIds.value
  if (list.length > 200) return '单个分类最多配置 200 个精确图号'
  const selfCode = mode.value === 'edit' ? draft.value.original : draft.value.code
  for (const item of list) {
    if (!valid(item))
      return `精确图号「${item}」格式有误（仅支持英文、数字、点、下划线和短横线，最长 80 位）`
    const owner = d.value.dict.find((c) => c.code !== selfCode && c.exactIds?.includes(item))
    if (owner) return `精确图号 ${item} 已归属「${owner.code} · ${owner.name}」，请先从原分类移除`
  }
  return ''
})

const canSave = computed(
  () =>
    !busy.value &&
    !codeProblem.value &&
    !extraCodesProblem.value &&
    !exactIdsProblem.value &&
    !!draft.value.name.trim() &&
    !!draft.value.module.trim(),
)

function startAdd() {
  mode.value = 'add'
  draft.value = {
    original: '',
    code: '',
    name: '',
    module: moduleFilter.value || '',
    groupName: '',
    note: '',
    extraCodesText: '',
    exactIdsText: '',
  }
}

function startEdit(c: Category) {
  mode.value = 'edit'
  draft.value = {
    original: c.code,
    code: c.code,
    name: c.name,
    module: c.module,
    groupName: c.groupName || '',
    note: c.note || '',
    extraCodesText: (c.extraCodes ?? []).join(' '),
    exactIdsText: (c.exactIds ?? []).join('\n'),
  }
}

function cancelEdit() {
  mode.value = 'idle'
}

async function submitDraft() {
  if (!canSave.value) return
  const ok = await saveCategory({
    ...(mode.value === 'edit' ? { original: draft.value.original } : {}),
    code: draft.value.code,
    name: draft.value.name,
    module: draft.value.module,
    groupName: draft.value.groupName,
    note: draft.value.note,
    extraCodes: parsedExtraCodes.value,
    exactIds: parsedExactIds.value,
  })
  if (ok) mode.value = 'idle'
}

async function removeCategory(c: Category) {
  if (usageMap.value.get(c.code)?.reason) return
  if (!confirm(`确认从总成分类库中删除「${c.code} · ${c.name}」？`)) return
  if (mode.value === 'edit' && draft.value.original === c.code) mode.value = 'idle'
  await deleteCategory(c.code)
}
</script>

<template>
  <div class="cat-manager">
    <p class="cat-rule-note">
      每个一级部件（总成）以 1 个 <b>3 位数字（000～999）</b>为主分类代号；兼容历史多号场景，支持为同一总成配置
      <b>多个附加 3 位分类号</b>，也支持配置<b>精确命中的异型总成图号</b>（如
      <code>FT250.49.001</code>，完全命中即直接收纳到该总成）。当前共
      <b>{{ d.dict.length }}</b> 个总成分类。
    </p>

    <div class="cat-toolbar">
      <input
        v-model="search"
        class="cat-search"
        placeholder="搜索主代号、附加号、精确图号、总成名称、模块或说明"
        aria-label="搜索总成分类"
      />
      <select v-model="moduleFilter" aria-label="按模块筛选">
        <option value="">全部模块</option>
        <option v-for="m in modules" :key="m" :value="m">{{ m }}</option>
      </select>
      <button type="button" class="primary" :disabled="busy" @click="startAdd">
        <Plus />新增库内总成
      </button>
    </div>

    <div v-if="mode !== 'idle'" class="cat-editor-box">
      <div class="cat-editor-head">
        <strong>{{ mode === 'add' ? '新增总成分类（遵循 3 位数字编号规则）' : '修改总成分类 · ' + draft.code }}</strong>
        <button type="button" class="icon" aria-label="取消编辑" @click="cancelEdit"><X /></button>
      </div>
      <div class="cat-form-grid">
        <label>
          3 位分类代号
          <input
            v-model.trim="draft.code"
            class="mono"
            maxlength="3"
            inputmode="numeric"
            spellcheck="false"
            :disabled="mode === 'edit' || busy"
            placeholder="例如 888"
          />
          <small v-if="mode === 'edit'">编号规则固定，修改时保持原 3 位代号不变</small>
          <small v-else-if="codeProblem" class="red">{{ codeProblem }}</small>
          <small v-else class="green-text">可用 3 位代号</small>
        </label>
        <label>
          总成名称
          <input
            v-model.trim="draft.name"
            maxlength="80"
            :disabled="busy"
            placeholder="例如 电液挂接总成"
          />
        </label>
        <label>
          所属模块
          <input
            v-model.trim="draft.module"
            list="cat-module-options"
            maxlength="40"
            :disabled="busy"
            placeholder="选择或输入模块"
          />
          <datalist id="cat-module-options">
            <option v-for="m in modules" :key="m" :value="m" />
          </datalist>
        </label>
        <label>
          分组名称（选填）
          <input v-model.trim="draft.groupName" maxlength="40" :disabled="busy" placeholder="选填" />
        </label>
        <label class="cat-span-2">
          附加分类号（选填 · 同一总成允许多个 3 位分类号）
          <input
            v-model="draft.extraCodesText"
            class="mono"
            spellcheck="false"
            :disabled="busy"
            placeholder="例如 965 966（空格或逗号分隔，均为 3 位数字）"
          />
          <small v-if="extraCodesProblem" class="red">{{ extraCodesProblem }}</small>
          <small v-else-if="parsedExtraCodes.length" class="green-text">
            命中以下第 5–7 位分类号时自动归入 {{ draft.code || '当前分类' }}：{{
              parsedExtraCodes.join('、')
            }}
          </small>
          <small v-else class="muted">留空表示仅按主分类代号识别</small>
        </label>
        <label class="cat-span-2">
          精确命中总成图号（选填 · 历史异型图号完全匹配）
          <textarea
            v-model="draft.exactIdsText"
            class="mono cat-exact-input"
            rows="2"
            spellcheck="false"
            :disabled="busy"
            placeholder="例如 FT250.49.001（每行一个，或用逗号/空格分隔；完全命中该图号时直接收纳到该总成）"
          ></textarea>
          <small v-if="exactIdsProblem" class="red">{{ exactIdsProblem }}</small>
          <small v-else-if="parsedExactIds.length" class="green-text">
            已配置 {{ parsedExactIds.length }} 个精确图号（优先级高于第 5–7 位提取，且免报格式待核）
          </small>
          <small v-else class="muted">适用于不符合常规 14 位编号规则的少数历史总成图号</small>
        </label>
        <label class="cat-span-2">
          备注说明（选填）
          <input v-model.trim="draft.note" maxlength="200" :disabled="busy" placeholder="选填" />
        </label>
      </div>
      <div class="cat-editor-actions">
        <button type="button" :disabled="busy" @click="cancelEdit">取消</button>
        <button type="button" class="primary" :disabled="!canSave" @click="submitDraft">
          <Check />{{ mode === 'add' ? '确认新增' : '保存修改' }}
        </button>
      </div>
    </div>

    <div class="scroll cat-table-wrap">
      <table>
        <thead>
          <tr>
            <th style="width: 108px">模块</th>
            <th style="width: 112px">分类代号</th>
            <th>总成名称与匹配规则</th>
            <th style="width: 150px">引用状态</th>
            <th style="width: 120px">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in filtered" :key="c.code">
            <td>{{ c.module }}</td>
            <td class="mono">
              <div>{{ c.code }}</div>
              <div v-if="c.extraCodes?.length" class="cat-chip-list">
                <span
                  v-for="ec in c.extraCodes"
                  :key="ec"
                  class="tag grey cat-chip"
                  title="附加分类号"
                >
                  +{{ ec }}
                </span>
              </div>
            </td>
            <td>
              {{ c.name }}
              <small v-if="c.groupName || c.note">
                {{ [c.groupName, c.note].filter(Boolean).join(' · ') }}
              </small>
              <div v-if="c.exactIds?.length" class="cat-exact-list">
                <span class="cat-exact-label">精确图号</span>
                <span
                  v-for="eid in c.exactIds.slice(0, 6)"
                  :key="eid"
                  class="tag green mono cat-chip"
                >
                  {{ eid }}
                </span>
                <span v-if="c.exactIds.length > 6" class="muted">
                  等共 {{ c.exactIds.length }} 个
                </span>
              </div>
            </td>
            <td>
              <span v-if="usageMap.get(c.code)?.reason" class="tag grey">
                {{ usageMap.get(c.code)?.reason }}
              </span>
              <span v-else class="muted">未引用</span>
            </td>
            <td>
              <div class="cat-row-ops">
                <button type="button" class="compact" :disabled="busy" @click="startEdit(c)">
                  <Pencil />修改
                </button>
                <button
                  type="button"
                  class="icon danger-icon"
                  :disabled="busy || !!usageMap.get(c.code)?.reason"
                  :title="
                    usageMap.get(c.code)?.reason
                      ? '已被引用（' + usageMap.get(c.code)?.reason + '），不可删除'
                      : '删除该分类'
                  "
                  :aria-label="'删除分类 ' + c.code"
                  @click="removeCategory(c)"
                >
                  <Trash2 />
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="!filtered.length" class="empty">没有匹配的总成分类</div>
    </div>
  </div>
</template>
