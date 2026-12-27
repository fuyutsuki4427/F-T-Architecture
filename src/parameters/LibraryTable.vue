<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, Plus } from 'lucide-vue-next'
import { bomIds, navigate } from './bridge'
import { libraryRows, libraryValues } from './libraryRows'
import {
  ascending,
  chosen,
  current,
  db,
  field,
  fixedKeys,
  inspect,
  matchingKeys,
  sortKey,
  toggle,
  visible,
  type Machine,
} from './state'

const props = defineProps<{ machines: Machine[] }>()
const viewport = ref<HTMLElement>()
const headers = fixedKeys.map(field)
const columns = computed(() =>
  props.machines.map((machine) => ({
    machine,
    values: libraryValues(machine.data),
    bom: bomIds.value.get(machine.data.name),
  })),
)
const systems = computed(() =>
  libraryRows(
    matchingKeys(visible.value),
    sortKey.value === 'tires' || columns.value.some((column) => column.values.tires),
  ),
)
const checked = computed(() => new Set(chosen.value))
const all = computed(() => props.machines.every((m) => checked.value.has(m.id)))
const some = computed(() => props.machines.some((m) => checked.value.has(m.id)))
const maxPower = computed(() => Math.max(1, ...db.value.map((r) => Number(r.data.power || 0))))
const direction = computed(() => (ascending.value ? 'ascending' : 'descending'))

watch(
  () => props.machines,
  () => {
    if (viewport.value) viewport.value.scrollLeft = 0
  },
)

function selectPage() {
  const ids = new Set(props.machines.map((m) => m.id))
  chosen.value = all.value
    ? chosen.value.filter((id) => !ids.has(id))
    : [...new Set([...chosen.value, ...ids])]
}
function sort(key: string) {
  ascending.value = sortKey.value === key ? !ascending.value : true
  sortKey.value = key
  current.value = 1
}
function arrow(key: string) {
  if (key !== sortKey.value) return ArrowUpDown
  return ascending.value ? ArrowUp : ArrowDown
}
</script>

<template>
  <div ref="viewport" class="scroll grow model-scroll">
    <table class="models" aria-label="整机参数" :style="{ '--model-count': columns.length }">
      <colgroup>
        <col class="system-col" />
        <col class="section-col" />
        <col class="metric-col" />
        <col :span="columns.length" />
      </colgroup>
      <thead>
        <tr v-for="header in headers" :key="header.key">
          <th
            class="axis"
            scope="row"
            colspan="3"
            :aria-sort="sortKey === header.key ? direction : undefined"
          >
            <label v-if="header.key === 'name'" class="inline select-page">
              <input
                type="checkbox"
                title="全选本页"
                :checked="all"
                :indeterminate="some && !all"
                @change="selectPage"
              />全选本页
            </label>
            <button
              class="sort"
              :class="{ sorted: sortKey === header.key }"
              :title="'按' + header.label + '排序'"
              @click="sort(header.key)"
            >
              {{ header.label }}<component :is="arrow(header.key)" />
            </button>
          </th>
          <th
            v-for="{ machine, values, bom } in columns"
            :key="machine.id"
            scope="col"
            :class="{ picked: checked.has(machine.id) }"
            :title="values[header.key]"
            @click="inspect(machine)"
          >
            <template v-if="header.key === 'platform'">
              <span v-if="values.platform" class="platform-name">{{ values.platform }}</span>
              <span v-else class="dash">—</span>
            </template>
            <template v-else>
              <div class="model-heading">
                <input
                  type="checkbox"
                  :checked="checked.has(machine.id)"
                  :aria-label="'选择 ' + values.name"
                  @click.stop="toggle(machine.id)"
                />
                <button class="model-code" @click.stop="inspect(machine)">{{ values.name }}</button>
              </div>
              <button
                v-if="bom"
                class="link bom-link"
                :aria-label="'查看清单 ' + values.name"
                @click.stop="navigate(values.name, 'bom')"
              >
                清单 · {{ bom.version || '待核实' }} · {{ bom.items.length }} 行<ChevronRight />
              </button>
              <button
                v-else
                class="link bom-link missing"
                :aria-label="'补录清单 ' + values.name"
                @click.stop="navigate(values.name, 'import')"
              >
                补录清单<Plus />
              </button>
            </template>
          </th>
        </tr>
      </thead>
      <tbody v-for="system in systems" :key="system.key">
        <template v-for="(section, i) in system.sections" :key="section.name">
          <tr v-for="(row, j) in section.rows" :key="row.key">
            <th
              v-if="system.name && !i && !j"
              class="system"
              scope="rowgroup"
              rowspan="0"
              :colspan="section.name ? 1 : 2"
            >
              {{ system.name }}
            </th>
            <th
              v-if="section.name && !j"
              class="section"
              scope="row"
              :rowspan="section.rows.length"
            >
              {{ section.name }}
            </th>
            <th
              class="axis"
              scope="row"
              :colspan="system.name ? 1 : 3"
              :aria-sort="row.headings.some((f) => f.key === sortKey) ? direction : undefined"
            >
              <template v-for="(f, index) in row.headings" :key="f.key">
                <span v-if="index"> / </span>
                <button
                  class="sort"
                  :class="{ sorted: sortKey === f.key }"
                  :title="'按' + f.label + '排序'"
                  @click="sort(f.key)"
                >
                  {{ f.label }}<small v-if="f.unit">{{ f.unit }}</small>
                  <component :is="arrow(f.key)" />
                </button>
              </template>
            </th>
            <td
              v-for="{ machine, values } in columns"
              :key="machine.id"
              :class="{ picked: checked.has(machine.id) }"
              :title="values[row.key]"
              @click="inspect(machine)"
            >
              <span v-if="!values[row.key]" class="dash">—</span>
              <span v-else-if="row.key === 'power'" class="meter">
                <i><em :style="{ width: (100 * Number(values.power)) / maxPower + '%' }" /></i>
                {{ values.power }}
              </span>
              <span
                v-else-if="row.key === 'cab'"
                :class="['pill', { amber: values.cab.includes('安全架') }]"
              >
                {{ values.cab }}
              </span>
              <template v-else>{{ values[row.key] }}</template>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </div>
</template>
