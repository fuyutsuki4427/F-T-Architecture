<script setup lang="ts">
import { computed, ref } from 'vue'
import { ShieldCheck, ArrowRight } from 'lucide-vue-next'
import {
  categoryCode,
  categoryResolver,
  code,
  currentVersion,
  diff,
  matchAutoCategory,
  parse,
  valid,
  versions,
} from '../server/domain.ts'
import type { Bom, State } from '../server/domain.ts'
import type { platformIndex } from '../server/platforms.ts'

const p = defineProps<{
  resource: Bom | string
  state: State
  platforms: ReturnType<typeof platformIndex>
  busy: boolean
}>()
const emit = defineEmits<{
  cancel: []
  save: [
    payload: {
      original: string
      id: string
      platformId: string
      modelId?: number | null
      version: string
      items: string[]
      affected: number
      confirmed: string
      categoryCode?: string
    },
  ]
}>()
const vehicle = typeof p.resource === 'string' ? null : p.resource
const original = typeof p.resource === 'string' ? p.resource : p.resource.id
const oldTag = vehicle ? p.platforms.vehicle(original) : (p.platforms.overrides.get(original) ?? 'auto')
const oldModelId = vehicle
  ? (p.state.parameters.find((m) => (m.codes ?? []).includes(original))?.id ?? null)
  : null
const id = ref(original),
  platformId = ref(oldTag),
  modelId = ref<number | null>(oldModelId)
const modelTitle = (mid: number | null) =>
  mid ? (p.state.parameters.find((m) => m.id === mid)?.data.name ?? '已删除机型') : '未归属机型'
const oldVersion = currentVersion(
  vehicle ? vehicle.version : (p.state.partVersions.find((r) => r.id === original)?.version ?? ''),
)
const oldCategory = vehicle
  ? ''
  : (p.state.partCategories?.find((r) => r.id === original)?.code ?? '')
const version = ref(oldVersion)
const manualCategory = ref(oldCategory)
const raw = ref(vehicle?.items.join('\n') || '')
const review = ref(false),
  acknowledged = ref(false),
  typed = ref('')
const renamed = computed(() => id.value !== original)
const dict = computed(() => new Map(p.state.dict.map((c) => [c.code, c])))
const catMap = computed(() => categoryResolver(p.state.dict, p.state.partCategories))
const dictGroups = computed(() => {
  const byModule = new Map<string, typeof p.state.dict>()
  for (const c of p.state.dict) {
    const arr = byModule.get(c.module) ?? []
    arr.push(c)
    byModule.set(c.module, arr)
  }
  return [...byModule.entries()].sort((a, b) => a[0].localeCompare(b[0], 'zh-CN'))
})
const autoMatch = computed(() => matchAutoCategory(id.value, catMap.value))
const autoRecognized = computed(() => !!autoMatch.value)
const effectiveNewCategory = computed(() =>
  autoMatch.value ? autoMatch.value.code : manualCategory.value || code(id.value),
)
const effectiveOldCategory = computed(() => categoryCode(original, catMap.value))
const categoryChanged = computed(
  () => !vehicle && (autoRecognized.value ? '' : manualCategory.value) !== oldCategory,
)
const rows = computed(() => parse(raw.value, dict.value, catMap.value))
const items = computed(() => rows.value.map((r) => r.id))
const flags = computed(() => rows.value.filter((r) => r.flags.length))
const changes = computed(() => diff(vehicle?.items || [], items.value, catMap.value))
const refs = computed(() =>
  vehicle ? [vehicle] : p.state.boms.filter((b) => b.items.includes(original)),
)
const occurrence = computed(() =>
  refs.value.reduce((n, b) => n + b.items.filter((x) => x === original).length, 0),
)
const decisions = (key: string) =>
  p.state.decisions.filter((r) => r.left === key || r.right === key).length
const notes = p.state.partChecks.find((x) => x.id === original)?.checks.length || 0
const categoryLabel = (c: string) => [c || '—', dict.value.get(c)?.name || '未识别分类'].join(' ')
const tag = (value: string, key: string) =>
  value === 'auto' ? '按前缀 · ' + p.platforms.title(p.platforms.auto(key)) : p.platforms.title(value)
