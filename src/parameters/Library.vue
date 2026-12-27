<script setup lang="ts">
import { bomIds, navigate, showResources, updated } from './bridge'
import { computed, ref } from 'vue'
import {
  Plus,
  FileInput,
  Download,
  Columns3,
  Search,
  X,
  SlidersHorizontal,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronRight,
  ChevronLeft,
  Database,
  ChevronDown,
  Trash2,
  GitCompareArrows,
  ArrowRight,
  RefreshCw,
} from 'lucide-vue-next'
import {
  db,
  results,
  visible,
  current,
  applied,
  q,
  filters,
  showFilters,
  filterError,
  platforms,
  platformFilter,
  listFilter,
  queryIds,
  searchBusy,
  chosen,
  selected,
  page,
  open,
  inspect,
  edit,
  startExport,
  resetFilters,
  sortKey,
  ascending,
  matchingKeys,
  toggle,
  newRule,
  askDelete,
  refresh,
  guard,
  demo,
  toast,
} from './state'
import Rules from './Rules.vue'
const linked = computed(() =>
  results.value.map((m) => m.data.name).filter((name) => bomIds.value.has(name)),
)
const maintain = ref(false)
const per = ref(50),
  cols = computed(() => matchingKeys(visible.value))
const pages = computed(() => Math.max(1, Math.ceil(results.value.length / per.value)))
const slice = computed(() =>
  results.value.slice((current.value - 1) * per.value, current.value * per.value),
)
const checked = computed(() => new Set(chosen.value))
const all = computed(() => !!slice.value.length && slice.value.every((r) => checked.value.has(r.id)))
const maxPower = computed(() => Math.max(1, ...db.value.map((r) => Number(r.data.power || 0))))
function selectPage() {
  const ids = slice.value.map((r) => r.id)
  chosen.value = all.value
    ? chosen.value.filter((i) => !ids.includes(i))
    : [...new Set([...chosen.value, ...ids])]
}
function sort(k: string) {
  ascending.value = sortKey.value === k ? !ascending.value : true
  sortKey.value = k
  current.value = 1
}
function conditions() {
  showFilters.value = !showFilters.value
  if (showFilters.value && !filters.value.length) filters.value.push(newRule())
}
</script>
<template>
  <div class="pagehead">
    <h1>整机参数库</h1>
    <span class="count">{{ db.length }} 个机型</span>
    <button
      class="icon subtle"
      title="刷新本地数据"
      @click="
        guard(async () => {
          await refresh()
          updated++
          toast('已刷新')
        })
      "
    >
      <RefreshCw />
    </button>
    <div class="grow" />
    <button v-if="db.length" @click="open('columns')"><Columns3 />显示列</button>
    <button v-if="db.length" :disabled="searchBusy || !results.length" @click="startExport('filtered')">
      <Download />导出查询结果
    </button>
    <button :aria-expanded="maintain" @click="maintain = !maintain">数据维护<ChevronDown /></button>
  </div>
  <div class="row maintenance" v-if="maintain">
    <button @click="edit()"><Plus />新增机型</button>
    <button @click="open('batch')">批量录入</button>
    <button @click="open('increment')"><FileInput />增量导入</button>
    <button v-if="db.length" @click="startExport('all')"><Download />全部导出</button>
  </div>
  <template v-if="!db.length">
    <section class="welcome panel">
      <div class="welcome-copy">
        <div class="eyebrow"><Database /> {{ demo ? '示例库' : '本地数据库' }} · 暂无机型</div>
        <h2>建立你的整机参数库</h2>
        <p>录入首个机型，或从 Excel 批量导入。<br />只需填写机型，其他参数可随时补充。</p>
        <div class="row">
          <button @click="showResources()">整机资源库</button>
          <button class="primary" @click="edit()"><Plus />新增机型</button
          ><button @click="open('batch')"><FileInput />导入 Excel</button>
        </div>
      </div>
    </section>
  </template>
  <template v-else>
    <section class="panel library">
      <div class="tools row">
        <div class="search">
          <Search /><input
            v-model="q"
            id="search"
            aria-label="查询整机参数"
            placeholder="整机编码、总成号、发动机或参数关键词"
          /><button v-if="q" class="icon" @click="q = ''">
            <X /></button
          ><kbd v-else>Ctrl K</kbd>
        </div>
        <select aria-label="所属平台" v-model="platformFilter">
          <option :value="null">全部平台</option>
          <option value="">未标注</option>
          <option v-for="name in platforms" :value="name">{{ name }}</option>
        </select>
        <select aria-label="清单状态" v-model="listFilter">
          <option value="all">全部清单状态</option>
          <option value="linked">已关联清单</option>
          <option value="missing">待补清单</option>
        </select>
        <button :class="{ accent: showFilters || applied.length }" @click="conditions">
          <SlidersHorizontal />组合筛选 {{ applied.length || '' }}
        </button>
        <button
          class="link"
          v-if="q || filters.length || platformFilter !== null || listFilter !== 'all' || queryIds"
          @click="resetFilters()"
        >
          重置
        </button>
      </div>
      <div class="row result-links">
        <button v-if="queryIds" class="scope-chip" @click="queryIds = undefined">
          来自整机资源库 · {{ queryIds.size }} 台<X />
        </button>
        <span v-if="searchBusy">查询中…</span>
        <template v-else>
          <span
            >匹配 <b>{{ results.length }}</b> 台</span
          >
          <span
            >已关联清单 <b>{{ linked.length }}</b> 台</span
          >
          <span
            >待补清单 <b>{{ results.length - linked.length }}</b> 台</span
          >
        </template>
        <div class="grow" />
        <button v-if="linked.length" class="link" :disabled="searchBusy" @click="showResources(linked)">
          在整机资源库查看 {{ linked.length }} 台<ArrowRight />
        </button>
        <button v-else class="link" @click="showResources()">打开整机资源库<ArrowRight /></button>
      </div>
      <Rules v-if="showFilters" v-model="filters"
        ><div class="grow" />
        <button class="link" @click="filters = []">清空条件</button
        ><button @click="showFilters = false">收起</button></Rules
      >
      <div class="error" v-if="filterError">{{ filterError }}</div>
      <div class="scroll grow">
        <table class="models">
          <thead>
            <tr>
              <th class="check">
                <input type="checkbox" title="全选本页" :checked="all" @change="selectPage" />
              </th>
              <th
                v-for="f in cols"
                :class="{ pin: f.key === 'name', num: f.kind === 'number' }"
                @click="sort(f.key)"
              >
                {{ f.key === 'cab' ? '驾驶室 / 安全架' : f.label }} <small>{{ f.unit }}</small>
                <component :is="sortKey === f.key ? (ascending ? ArrowUp : ArrowDown) : ArrowUpDown" />
              </th>
              <th />
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="m in slice"
              :class="{ picked: checked.has(m.id) }"
              :key="m.id"
              @click="inspect(m)"
            >
              <td class="check" @click.stop="toggle(m.id)">
                <input
                  type="checkbox"
                  :checked="checked.has(m.id)"
                  :aria-label="'选择 ' + m.data.name"
                  @click.stop="toggle(m.id)"
                />
              </td>
              <td
                v-for="f in cols"
                :class="{ pin: f.key === 'name', num: f.kind === 'number' }"
                :title="m.data[f.key]"
              >
                <span class="dash" v-if="!m.data[f.key]">—</span>
                <template v-else-if="f.key === 'name'">
                  <button class="model-code" @click.stop="inspect(m)">{{ m.data.name }}</button>
                  <button
                    class="link bom-link"
                    v-if="bomIds.has(m.data.name)"
                    @click.stop="navigate(m.data.name, 'bom')"
                    :aria-label="'查看清单 ' + m.data.name"
                  >
                    清单 · {{ bomIds.get(m.data.name)?.version || '待核实' }} ·
                    {{ bomIds.get(m.data.name)?.items.length }} 行<ChevronRight />
                  </button>
                  <button
                    class="link bom-link missing"
                    v-else
                    @click.stop="navigate(m.data.name, 'import')"
                    :aria-label="'补录清单 ' + m.data.name"
                  >
                    补录清单<Plus />
                  </button>
                </template>
                <span class="meter" v-else-if="f.key === 'power'"
                  ><i><em :style="{ width: (100 * Number(m.data.power)) / maxPower + '%' }" /></i
                  >{{ m.data.power }}</span
                >
                <span
                  v-else-if="f.key === 'cab'"
                  :class="['pill', m.data.cab.includes('安全架') ? 'amber' : '']"
                  >{{ m.data.cab }}</span
                >
                <template v-else>{{ m.data[f.key] }}</template>
              </td>
              <td class="chev"><ChevronRight /></td>
            </tr>
          </tbody>
        </table>
        <div class="empty" v-if="!slice.length && !searchBusy">
          <Search />{{ filterError ? '请完善筛选条件' : '没有匹配的机型'
          }}<button @click="resetFilters">清除搜索和筛选</button>
        </div>
      </div>
      <div class="row pager">
        <span class="muted">点击机型查看参数，点击清单查看总成明细 · — 表示未填写</span>
        <div class="grow" />
        <select v-model="per" @change="current = 1">
          <option v-for="n in [25, 50, 100, 200]" :value="n">{{ n }} 条 / 页</option>
        </select>
        <button class="icon" :disabled="current === 1" @click="current--"><ChevronLeft /></button
        >{{ current }} / {{ pages
        }}<button class="icon" :disabled="current >= pages" @click="current++"><ChevronRight /></button>
      </div>
    </section>
    <div class="tray row" v-if="chosen.length">
      <b>已选 {{ chosen.length }} 个机型</b><button class="link" @click="chosen = []">清空</button>
      <div class="grow" />
      <button
        v-if="selected.length === 2 && selected.every((m) => bomIds.has(m.data.name))"
        @click="navigate(selected[0].data.name, 'compare', selected[1].data.name)"
      >
        对比整机清单
      </button>
      <button v-if="maintain" class="dangerlink" @click="askDelete(selected)"><Trash2 />删除</button>
      <button @click="startExport('selected')"><Download />选中导出</button>
      <button class="primary" @click="page = 1" :disabled="chosen.length < 2">
        <GitCompareArrows />对比机型
      </button>
    </div>
  </template>
</template>
