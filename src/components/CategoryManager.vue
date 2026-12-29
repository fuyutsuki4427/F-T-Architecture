<script setup lang="ts">
import { computed, ref } from 'vue'
import { Pencil, Plus, Trash2, Check, X } from 'lucide-vue-next'
import { categoryCode, unique, type Category } from '../../server/domain.ts'
import { useWorkbench } from '../workbench/useWorkbench.ts'

const { d, busy, partCategories, match, saveCategory, deleteCategory } = useWorkbench()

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
})

const modules = computed(() => unique(d.value.dict.map((c) => c.module)).sort((a, b) => a.localeCompare(b, 'zh-CN')))

const filtered = computed(() =>
  d.value.dict.filter(
    (c) =>
      (!moduleFilter.value || c.module === moduleFilter.value) &&
      match([c.code, c.name, c.module, c.groupName, c.note].join(' '), search.value),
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
  const catMap = partCategories.value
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

const codeProblem = computed(() => {
  const c = draft.value.code
  if (!c) return '请输入 3 位数字代号（000～999）'
  if (!/^\d{3}$/.test(c)) return '必须严格遵守 3 位数字编号规则（000～999）'
  if (mode.value === 'add' && d.value.dict.some((item) => item.code === c))
    return `代号 ${c} 已存在，请直接修改原分类或换用其他 3 位代号`
  return ''
})

const canSave = computed(
  () =>
    !busy.value &&
    !codeProblem.value &&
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
      编号规则不变：库内总成分类代号固定为 <b>3 位数字（000～999）</b>，对应标准图号第 5–7 位。当前共
      <b>{{ d.dict.length }}</b> 个总成分类，支持自定义新增、修改名称/模块/说明，或删除未被引用的分类。
    </p>

    <div class="cat-toolbar">
      <input
        v-model="search"
        class="cat-search"
        placeholder="搜索 3 位代号、总成名称、模块或说明"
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
            <th style="width: 110px">模块</th>
            <th style="width: 66px">代号</th>
            <th>总成名称与说明</th>
            <th style="width: 150px">引用状态</th>
            <th style="width: 120px">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in filtered" :key="c.code">
            <td>{{ c.module }}</td>
            <td class="mono">{{ c.code }}</td>
            <td>
              {{ c.name }}
              <small v-if="c.groupName || c.note">
                {{ [c.groupName, c.note].filter(Boolean).join(' · ') }}
              </small>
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
