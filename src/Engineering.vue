<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { code, unique, indexBoms } from '../server/domain.ts'
import type { State } from '../server/domain.ts'
import { effective, reuse, discover, ratio, overlap } from '../server/engineering.ts'
import Ports from './Ports.vue'
import Analysis from './Analysis.vue'
import Cases from './Cases.vue'
const p = defineProps<{
  state: State
  initial: string
  section: number
  save: (a: string, p: unknown) => Promise<boolean>
}>()
const emit = defineEmits<{ view: [id: string]; open: [page: number, id: string] }>()
const e = computed(() => p.state.engineering)
const index = computed(() => indexBoms(p.state.boms))
const ids = computed(() => [...index.value.byId.keys()].sort())
const part = ref(
  p.initial ||
    (p.section === 10 ? '' : ids.value.find((id) => code(id) === '311') || ids.value[0] || ''),
)
const name = (id: string) => p.state.dict.find((x) => x.code === code(id))?.name || '待识别'
const platform = ref(''),
  category = ref(''),
  feature = ref(''),
  min = ref(5),
  other = ref(''),
  ignored = ref(false),
  limit = ref(40),
  threshold = ref(3)
const tags = computed(
  () => new Map(p.state.bindings.filter((b) => b.type === 'vehicle').map((b) => [b.key, b.platformId])),
)
const params = computed(
  () => new Map(p.state.parameters.map((m) => [m.data.name, Object.values(m.data).join(' ')])),
)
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
const stats = computed(() =>
  reuse(
    p.state,
    sample.value.map((b) => ({
      ...b,
      items: b.items.filter((x) => !category.value || code(x) === category.value),
    })),
  ),
)
const candidates = computed(() =>
  discover(filtered.value, part.value, Math.max(1, min.value)).filter(
    (r) =>
      e.value.ignored.includes(r.key) === ignored.value &&
      (!other.value || r.b.includes(other.value)) &&
      (!category.value || code(r.b) === category.value || code(r.a) === category.value),
  ),
)
const selection = ref(''),
  scope = ref('图号'),
  kind = ref('配套'),
  check = ref('')
const row = computed(() => candidates.value.find((r) => r.key === selection.value))
const exceptions = computed(() =>
  filtered.value.filter(
    (b) => row.value && b.items.includes(row.value.a) !== b.items.includes(row.value.b),
  ),
)
async function approve() {
  if (!row.value || !confirm('确认建立' + scope.value + '级正式关联？将参与方案和更改追溯。')) return
  if (
    await p.save('approve', {
      a: row.value.a,
      b: row.value.b,
      scope: scope.value,
      platform: platform.value,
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
const drill = ref<string[]>([]),
  heading = ref(''),
  left = ref(''),
  right = ref('')
function show(title: string, items: string[]) {
  heading.value = title
  drill.value = items
}
watch([platform, category, feature, ignored, part, min, other], () => {
  selection.value = ''
  limit.value = 40
  heading.value = ''
  drill.value = []
})
const groups = computed(() => stats.value.groups)
const parts = computed(() => indexBoms(filtered.value))
const detail = computed(() =>
  [...parts.value.byCode]
    .filter(([c]) => !category.value || category.value === c)
    .map(([c, arr]) => {
      const list = arr.toSorted((a, b) => count(b) - count(a)),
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
const refs = (id: string) => parts.value.byId.get(id) || []
const count = (id: string) => refs(id).length
const mark = (id: string) => e.value.special.find((x) => x.part === id)
function special(id: string) {
  const remove = !!mark(id)
  const reason = remove ? '' : prompt('请填写合理专用的原因（仅标记，不改变统计）')
  if (remove ? confirm('取消专用标记？') : reason) p.save('special', { part: id, reason, remove })
}
const machine = computed(() =>
  [left.value, right.value].map(
    (id) =>
      sample.value
        .find((b) => b.id === id)
        ?.items.filter((x) => !category.value || code(x) === category.value) || [],
  ),
)
const joint = computed(() => overlap(machine.value[0], machine.value[1]))
const opened = ref(new Set<string>())
function toggle(c: string, ev: Event) {
  if ((ev.target as HTMLDetailsElement).open) opened.value.add(c)
  else opened.value.delete(c)
}
function mates(id: string) {
  return (
    unique(
      refs(id).flatMap((b) => {
        const rules = effective(p.state, tags.value.get(b.id) || '', b.items).filter((r) =>
          [r.a, r.b].includes(code(id)),
        )
        return b.items.filter(
          (x) =>
            x !== id &&
            code(x) !== code(id) &&
            rules.some(
              (r) =>
                [r.a, r.b].includes(code(x)) &&
                (!r.parts?.length || (r.parts.includes(id) && r.parts.includes(x))),
            ),
        )
      }),
    ).join('、') || '暂无配套依据'
  )
}
</script>
<template>
  <div class="eng">
    <datalist id="engParts">
      <option v-for="id in ids" :value="id">{{ name(id) }}</option>
    </datalist>
    <datalist id="engBoms"><option v-for="b in sample" :value="b.id" /></datalist>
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
          <option v-for="t in state.platforms" :value="t.id">{{ t.name }}</option>
        </select>
        <select v-model="category">
          <option value="">全部分类</option>
          <option v-for="c in state.dict" :value="c.code">{{ c.code }} {{ c.name }}</option>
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
    <template v-if="section === 10">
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
            <button v-for="b in exceptions" class="link" @click="emit('view', b.id)">
              {{ b.id }} 缺 {{ b.items.includes(row.a) ? row.b : row.a }}
            </button>
          </details>
          <details>
            <summary>同配配置 · {{ row.n }}</summary>
            <button
              class="link"
              v-for="b in filtered.filter((b) => b.items.includes(row!.a) && b.items.includes(row!.b))"
              @click="emit('view', b.id)"
            >
              {{ b.id }}
            </button>
          </details>
          <p
            v-for="r in [...state.rules, ...e.rules].filter(
              (r) => [r.a, r.b].includes(code(row!.a)) && [r.a, r.b].includes(code(row!.b)),
            )"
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
            · {{ code(row.a) }} ↔ {{ code(row.b) }}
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
              <tr v-for="r in candidates.slice(0, limit)">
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
        <article v-for="r in e.rules">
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
    <template v-if="section === 11">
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
                <th v-for="t in groups">{{ t.name }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="a in groups.filter((t) => !platform || t.id === platform)">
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
                <td v-for="b in groups">
                  <template v-for="o in [overlap(a.ids, b.ids)]"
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
          <details v-for="id in drill">
            <summary>
              {{ id }} · {{ name(id) }} · 来源 {{ stats.tags.title(stats.tags.origin(id)) }}
            </summary>
            <button class="link" v-for="b in stats.idx.byId.get(id)" @click="emit('view', b.id)">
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
          <article v-for="id in opened.has(g.c) ? g.list : []">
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
              <button class="link" v-for="b in refs(id)" @click="emit('view', b.id)">{{ b.id }}</button>
            </details>
          </article>
        </details>
      </section>
    </template>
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
  background: rgba(255, 255, 255, 0.7);
  color: var(--ink);
}
.eng-mode-tabs button.active {
  background: var(--surface);
  color: var(--green);
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(22, 43, 61, 0.12);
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
