<script setup lang="ts">
import { bomIds, navigate, showResources, updated } from './bridge'
import { computed, ref } from 'vue'
import {
  Plus,
  FileInput,
  Download,
  Rows3,
  Search,
  X,
  SlidersHorizontal,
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
  edit,
  startExport,
  resetFilters,
  newRule,
  askDelete,
  refresh,
  guard,
  demo,
  toast,
} from './state'
import Rules from './Rules.vue'
import LibraryTable from './LibraryTable.vue'
const linkedModels = computed(() =>
  results.value.filter((m) => (m.codes ?? []).some((c) => bomIds.value.has(c))),
)
const linkedCodes = computed(() => [
  ...new Set(results.value.flatMap((m) => (m.codes ?? []).filter((c) => bomIds.value.has(c)))),
])
const firstBom = (m: (typeof selected.value)[number]) =>
  (m.codes ?? []).find((c) => bomIds.value.has(c))
const maintain = ref(false)
const per = ref(50)
const pages = computed(() => Math.max(1, Math.ceil(results.value.length / per.value)))
const slice = computed(() =>
  results.value.slice((current.value - 1) * per.value, current.value * per.value),
)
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
    <button v-if="db.length" @click="open('columns')"><Rows3 />显示参数</button>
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
            placeholder="机型、整机唯一编码、总成号、发动机或参数关键词"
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
            >匹配 <b>{{ results.length }}</b> 个机型</span
          >
          <span
            >已关联清单 <b>{{ linkedModels.length }}</b> 个机型（{{ linkedCodes.length }} 台整机）</span
          >
          <span
            >待补清单 <b>{{ results.length - linkedModels.length }}</b> 个机型</span
          >
        </template>
        <div class="grow" />
        <button
          v-if="linkedCodes.length"
          class="link"
          :disabled="searchBusy"
          @click="showResources(linkedCodes)"
        >
          在整机资源库查看 {{ linkedCodes.length }} 台<ArrowRight />
        </button>
        <button v-else class="link" @click="showResources()">打开整机资源库<ArrowRight /></button>
      </div>
      <Rules v-if="showFilters" v-model="filters"
        ><div class="grow" />
        <button class="link" @click="filters = []">清空条件</button
        ><button @click="showFilters = false">收起</button></Rules
      >
      <div class="error" v-if="filterError">{{ filterError }}</div>
      <LibraryTable v-if="slice.length" :machines="slice" />
      <div v-else class="scroll grow">
        <div class="empty" v-if="!searchBusy">
          <Search />{{ filterError ? '请完善筛选条件' : '没有匹配的机型'
          }}<button @click="resetFilters">清除搜索和筛选</button>
        </div>
      </div>
      <div class="row pager">
        <span class="muted">点击参数名排序，点击机型查看详情 · — 表示未填写</span>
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
        v-if="selected.length === 2 && selected.every((m) => firstBom(m))"
        @click="navigate(firstBom(selected[0])!, 'compare', firstBom(selected[1])!)"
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
