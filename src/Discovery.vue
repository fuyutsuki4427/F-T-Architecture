<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { categoryCode, categoryResolver } from '../server/domain.ts'
import type { Bom, State } from '../server/domain.ts'
import { discover, ratio } from '../server/engineering.ts'

const p = defineProps<{
  state: State
  filtered: Bom[]
  part: string
  platform: string
  category: string
  feature: string
  save: (a: string, payload: unknown) => Promise<boolean>
}>()
const emit = defineEmits<{ view: [id: string] }>()

const e = computed(() => p.state.engineering)
const catMap = computed(() => categoryResolver(p.state.dict, p.state.partCategories))
const partCode = (id: string) => categoryCode(id, catMap.value)
const name = (id: string) => p.state.dict.find((x) => x.code === partCode(id))?.name || '待识别'

const min = ref(5),
  other = ref(''),
  ignored = ref(false),
  limit = ref(40),
  selection = ref(''),
  scope = ref('图号'),
  kind = ref('配套'),
  check = ref('')

const candidates = computed(() =>
  discover(p.filtered, p.part, Math.max(1, min.value), catMap.value).filter(
    (r) =>
      e.value.ignored.includes(r.key) === ignored.value &&
      (!other.value || r.b.includes(other.value)) &&
      (!p.category || partCode(r.b) === p.category || partCode(r.a) === p.category),
  ),
)
const row = computed(() => candidates.value.find((r) => r.key === selection.value))
const exceptions = computed(() =>
  p.filtered.filter(
    (b) => row.value && b.items.includes(row.value.a) !== b.items.includes(row.value.b),
  ),
)

watch(
  [() => p.platform, () => p.category, () => p.feature, () => p.part, ignored, min, other],
  () => {
    selection.value = ''
    limit.value = 40
  },
)

async function approve() {
  if (!row.value || !confirm('确认建立' + scope.value + '级正式关联？将参与方案和更改追溯。')) return
  if (
    await p.save('approve', {
      a: row.value.a,
      b: row.value.b,
      scope: scope.value,
      platform: p.platform,
      kind: kind.value,
      check: check.value,
      confirmed: true,
    })
  ) {
    selection.value = ''
    check.value = ''
  }
}

function revoke(id: string) {
  if (confirm('确认撤销该关联要求？已有分析快照保留。')) p.save('revoke', { id, confirmed: true })
}
</script>
<template>
  <section class="card">
    <div class="eng-line">
      <label>最少同配<input type="number" min="1" v-model.number="min" /></label
      ><input v-model.trim="other" placeholder="配套图号筛选" /><label
        ><input type="checkbox" v-model="ignored" />仅看已忽略</label
      ><span>{{ candidates.length }} 对</span>
    </div>
    <p>按双向同配比例的乘积排序。同配仅提供排查线索，人工审核通过后才参与联动。</p>
    <article v-if="row" class="review">
      <h3>{{ row.a }} {{ name(row.a) }} ↔ {{ row.b }} {{ name(row.b) }}</h3>
      <p>
        同配 {{ row.n }} / 样本 {{ filtered.length }}　正向 {{ row.n }} / {{ row.x }}　反向
        {{ row.n }} / {{ row.y }}　配套件总体占比 {{ ratio(row.y, filtered.length) }}
      </p>
      <details>
        <summary>例外配置 · {{ exceptions.length }}</summary>
        <button v-for="b in exceptions" :key="b.id" class="link" @click="emit('view', b.id)">
          {{ b.id }} 缺 {{ b.items.includes(row.a) ? row.b : row.a }}
        </button>
      </details>
      <details>
        <summary>同配配置 · {{ row.n }}</summary>
        <button
          class="link"
          v-for="b in filtered.filter((b) => b.items.includes(row!.a) && b.items.includes(row!.b))"
          :key="b.id"
          @click="emit('view', b.id)"
        >
          {{ b.id }}
        </button>
      </details>
      <p
        v-for="(r, ri) in [...state.rules, ...e.rules].filter(
          (r) => [r.a, r.b].includes(partCode(row!.a)) && [r.a, r.b].includes(partCode(row!.b)),
        )"
        :key="ri"
      >
        该分类已有要求 · {{ r.kind }} · {{ r.check }}
      </p>
      <div class="eng-line">
        <select v-model="scope">
          <option>图号</option>
          <option>平台</option>
          <option>分类</option></select
        ><input v-model="kind" placeholder="关系类型" /><input
          v-model="check"
          placeholder="必须核对的设计事项"
        /><button
          class="primary"
          :disabled="!check.trim() || (scope === '平台' && !platform)"
          @click="approve"
        >
          审核建立关联
        </button>
      </div>
      <p>
        {{
          scope === '图号'
            ? '仅限以上两个图号'
            : scope === '平台'
              ? '应用于筛选平台内的两个分类，请先选择平台'
              : '所有平台的两个分类'
        }}
        · {{ partCode(row.a) }} ↔ {{ partCode(row.b) }}
      </p>
    </article>
    <div class="eng-table">
      <table>
        <thead>
          <tr>
            <th>图号与分类</th>
            <th>配套图号</th>
            <th>同配</th>
            <th>正向 / 反向</th>
            <th>处理</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in candidates.slice(0, limit)" :key="r.key">
            <td>{{ r.a }} {{ name(r.a) }}</td>
            <td>{{ r.b }} {{ name(r.b) }}</td>
            <td>{{ r.n }}</td>
            <td>{{ ratio(r.n, r.x) }} / {{ ratio(r.n, r.y) }}</td>
            <td>
              <button class="link" @click="selection = r.key">核查</button
              ><button class="link" @click="save('ignore', { ...r, undo: ignored })">
                {{ ignored ? '恢复' : '忽略' }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <button v-if="limit < candidates.length" @click="limit += 50">继续显示</button>
  </section>
  <section class="card">
    <h2>审核建立的正式要求 · {{ e.rules.length }}</h2>
    <article v-for="r in e.rules" :key="r.id">
      {{
        r.parts.join(' ↔ ') ||
        (state.platforms.find((t) => t.id === r.platform)?.name || '全部平台') +
          ' · ' +
          r.a +
          ' ↔ ' +
          r.b
      }}　{{ r.kind }} · {{ r.check }} <button class="link" @click="revoke(r.id)">撤销</button>
    </article>
  </section>
</template>
