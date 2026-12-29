<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { categoryCode, categoryResolver, unique, indexBoms } from '../server/domain.ts'
import type { Bom, State } from '../server/domain.ts'
import { effective, reuse, ratio, overlap } from '../server/engineering.ts'

const p = defineProps<{
  state: State
  sample: Bom[]
  filtered: Bom[]
  tags: Map<string, string>
  platform: string
  category: string
  feature: string
  save: (a: string, payload: unknown) => Promise<boolean>
}>()
const emit = defineEmits<{ view: [id: string]; open: [page: number, id: string] }>()

const e = computed(() => p.state.engineering)
const catMap = computed(() => categoryResolver(p.state.dict, p.state.partCategories))
const partCode = (id: string) => categoryCode(id, catMap.value)
const name = (id: string) => p.state.dict.find((x) => x.code === partCode(id))?.name || '待识别'

const threshold = ref(3),
  drill = ref<string[]>([]),
  heading = ref(''),
  left = ref(''),
  right = ref(''),
  opened = ref(new Set<string>())

function show(title: string, items: string[]) {
  heading.value = title
  drill.value = items
}

watch([() => p.platform, () => p.category, () => p.feature], () => {
  heading.value = ''
  drill.value = []
})

const stats = computed(() =>
  reuse(
    p.state,
    p.sample.map((b) => ({
      ...b,
      items: b.items.filter((x) => !p.category || partCode(x) === p.category),
    })),
  ),
)
const groups = computed(() => stats.value.groups)
const parts = computed(() => indexBoms(p.filtered, catMap.value))
const refs = (id: string) => parts.value.byId.get(id) || []
const count = (id: string) => refs(id).length
const mark = (id: string) => e.value.special.find((x) => x.part === id)

const detail = computed(() =>
  [...parts.value.byCode]
    .filter(([c]) => !p.category || p.category === c)
    .map(([c, arr]) => {
      const list = [...arr].sort((a, b) => count(b) - count(a)),
        uses = unique(list.flatMap((x) => refs(x).map((b) => b.id))).length
      return {
        c,
        list,
        uses,
        rare: list.filter((id) => count(id) <= threshold.value),
        top: ratio(count(list[0]), uses),
      }
    })
    .sort((a, b) => b.list.length - a.list.length),
)

function special(id: string) {
  const remove = !!mark(id)
  const reason = remove ? '' : prompt('请填写合理专用的原因（仅标记，不改变统计）')
  if (remove ? confirm('取消专用标记？') : reason) p.save('special', { part: id, reason, remove })
}

const machine = computed(() =>
  [left.value, right.value].map(
    (id) =>
      p.sample
        .find((b) => b.id === id)
        ?.items.filter((x) => !p.category || partCode(x) === p.category) || [],
  ),
)
const joint = computed(() => overlap(machine.value[0], machine.value[1]))

function toggle(c: string, ev: Event) {
  if ((ev.target as HTMLDetailsElement).open) opened.value.add(c)
  else opened.value.delete(c)
}