const problem = computed(() => {
  if (!valid(id.value)) return '编码或图号需以字母或数字开头，限 80 位，可含点、短横线和下划线。'
  if (!version.value) return '请核实后选择当前版本。'
  if (vehicle) {
    if (renamed.value && p.state.boms.some((b) => b.id === id.value))
      return '此整机编码已存在，无法覆盖。'
    if (!items.value.length || items.value.length > 500) return '总成清单须有 1～500 行。'
    const invalid = rows.value.find((r) => r.invalid)
    if (invalid) return '第 ' + invalid.row + ' 行不是纯图号，请检查。'
    if (JSON.stringify(vehicle.items) !== JSON.stringify(items.value)) return ''
  } else {
    if (renamed.value) {
      if (p.state.boms.some((b) => b.items.includes(id.value)))
        return '新图号已在使用。如需换件，请修改对应整机的清单。'
      if (
        p.platforms.overrides.has(id.value) ||
        p.state.partVersions.some((r) => r.id === id.value) ||
        (p.state.partCategories ?? []).some((r) => r.id === id.value) ||
        p.state.partChecks.some((r) => r.id === id.value) ||
        decisions(id.value)
      )
        return '新图号已有维护记录，不能覆盖。'
    }
    if (effectiveOldCategory.value !== effectiveNewCategory.value && decisions(original))
      return '原图号有工程结论，不能跨分类修改。'
  }
  return !renamed.value &&
    oldTag === platformId.value &&
    version.value === oldVersion &&
    !categoryChanged.value &&
    (!vehicle || modelId.value === oldModelId)
    ? '尚未修改任何内容。'
    : ''
})
function preview(show: boolean) {
  acknowledged.value = false
  typed.value = ''
  review.value = show
}
function save() {
  if (
    !review.value ||
    !acknowledged.value ||
    problem.value ||
    p.busy ||
    (renamed.value && typed.value !== original)
  )
    return
  emit('save', {
    original,
    id: id.value,
    platformId: platformId.value,
    ...(vehicle
      ? { modelId: modelId.value }
      : { categoryCode: autoRecognized.value ? '' : manualCategory.value }),
    version: version.value,
    items: items.value,
    affected: refs.value.length,
    confirmed: renamed.value ? typed.value : original,
  })
}
</script>

