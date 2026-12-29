<script setup lang="ts">
import { computed } from 'vue'
import type { State } from '../server/domain.ts'
import { categoryCode, categoryResolver } from '../server/domain.ts'
import { compareFields } from '../server/engineering.ts'
const p = defineProps<{ state: State; original: string; candidate: string; items: string[] }>()
const catMap = computed(() => categoryResolver(p.state.dict, p.state.partCategories))
const rows = computed(() => {
  const e = p.state.engineering
  const spec = (id: string) => e.specs.find((s) => s.id === id)!
  const links = e.ports.filter((x) => x.part === p.candidate)
  return links.flatMap((x) => {
    const a = spec(x.spec)
    const others = e.ports.filter((y) =>
      y.part === p.original
        ? y.name === x.name
        : y.part !== x.part &&
          p.items.includes(y.part) &&
          (!y.target || y.target === categoryCode(x.part, catMap.value)) &&
          (!x.target || x.target === categoryCode(y.part, catMap.value)) &&
          (x.target || y.target || x.name === y.name),
    )
    return (others.length ? others : [undefined]).map((y) => {
      const b = y && spec(y.spec),
        mate = y?.part !== p.original
      return { x, y, a, b, mate, fields: compareFields(a.fields, b?.fields || [], mate) }
    })
  })
})
</script>
<template>
  <details v-if="rows.length" class="compare-ports">
    <summary>接口对比 · {{ rows.length }} 组</summary>
    <p>高亮表示差异或缺失，请结合图纸判断。</p>
    <div v-for="r in rows">
      <b
        >{{ r.x.name }} ·
        {{ r.y ? (r.mate ? '配套件' : '原件') + ' ' + r.y.part + ' ' + r.y.name : '未找到对应接口' }}</b
      >
      <table>
        <thead>
          <tr>
            <th>候选件 {{ candidate }}</th>
            <th>对照端</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="f in r.fields" :class="{ different: f.diff }">
            <td v-for="x in [f.a, f.b]">
              {{ x ? x.name + '　' + (x.value || '—') + ' ' + x.unit : '—' }}
            </td>
          </tr>
          <tr>
            <td v-for="s in [r.a, r.b]">{{ s?.note }} {{ s?.basis }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </details>
</template>
<style scoped>
.compare-ports {
  margin: 10px 0;
  overflow: auto;
}
summary {
  cursor: pointer;
  font-weight: 600;
  color: var(--green, #087964);
}
.different td {
  background: var(--amber-bg, #fff5df);
}
td,
th {
  white-space: normal;
  padding: 7px;
  overflow-wrap: anywhere;
}
table {
  table-layout: fixed;
  margin: 6px 0 12px;
}
</style>
