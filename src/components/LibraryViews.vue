<script setup lang="ts">
import { Search, ChevronRight, X, Tag, Pencil } from 'lucide-vue-next'
import VersionBadge from '../VersionBadge.vue'
import { parameterSummary } from '../vehicleQuery.ts'
import { unique, versions } from '../../server/domain.ts'
import { versionText } from '../workbench/api.ts'
import { useWorkbench } from '../workbench/useWorkbench.ts'

const {
  d,
  idx,
  checks,
  partVersions,
  partCategories,
  partCode,
  partAutoMatch,
  versionFilter,
  name,
  label,
  mod,
  page,
  q,
  group,
  only,
  size,
  a,
  b,
  libraryIds,
  paramStatus,
  go,
  load,
  vehicles,
  tableBoms,
  linkedParameters,
  openRelated,
  parts,
  allChecked,
  selectShown,
  editChecks,
  view,
  inspect,
  comp,
  editRule,
  filteredRules,
  openResource,
  enter,
  libTag,
  selectedRows,
  tagName,
  vehicleTag,
  origin,
  beginBind,
  beginBindModel,
} = useWorkbench()
</script>
<template>
  <section class="card">
    <div class="tools wrap">
      <button v-if="page === 1 && libraryIds" class="labelTag" @click="libraryIds = undefined">
        来自整机参数库 · {{ libraryIds.length }} 台 <X />
      </button>
      <template v-if="page === 3">
        <select
          v-for="j in [0, 1]"
          :key="j"
          :value="j ? b : a"
          @change="
            j
              ? (b = ($event.target as HTMLSelectElement).value)
              : (a = ($event.target as HTMLSelectElement).value)
          "
        >
          <option v-for="r in d.boms" :key="r.id" :value="r.id">
            {{ r.id }} · {{ versionText(r.version) }}
          </option>
        </select>
        <label class="checkbox"><input type="checkbox" v-model="only" />仅看不同</label></template
      >
      <div class="search">
        <Search /><input
          v-model="q"
          :placeholder="
            page === 1
              ? '整机编码、总成号、版本或参数关键词'
              : page === 2
                ? '搜索图号、分类、名称或检查事项'
                : '搜索分类、名称或图号'
          "
        />
      </div>
      <select v-if="page === 1 || page === 2" v-model="libTag" aria-label="平台筛选">
        <option value="*">全部平台</option>
        <option value="">未标注</option>
        <option v-for="t in d.platforms" :key="t.id" :value="t.id">{{ t.name }}</option>
      </select>
      <button
        v-if="(page === 1 || page === 2) && selectedRows.length"
        @click="beginBind(page === 1 ? 'vehicle' : 'part', selectedRows)"
      >
        批量标注 ({{ selectedRows.length }})
      </button>
      <button
        v-if="page === 1 && selectedRows.length"
        @click="beginBindModel(selectedRows)"
      >
        归属机型 ({{ selectedRows.length }})
      </button>
      <template v-if="page === 1">
        <select v-model="paramStatus" aria-label="参数状态">
          <option value="all">全部参数状态</option>
          <option value="linked">已有参数</option>
          <option value="missing">待补参数</option>
        </select>
        <button class="link" v-if="linkedParameters.length" @click="openRelated(7, linkedParameters)">
          查看对应参数 · {{ linkedParameters.length }} 台
        </button>
        <button class="link" v-else @click="go(7)">打开整机参数库</button>
      </template>
      <select v-if="page === 2" v-model="group">
        <option value="">全部模块</option>
        <option v-for="m in unique(d.dict.map((v) => v.module))" :key="m">{{ m }}</option>
      </select>
      <select v-if="page === 2" v-model="versionFilter" aria-label="总成版本筛选">
        <option value="*">全部版本</option>
        <option v-for="v in versions" :key="v">{{ v }}</option>
        <option value="">待核实</option>
      </select>
      <label v-if="page === 2" class="checkbox">
        <input type="checkbox" v-model="only" />仅看有检查事项
      </label>
      <span class="muted"
        >共
        {{ [0, tableBoms.length, parts.length, comp.length, filteredRules.length][page] }}
        条</span
      >
    </div>
    <div class="scroll library">
      <table v-if="page === 1">
        <thead>
          <tr>
            <th>
              <input
                type="checkbox"
                aria-label="全选已显示的整机"
                :checked="allChecked"
                @change="selectShown"
              />
            </th>
            <th>整机唯一编码</th>
            <th>所属机型</th>
            <th>所属平台</th>
            <th>当前版本</th>
            <th>总成行数</th>
            <th>整机参数</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="v in tableBoms.slice(0, size)" :key="v.id" @click="inspect(v)">
            <td @click.stop>
              <input
                type="checkbox"
                :aria-label="'选择 ' + v.id"
                v-model="selectedRows"
                :value="v.id"
              />
            </td>
            <td class="mono">{{ v.id }}</td>
            <td>
              <button class="labelTag" @click.stop="beginBindModel([v.id])">
                {{ vehicles.parameters.get(v.id)?.data.name || '未归属机型' }}
              </button>
            </td>
            <td>
              <button class="labelTag" @click.stop="beginBind('vehicle', [v.id])">
                <Tag />{{ tagName(vehicleTag(v.id)) }}
              </button>
            </td>
            <td><VersionBadge :version="v.version" /></td>
            <td>{{ v.items.length }}</td>
            <td>
              <button class="link" @click.stop="enter(7, v.id)">
                {{ vehicles.parameters.has(v.id) ? '查看参数' : '补录参数' }}
              </button>
              <small v-if="vehicles.parameters.has(v.id)" class="parameter-brief">{{
                parameterSummary(vehicles.parameters.get(v.id))
              }}</small>
            </td>
            <td>
              <button class="link" @click.stop="load(v)">创建方案</button>　<button
                class="link"
                @click.stop="inspect(v)"
              >
                明细及历史
              </button>
              <button
                class="resource-edit"
                :disabled="!d.resourceEditing"
                @click.stop="openResource(v)"
              >
                <Pencil />修改
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="page === 1 && !tableBoms.length" class="empty">
        没有符合条件的在产清单 <button @click="go(1)">清除筛选</button>
      </div>
      <table v-if="page === 2" class="parts-table">
        <thead>
          <tr>
            <th>
              <input
                type="checkbox"
                aria-label="全选已显示的总成"
                :checked="allChecked"
                @change="selectShown"
              />
            </th>
            <th>总成图号</th>
            <th>来源平台</th>
            <th>当前版本</th>
            <th>分类</th>
            <th>一级部件</th>
            <th>模块</th>
            <th>设计检查事项</th>
            <th>应用配置</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="id in parts.slice(0, size)" :key="id" @click="view(id)">
            <td @click.stop>
              <input
                type="checkbox"
                :aria-label="'选择 ' + id"
                v-model="selectedRows"
                :value="id"
              />
            </td>
            <td class="mono">{{ id }}</td>
            <td>
              <button class="labelTag" @click.stop="beginBind('part', [id])">
                <Tag />{{ tagName(origin(id)) }}
              </button>
            </td>
            <td><VersionBadge :version="partVersions.get(id)" /></td>
            <td>
              <span class="mono">{{ partCode(id) || '—' }}</span>
              <span v-if="partAutoMatch(id)?.kind === 'exact'" class="tag green manual-cat-tag">
                精确
              </span>
              <span
                v-else-if="partAutoMatch(id)?.kind === 'extra'"
                class="tag grey manual-cat-tag"
                :title="'通过附加分类号 ' + partAutoMatch(id)?.matchedCode + ' 归入'"
              >
                +{{ partAutoMatch(id)?.matchedCode }}
              </span>
              <span v-else-if="partCategories.has(id)" class="tag blue manual-cat-tag">手动</span>
            </td>
            <td>{{ label(id) }}</td>
            <td>{{ mod(id) }}</td>
            <td>
              <button class="link" :disabled="!d.partChecks" @click.stop="editChecks(id)">
                {{ checks.has(id) ? checks.get(id)?.length + ' 条 · 编辑' : '添加事项' }}
              </button>
            </td>
            <td>
              <button class="link">{{ idx.byId.get(id)?.length }} 个配置 <ChevronRight /></button>
            </td>
            <td>
              <button
                class="resource-edit"
                :disabled="!d.resourceEditing || !d.partVersions"
                @click.stop="openResource(id)"
              >
                <Pencil />修改
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="page === 2 && !parts.length" class="empty">没有符合筛选条件的总成</div>
      <table v-if="page === 3">
        <thead>
          <tr>
            <th>分类</th>
            <th>总成名称</th>
            <th>{{ a }} · {{ tagName(vehicleTag(a)) }}</th>
            <th>{{ b }} · {{ tagName(vehicleTag(b)) }}</th>
            <th>对比</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in comp" :key="r.c">
            <td>{{ r.c }}</td>
            <td>{{ name(r.c) }}</td>
            <td class="mono">{{ r.x.join('、') || '未列' }}</td>
            <td class="mono">{{ r.y.join('、') || '未列' }}</td>
            <td>
              <span :class="['tag', r.equal ? 'green' : 'amber']">{{
                r.equal ? '相同' : '差异'
              }}</span>
            </td>
          </tr>
        </tbody>
      </table>
      <table v-if="page === 4">
        <thead>
          <tr>
            <th>分类 A</th>
            <th>分类 B</th>
            <th>关系</th>
            <th>设计检查事项 · 初始规则待审核</th>
            <th>维护</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in filteredRules" :key="r.a + '-' + r.b" @click="editRule(r)">
            <td>{{ r.a }} {{ name(r.a) }}</td>
            <td>{{ r.b }} {{ name(r.b) }}</td>
            <td>
              <span class="tag blue">{{ r.kind }}</span>
            </td>
            <td>{{ r.check }}</td>
            <td><button class="link">编辑</button></td>
          </tr>
        </tbody>
      </table>
      <button
        class="loadmore"
        v-if="size < (page === 1 ? tableBoms.length : page === 2 ? parts.length : 0)"
        @click="size += 100"
      >
        加载更多
      </button>
    </div>
  </section>
</template>
