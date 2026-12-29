<script setup lang="ts">
import { computed, ref } from 'vue'
import { categoryCode, categoryResolver, indexBoms } from '../server/domain.ts'
import type { State } from '../server/domain.ts'
import Ports from './Ports.vue'
import Analysis from './Analysis.vue'
import Discovery from './Discovery.vue'
import Commonality from './Commonality.vue'
import Cases from './Cases.vue'

const p = defineProps<{
  state: State
  initial: string
  section: number
  save: (a: string, p: unknown) => Promise<boolean>
}>()
const emit = defineEmits<{ view: [id: string]; open: [page: number, id: string] }>()

const catMap = computed(() => categoryResolver(p.state.dict, p.state.partCategories))
const partCode = (id: string) => categoryCode(id, catMap.value)
const index = computed(() => indexBoms(p.state.boms, catMap.value))
const ids = computed(() => [...index.value.byId.keys()].sort())
const part = ref(
  p.initial ||
    (p.section === 10 ? '' : ids.value.find((id) => partCode(id) === '311') || ids.value[0] || ''),
)
const name = (id: string) => p.state.dict.find((x) => x.code === partCode(id))?.name || '待识别'

const platform = ref(''),
  category = ref(''),
  feature = ref('')

const tags = computed(
  () => new Map(p.state.bindings.filter((b) => b.type === 'vehicle').map((b) => [b.key, b.platformId])),
)
const params = computed(() => {
  const map = new Map<string, string>()
  for (const m of p.state.parameters) {
    const text = Object.entries(m.data)
      .filter(([k]) => k !== 'codes')
      .map(([, v]) => v)
      .join(' ')
    for (const c of m.codes ?? []) map.set(c, text)
  }
  return map
})
const sample = computed(() =>
  p.state.boms.filter(
    (b) =>
      !feature.value ||
      [b.id, ...b.items, params.value.get(b.id)]
        .join(' ')
        .toLowerCase()
        .includes(feature.value.toLowerCase()),
  ),
)
const filtered = computed(() =>
  sample.value.filter((b) => !platform.value || tags.value.get(b.id) === platform.value),
)
</script>
<template>
  <div class="eng">
    <datalist id="engParts">
      <option v-for="id in ids" :key="id" :value="id">{{ name(id) }}</option>
    </datalist>
    <datalist id="engBoms"><option v-for="b in sample" :key="b.id" :value="b.id" /></datalist>
    <section v-if="section !== 12" class="card eng-line">
      <label v-if="section !== 11"
        >总成图号<input
          v-model.trim="part"
          list="engParts"
          :placeholder="section === 10 ? '留空自动扫描全部' : '输入完整图号'"
      /></label>
      <template v-if="section < 10"
        ><b>{{ part && index.byId.has(part) ? name(part) : '请选择在产图号' }}</b
        ><button class="link" @click="emit('open', section === 8 ? 9 : 8, part)">
          {{ section === 8 ? '查看更改影响' : '维护接口' }}
        </button></template
      >
      <template v-else>
        <select v-model="platform">
          <option value="">全部平台</option>
          <option v-for="t in state.platforms" :key="t.id" :value="t.id">{{ t.name }}</option>
        </select>
        <select v-model="category">
          <option value="">全部分类</option>
          <option v-for="c in state.dict" :key="c.code" :value="c.code">
            {{ c.code }} {{ c.name }}
          </option>
        </select>
        <input v-model.trim="feature" placeholder="配置特征、整机或参数关键词" /><span
          >样本 {{ filtered.length }} 台</span
        >
      </template>
    </section>
    <Ports v-if="section === 8 && index.byId.has(part)" :state="state" :part="part" :save="save" />
    <Analysis
      v-if="section === 9"
      :state="state"
      :part="part"
      :save="save"
      @view="emit('view', $event)"
    />
    <Discovery
      v-if="section === 10"
      :state="state"
      :filtered="filtered"
      :part="part"
      :platform="platform"
      :category="category"
      :feature="feature"
      :save="save"
      @view="emit('view', $event)"
    />
    <Commonality
      v-if="section === 11"
      :state="state"
      :sample="sample"
      :filtered="filtered"
      :tags="tags"
      :platform="platform"
      :category="category"
      :feature="feature"
      :save="save"
      @view="emit('view', $event)"
      @open="(page, id) => emit('open', page, id)"
    />
    <Cases v-if="section === 12" :state="state" :initial="initial" :save="save" />
  </div>
</template>
<style>
.eng {
  display: grid;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr);
}
.eng .card {
  padding: 20px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.eng-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(390px, 100%), 1fr));
  gap: 16px;
  align-items: start;
}
.eng-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  margin-bottom: 14px;
  border-bottom: 1px solid var(--border);
}
.eng-card-head h2 {
  margin: 0;
}
.eng-line,
.eng label,
.eng-field {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
}
.eng label,
.eng-field {
  margin: 10px 0;
  font-weight: 500;
}
.eng-field-top {
  align-items: flex-start;
}
.eng-field-top .field-label {
  padding-top: 8px;
}
.eng .field-label {
  flex: 0 0 72px;
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-2);
}
.eng-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}
.eng-mode-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  background: var(--surface-muted);
  padding: 4px;
  border-radius: 9px;
  margin-bottom: 14px;
}
.eng-mode-tabs button {
  border: 0;
  background: transparent;
  color: var(--ink-2);
  padding: 6px 14px;
  border-radius: 6px;
  font-weight: 500;
}
.eng-mode-tabs button:hover:not(:disabled):not(.active) {
  background: var(--seg-hover);
  color: var(--ink);
}
.eng-mode-tabs button.active {
  background: var(--surface);
  color: var(--green);
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14);
}
.eng input:not([type='checkbox']),
.eng textarea,
.eng select {
  flex: 1;
  min-width: 120px;
  max-width: 100%;
}
.eng input[type='number'] {
  min-width: 60px;
  max-width: 90px;
}
.eng .param-row {
  padding-left: 82px;
}
.eng .param-row input {
  min-width: 60px;
  width: 80px;
}
.eng h2 {
  font-size: 16px;
  margin: 4px 0 10px;
}
.eng h3 {
  font-size: 14px;
}
.eng p {
  color: var(--ink-2);
  line-height: 1.65;
  font-size: 13.5px;
  white-space: pre-wrap;
}
.eng summary {
  cursor: pointer;
  padding: 10px 0;
  color: var(--green);
  font-weight: 600;
}
.eng article,
.eng details {
  border-top: 1px solid var(--border);
  padding: 10px 0;
}
.eng .eng-line {
  margin: 8px 0;
}
.eng .link {
  margin-right: 10px;
}
.eng-table,
.eng .selection {
  overflow: auto;
  max-height: 55vh;
}
.eng .review {
  background: var(--green-soft);
  border: 1px solid var(--green-border);
  padding: 15px;
  border-radius: 10px;
}
.eng td,
.eng th {
  padding: 10px 12px;
}
.eng select {
  width: auto;
}
@media (max-width: 640px) {
  .eng .field-label {
    flex: 1 0 100%;
  }
  .eng .param-row {
    padding-left: 0;
  }
}
</style>