<template>
  <div class="resource-editor">
    <div class="line">
      <span class="tag" :class="review ? 'amber' : 'green'">{{
        review ? '2 / 2　核对修改' : '1 / 2　编辑草稿'
      }}</span><code>{{ original }}</code>
    </div>
    <template v-if="!review">
      <p class="muted" v-if="vehicle">只修改这台整机。改编码会一并迁移历史记录。原方案保留快照。</p>
      <p class="notice" v-else>
        此图号用于 {{ refs.length }} 个在产配置，共
        {{ occurrence }} 行。改号会同步更正全部引用。仅更换某一台的总成，请到整机资源库修改。
      </p>
      <div class="fields">
        <label
          >{{ vehicle ? '整机唯一编码' : '总成图号'
          }}<input v-model.trim="id" maxlength="80" spellcheck="false"
        /></label>
        <label
          >当前版本<select v-model="version">
            <option disabled value="">请选择</option>
            <option v-for="v in versions" :key="v">{{ v }}</option>
          </select></label
        >
        <label
          >{{ vehicle ? '所属平台' : '来源平台' }}
          <select v-model="platformId">
            <option v-if="!vehicle" value="auto">{{ tag('auto', id) }}</option>
            <option value="">未标注</option>
            <option v-for="t in state.platforms" :key="t.id" :value="t.id">{{ t.name }}</option>
          </select>
        </label>
        <label v-if="vehicle"
          >所属机型
          <select v-model="modelId">
            <option :value="null">未归属机型</option>
            <option v-for="m in state.parameters" :key="m.id" :value="m.id">
              {{ m.data.name }}{{ m.data.platform ? ' · ' + m.data.platform : '' }}
            </option>
          </select>
        </label>
        <label v-if="!vehicle && !autoRecognized">
          手动指定库内总成分类
          <select v-model="manualCategory" :disabled="busy">
            <option value="">未识别（暂不指定）</option>
            <optgroup v-for="[modName, list] in dictGroups" :key="modName" :label="modName">
              <option v-for="c in list" :key="c.code" :value="c.code">
                {{ c.code }} · {{ c.name }}
              </option>
            </optgroup>
          </select>
        </label>
      </div>
      <label v-if="vehicle"
        >总成清单 · {{ items.length }} 行（每行一个完整图号）
        <textarea v-model="raw" rows="10" class="mono" spellcheck="false"></textarea>
      </label>
      <p v-else class="muted">
        <template v-if="autoMatch">
          <template v-if="autoMatch.kind === 'exact'">
            分类按精确图号规则自动识别 · {{ categoryLabel(autoMatch.code) }}。
          </template>
          <template v-else-if="autoMatch.kind === 'extra'">
            分类按附加分类号 {{ autoMatch.matchedCode }} 自动识别 · {{ categoryLabel(autoMatch.code) }}。
          </template>
          <template v-else>
            分类按编号规则自动识别 · {{ categoryLabel(autoMatch.code) }}。
          </template>
          同一图号共享总成版本，整机版本保持不变。
        </template>
        <template v-else>
          当前图号未命中分类代号或精确图号规则，可手动指定库内总成分类（当前：{{ categoryLabel(effectiveNewCategory) }}）。
        </template>
      </p>
      <small>{{ problem || '下一步将显示修改前后的差异。' }}</small>
      <div class="actions">
        <button @click="emit('cancel')">取消</button>
        <button class="primary" :disabled="!!problem || busy" @click="preview(true)">
          预览修改 <ArrowRight />
        </button>
      </div>
    </template>
    <template v-else>
      <div v-if="renamed" class="delta">
        <b>{{ vehicle ? '整机编码' : '总成图号' }}</b><small>{{ original }} → {{ id }}</small>
      </div>
      <div v-if="version !== oldVersion" class="delta">
        <b>{{ vehicle ? '整机' : '总成' }}当前版本</b
        ><small>{{ oldVersion || '待核实' }} → {{ version }}</small>
      </div>
      <div v-if="platformId !== oldTag || (!vehicle && renamed)" class="delta">
        <b>平台</b><small>{{ tag(oldTag, original) }} → {{ tag(platformId, id) }}</small>
      </div>
      <div v-if="!vehicle && effectiveOldCategory !== effectiveNewCategory" class="delta">
        <b>归属总成分类</b>
        <small>{{ categoryLabel(effectiveOldCategory) }} → {{ categoryLabel(effectiveNewCategory) }}</small>
      </div>
      <div v-if="vehicle && modelId !== oldModelId" class="delta">
        <b>所属机型</b><small>{{ modelTitle(oldModelId) }} → {{ modelTitle(modelId) }}</small>
      </div>
      <template v-if="vehicle">
        <h3>总成清单 · {{ vehicle.items.length }} → {{ items.length }} 行</h3>
        <div class="delta" v-for="ch in changes" :key="ch.c">
          <b>{{ ch.kind }} · {{ ch.c }}</b
          ><small>{{ ch.from.join('、') || '—' }} → {{ ch.to.join('、') || '—' }}</small>
        </div>
        <small v-if="!changes.length">{{
          vehicle.items.join('\n') === raw.trim() ? '总成清单不变' : '图号和数量不变，请核对行序。'
        }}</small>
        <div v-if="flags.length" class="notice">
          请核对以下行，保存时保留原号及数量。
          <small v-for="r in flags" :key="r.row"
            >{{ r.row }} · {{ r.id }} · {{ r.flags.join('、') }}</small
          >
        </div>
      </template>
      <template v-else>
        <p v-if="version !== oldVersion" class="muted">
          所有引用此图号的配置共享新版本，整机版本保持不变。
        </p>
        <p v-if="renamed" class="notice">
          {{ categoryLabel(effectiveOldCategory) }} → {{ categoryLabel(effectiveNewCategory) }}。随图号转移 {{ notes }} 条检查事项和
          {{ decisions(original) }} 条工程结论。仅在确认是同一实物的图号更正时保存。
        </p>
        <h3>受影响的在产整机 · {{ refs.length }} 个配置 / {{ occurrence }} 行</h3>
        <div class="affected">
          <code v-for="b in refs" :key="b.id">{{ b.id }}</code>
        </div>
      </template>
      <p class="muted">保存后立即更新资源库。已保存的方案和当前工作台草稿保留原内容。</p>
      <label v-if="renamed"
        >请输入原{{ vehicle ? '整机编码' : '总成图号' }}「{{ original }}」确认更正<input
          v-model="typed"
          autocomplete="off"
      /></label>
      <label class="accept"
        ><input type="checkbox" v-model="acknowledged" />我已核对修改内容和影响范围</label
      >
      <div class="actions">
        <button :disabled="busy" @click="preview(false)">返回修改</button>
        <button
          class="primary"
          :disabled="busy || !acknowledged || (renamed && typed !== original)"
          @click="save"
        >
          <ShieldCheck />确认保存
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.resource-editor {
  overflow-wrap: anywhere;
}
.fields {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}
.fields label {
  min-width: 105px;
  margin: 0;
}
.fields label:first-child {
  flex: 1.6;
  min-width: 175px;
}
.delta {
  padding: 9px 0;
}
.affected {
  display: flex;
  gap: 4px 14px;
  flex-wrap: wrap;
  max-height: 135px;
  overflow: auto;
  background: var(--surface-subtle, #f3f6f9);
  border: 1px solid var(--border, #dde6ee);
  padding: 10px;
  border-radius: 6px;
}
.actions {
  margin-top: 16px;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}
.accept input {
  display: inline-block;
  width: auto;
  vertical-align: middle;
  margin-right: 7px;
  accent-color: var(--green);
}
</style>