function mates(id: string) {
  return (
    unique(
      refs(id).flatMap((b) => {
        const rules = effective(p.state, p.tags.get(b.id) || '', b.items).filter((r) =>
          [r.a, r.b].includes(partCode(id)),
        )
        return b.items.filter(
          (x) =>
            x !== id &&
            partCode(x) !== partCode(id) &&
            rules.some(
              (r) =>
                [r.a, r.b].includes(partCode(x)) &&
                (!r.parts?.length || (r.parts.includes(id) && r.parts.includes(x))),
            ),
        )
      }),
    ).join('、') || '暂无配套依据'
  )
}
</script>
<template>
  <section class="card">
    <h2>跨平台共用矩阵</h2>
    <p>
      以不同图号计。单元格为交集 /
      并集，下方分别为共用图号占行、列平台的比例。选择平台限定行，列保留其他平台供比较。未标注整机
      {{ sample.filter((b) => !tags.has(b.id)).length }} 台。
    </p>
    <div class="eng-table">
      <table>
        <thead>
          <tr>
            <th>配置 / 图号</th>
            <th>跨平台借用 / 已知来源</th>
            <th v-for="t in groups" :key="t.id">{{ t.name }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="a in groups.filter((t) => !platform || t.id === platform)" :key="a.id">
            <td>
              <button class="link" @click="show(a.name, a.ids)">
                {{ a.name }} · {{ a.refs.length }} / {{ a.ids.length }}
              </button>
            </td>
            <td>
              <button class="link" @click="show(a.name + '借用', a.borrowed)">
                {{ a.borrowed.length }} / {{ a.ids.length - a.unknown.length }} ·
                {{ a.rate }}</button
              ><button class="link" @click="show('来源未知', a.unknown)">
                未知 {{ a.unknown.length }}
              </button>
            </td>
            <td v-for="b in groups" :key="b.id">
              <template v-for="(o, oi) in [overlap(a.ids, b.ids)]" :key="oi"
                ><button class="link" @click="show(a.name + ' ∩ ' + b.name, o.shared)">
                  {{ o.shared.length }} / {{ o.total.length }} · {{ o.rate }}</button
                ><br />{{ o.left }} / {{ o.right }}</template
              >
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="eng-line">
      <b>整机共用率</b><input v-model="left" list="engBoms" placeholder="基准整机" /><input
        v-model="right"
        list="engBoms"
        placeholder="对照整机"
      /><button class="link" @click="show('整机共用', joint.shared)">
        {{ joint.shared.length }} / {{ joint.total.length }} · {{ joint.rate }}
      </button>
    </div>
    <details v-if="heading" open>
      <summary>{{ heading }} · {{ drill.length }} 个图号</summary>
      <details v-for="id in drill" :key="id">
        <summary>
          {{ id }} · {{ name(id) }} · 来源 {{ stats.tags.title(stats.tags.origin(id)) }}
        </summary>
        <button class="link" v-for="b in stats.idx.byId.get(id)" :key="b.id" @click="emit('view', b.id)">
          {{ b.id }}
        </button>
      </details>
    </details>
  </section>
  <section class="card">
    <div class="eng-line">
      <h2>标准化机会</h2>
      <label>低频件配置数 ≤ <input type="number" min="1" v-model.number="threshold" /></label>
    </div>
    <p>集中度取最常用图号覆盖的配置数 / 该分类配置数。配置数不代表产量。合理专用仍计入统计。</p>
    <details v-for="g in detail" :key="g.c" @toggle="toggle(g.c, $event)">
      <summary>
        {{ g.c }} · {{ name(g.list[0]) }}　{{ g.list.length }} 个图号 / {{ g.uses }} 台　集中度
        {{ g.top }}　低频 {{ g.rare.length }}
      </summary>
      <article v-for="id in opened.has(g.c) ? g.list : []" :key="id">
        <button class="link" @click="emit('open', 8, id)">{{ id }}</button> · {{ count(id) }} 台　{{
          g.rare.includes(id) ? '低频' : ''
        }}　 <button @click="special(id)">{{ mark(id) ? '取消专用' : '标记合理专用' }}</button>
        {{ mark(id)?.reason }}
        <p>
          共享规格 ·
          {{
            e.ports
              .filter((x) => x.part === id)
              .map((x) => e.specs.find((z) => z.id === x.spec && z.shared)?.name)
              .filter(Boolean)
              .join('、') || '暂无'
          }}
        </p>
        <p>实际配套 · {{ mates(id) }}</p>
        <details>
          <summary>引用清单</summary>
          <button class="link" v-for="b in refs(id)" :key="b.id" @click="emit('view', b.id)">
            {{ b.id }}
          </button>
        </details>
      </article>
    </details>
  </section>
</template>
