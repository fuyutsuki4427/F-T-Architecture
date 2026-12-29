<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { trace, notices } from '../server/engineering.ts'
import { unique, pair, categoryCode, categoryResolver } from '../server/domain.ts'
import type { State } from '../server/domain.ts'
const props = defineProps<{
  state: State
  part: string
  save: (a: string, p: unknown) => Promise<boolean>
}>()
const emit = defineEmits<{ view: [id: string] }>()
const e = computed(() => props.state.engineering)
const catMap = computed(() => categoryResolver(props.state.dict, props.state.partCategories))
const focus = ref<string[]>([]),
  expanded = ref<string[][]>([]),
  note = ref(''),
  result = ref(''),
  selected = ref(''),
  publish = ref<string[]>([]),
  close = ref<string[]>([]),
  conclusion = ref(''),
  basis = ref(''),
  mode = ref('即时分析')
watch(
  () => props.part,
  () => {
    focus.value = []
    expanded.value = []
    note.value = ''
    result.value = ''
    mode.value = '即时分析'
  },
)
watch(selected, () => (publish.value = []))
const snap = computed(() => e.value.analyses.find((a) => a.id === selected.value))
const routes = computed(() =>
  mode.value === '留档与发布'
    ? snap.value?.routes || []
    : trace(props.state, props.part, expanded.value),
)
const ports = computed(() => e.value.ports.filter((x) => x.part === props.part))
const active = computed(() => e.value.alerts.filter((a) => !a.closed))
const cases = computed(() => {
  const b = new Set(routes.value[0]?.refs)
  const tags = new Map(
    props.state.bindings.filter((x) => x.type === 'vehicle').map((x) => [x.key, x.platformId]),
  )
  return unique(
    props.state.boms
      .filter((x) => b.has(x.id))
      .flatMap((x) => notices(props.state, x.items, tags.get(x.id) || '', x.id, true)),
  )
})
const choices = computed(() => {
  const a = snap.value
  if (!a) return []
  const rows = Object.keys(a.parts).map((id) => ({ parts: [id], port: '', text: '总成 · ' + id }))
  for (const key of unique(
    a.routes
      .filter((r) => r.ids.length > 1 && !r.cycle)
      .map(({ ids }) => pair(ids[ids.length - 1], ids[ids.length - 2])),
  ))
    rows.push({ parts: key.split('|'), port: '', text: '配套 · ' + key.replace('|', ' ↔ ') })
  for (const p of a.ports)
    rows.push({ parts: [p.part], port: p.id, text: '接口 · ' + p.part + ' ' + p.name })
  return rows.filter(
    (r) =>
      !e.value.alerts.some(
        (x) => x.analysis === a.id && x.port === r.port && x.parts.join('|') === r.parts.join('|'),
      ),
  )
})
async function archive() {
  if (
    await props.save('analysis', {
      source: props.part,
      expanded: expanded.value,
      focus: focus.value,
      note: note.value,
      result: result.value,
    })
  ) {
    mode.value = '留档与发布'
    selected.value = e.value.analyses[0].id
  }
}
async function issue() {
  const rows = choices.value.filter((r) => publish.value.includes(r.text))
  if (
    confirm('确认发布 ' + rows.length + ' 项复核提醒？') &&
    (await props.save('publish', { id: selected.value, rows, confirmed: true }))
  ) {
    publish.value = []
    mode.value = '复核事项'
  }
}
async function resolve() {
  if (
    confirm('确认仅解除所选 ' + close.value.length + ' 项？') &&
    (await props.save('close', {
      ids: close.value,
      result: conclusion.value,
      basis: basis.value,
      confirmed: true,
    }))
  ) {
    close.value = []
    conclusion.value = ''
    basis.value = ''
  }
}
const stamp = (date: string) => new Date(date).toLocaleString()
</script>
<template>
  <section class="card">
    <div class="eng-mode-tabs" role="tablist" aria-label="更改影响分析模式">
      <button
        v-for="t in ['即时分析', '留档与发布', '复核事项']"
        :key="t"
        role="tab"
        :aria-selected="mode === t"
        :class="{ active: mode === t }"
        @click="mode = t"
      >
        {{ t }}<em v-if="t === '复核事项'">{{ active.length }}</em>
      </button>
    </div>
    <template v-if="mode === '即时分析'">
      <h2>在产引用 · {{ routes[0]?.refs.length || 0 }} 台配置</h2>
      <p>按清单逐台追溯，自动列出两级关联。可继续展开非循环路径。重点接口仅作标记。</p>
      <div class="eng-line">
        <label v-for="p in ports"
          ><input type="checkbox" v-model="focus" :value="p.id" />{{ p.name }} {{ p.target }}</label
        ><span v-if="!ports.length">尚无接口档案，仍可分析全部已建关联。</span>
      </div>
      <details v-if="cases.length">
        <summary>关联配置中的案例与提醒 · {{ cases.length }}</summary>
        <p v-for="x in cases">{{ x }}</p>
      </details>
      <div class="eng-line">
        <input placeholder="更改内容（留档必填）" v-model="note" /><input
          placeholder="本次复核结论，可后补复核事项"
          v-model="result"
        /><button class="primary" :disabled="!note.trim() || !routes.length" @click="archive">
          保存分析，不发布
        </button>
      </div>
    </template>
    <template v-else-if="mode === '留档与发布'">
      <select v-model="selected">
        <option value="">选择已保存的分析</option>
        <option v-for="a in e.analyses" :value="a.id">
          {{ stamp(a.date) }} · {{ a.source }} · {{ a.note }}
        </option>
      </select>
      <template v-if="snap"
        ><p>{{ snap.note }} · {{ snap.result || '暂无结论' }}</p>
        <details>
          <summary>留档时的技术状态及接口</summary>
          <p v-for="(v, id) in snap.parts">{{ id }} · {{ v }}</p>
          <p v-for="p in snap.ports">
            {{ snap.focus.includes(p.id) ? '★ ' : '' }}{{ p.part }} · {{ p.name }} ·
            {{ p.detail.fields.map((f) => f.name + ' ' + f.value + f.unit).join(' / ') }}
            {{ p.detail.note }} {{ p.detail.basis }}
          </p>
        </details>
        <h3>选择需提醒的对象</h3>
        <div class="selection">
          <label v-for="r in choices"
            ><input type="checkbox" v-model="publish" :value="r.text" />{{ r.text }}</label
          >
        </div>
        <button class="primary" :disabled="!publish.length" @click="issue">
          确认发布 {{ publish.length }} 项
        </button></template
      >
    </template>
    <template v-else>
      <p>同一对象的不同更改单独复核。复制时确认知悉不会解除提醒。</p>
      <label v-for="r in active"
        ><input type="checkbox" v-model="close" :value="r.id" />{{ r.parts.join(' ↔ ') }} ·
        {{ r.title }} · {{ stamp(r.date) }}</label
      >
      <div class="eng-line">
        <input v-model="conclusion" placeholder="复核结论" /><input
          v-model="basis"
          placeholder="依据或受控资料编号"
        /><button
          class="primary"
          :disabled="!close.length || !conclusion.trim() || !basis.trim()"
          @click="resolve"
        >
          解除所选 {{ close.length }} 项
        </button>
      </div>
      <h3>已复核记录</h3>
      <article v-for="r in e.alerts.filter((a) => a.closed)">
        {{ r.parts.join(' ↔ ') }} · {{ r.title }} · {{ stamp(r.closed!) }}
        <p>{{ r.result }} · {{ r.basis }}</p>
      </article>
    </template>
  </section>
  <section v-if="mode !== '复核事项' && routes.length" class="card">
    <h2>影响路径 · {{ routes.length }}</h2>
    <article v-for="r in routes" :key="r.ids.join('|')">
      <div class="eng-line">
        <span class="tag blue">{{
          r.cycle ? '返回已访问图号' : r.ids.length === 1 ? '直接引用' : r.ids.length - 1 + ' 级'
        }}</span>
        <b>{{ r.ids.join(' → ') }}</b><span
          class="tag amber"
          v-if="
            mode === '即时分析' &&
            ports.some(
              (p) =>
                focus.includes(p.id) &&
                (!p.target || p.target === categoryCode(r.ids[1] ?? '', catMap)),
            )
          "
          >重点</span
        >
        <button
          class="link"
          v-if="r.ids.length >= 3 && !r.cycle && mode === '即时分析'"
          :disabled="expanded.some((x) => x.join('|') === r.ids.join('|'))"
          @click="expanded.push(r.ids)"
        >
          继续展开
        </button>
      </div>
      <p v-for="t in r.checks">{{ t }}</p>
      <details>
        <summary>查看 {{ r.refs.length }} 台整机</summary>
        <button class="link" v-for="id in r.refs" @click="emit('view', id)">
          {{ id }} {{ mode === '留档与发布' ? snap?.vehicles[id] : '' }}
        </button>
      </details>
    </article>
  </section>
</template>
