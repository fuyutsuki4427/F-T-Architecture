<script setup lang="ts">
import {
  Tractor,
  ChevronRight,
  ChevronDown,
  Search,
  ArrowRightLeft,
  Plus,
  Undo2,
  Info,
  Layers,
  Network,
  Tag,
  Pencil,
} from 'lucide-vue-next'
import Machine from '../Machine.vue'
import DrawingChecks from '../DrawingChecks.vue'
import { unique } from '../../server/domain.ts'
import { panelModes, scopeChoices, statusClass, versionText } from '../workbench/api.ts'
import { useWorkbench } from '../workbench/useWorkbench.ts'

const {
  d,
  idx,
  checks,
  partCode,
  name,
  label,
  q,
  group,
  tab,
  only,
  base,
  items,
  focus,
  undo,
  planScope,
  say,
  pop,
  go,
  select,
  pin,
  examples,
  openExample,
  edges,
  effects,
  changes,
  changed,
  edgeList,
  evidence,
  display,
  source,
  modules,
  replace,
  rollback,
  view,
  archived,
  matched,
  paths,
  showSet,
  panelMode,
  setPanelMode,
  warnings,
  enter,
  editChecks,
  targetTag,
  tagName,
  origin,
  relation,
  uses,
  totals,
  editTarget,
} = useWorkbench()
</script>
<template>
  <div v-for="(m, mi) in warnings" :key="mi" class="notice">{{ m }}</div>
  <div v-if="!base" class="card empty">
    选择量产配置开始搭建方案 <button @click="go(1)">整机资源库</button
    ><button @click="go(5)">导入清单</button>
  </div>
  <template v-else>
    <div class="baseline">
      <span>参考整机</span
      ><button class="selector" @click="pop('选择参考整机')">
        <Tractor />{{ base.id }}<ChevronDown />
      </button>
      <button class="targetTag" @click="editTarget" title="切换方案目标平台">
        <Tag />目标平台 · {{ tagName(targetTag) }}<ChevronDown />
      </button>
      <span class="version">版本 {{ versionText(base.version) }}</span
      ><span class="tag amber" v-if="archived">基准已变化</span><span class="fill"></span>
      <span class="stat-chip"
        >方案总成 <b>{{ items.length }}</b></span
      ><span class="stat-chip" :class="{ 'has-changes': changes.length > 0 }"
        >已变更 <b>{{ changes.length }}</b></span
      >
      <button
        class="icon"
        title="撤销上一次修改"
        aria-label="撤销上一次修改"
        @click="rollback"
        :disabled="!undo.length"
      >
        <Undo2 />
      </button>
    </div>
    <div class="workspace">
      <section class="col" :class="{ 'panel-hidden': panelMode === 'hidden' }">
        <div class="card machine-card">
          <div class="cardtitle machine-title">
            <h2><Layers />三维总成</h2>
            <span class="fill"></span>
            <div v-if="panelMode !== 'hidden'" class="legend">
              <span class="legend-item"><i class="swatch-active"></i>当前总成</span>
              <span class="legend-item"><i class="swatch-related"></i>直接关联</span>
              <span class="legend-item"><i class="swatch-changed"></i>已变更</span>
            </div>
            <div class="panel-modes" role="group" aria-label="三维总成显示方式">
              <button
                v-for="[m, title] in panelModes"
                :key="m"
                :aria-pressed="panelMode === m"
                @click="setPanelMode(m)"
              >
                {{ title }}
              </button>
            </div>
          </div>
          <div v-if="panelMode !== 'hidden'">
            <div class="casebar" v-if="examples.length" aria-label="模拟案例">
              <span>模拟案例</span>
              <button
                v-for="c in examples"
                :key="c.id"
                :aria-pressed="base.id === c.id"
                :title="c.id"
                @click="openExample(c.id)"
              >
                {{ c.title }}
              </button>
            </div>
            <Machine
              :compact="panelMode === 'compact'"
              :reference="base.id"
              :selected="partCode(focus)"
              :available="source"
              :targets="edges.map((e) => e.target)"
              :changed="changed"
              :focus="focus"
              :items="items"
              :category-of="partCode"
              @select="pin"
              @choose="select"
            />
          </div>
        </div>
        <div class="card listcard">
          <div class="cardtitle">
            <h2>
              方案清单 <small>{{ display.length }}</small>
            </h2>
            <span class="fill"></span
            ><label class="checkbox"><input type="checkbox" v-model="only" />仅看变更</label
            ><button class="sub" @click="replace('')"><Plus />添加总成</button>
          </div>
          <div class="counts">
            <button
              v-for="(scope, i) in scopeChoices"
              :key="scope"
              :class="['tag', ['green', 'blue', 'grey'][i]]"
              :aria-pressed="planScope === scope"
              @click="planScope = planScope === scope ? '' : scope"
            >
              {{ scope }} {{ [totals.same, totals.cross, totals.unknown][i] }}</button
            ><button class="link" v-if="planScope" @click="planScope = ''">显示全部</button
            ><small v-if="!targetTag">选择目标平台后可判断来源</small>
          </div>
          <div class="tools">
            <div class="search">
              <Search /><input placeholder="搜索图号、分类或名称" v-model="q" />
            </div>
            <select v-model="group">
              <option value="">全部模块</option>
              <option v-for="m in modules" :key="m">{{ m }}</option>
            </select>
          </div>
          <div class="scroll list">
            <table>
              <thead>
                <tr>
                  <th>分类</th>
                  <th>总成名称</th>
                  <th>总成图号</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="{ id, i } in display"
                  :key="i"
                  tabindex="0"
                  :class="{ sel: id === focus }"
                  @click="select(id)"
                  @keydown.enter.prevent="select(id)"
                  @keydown.space.prevent="select(id)"
                >
                  <td>
                    <code>{{ partCode(id) || '—' }}</code>
                  </td>
                  <td>
                    {{ label(id) }}
                    <span v-if="changed.includes(partCode(id))" class="tag amber">变更</span>
                  </td>
                  <td class="mono">
                    {{ id
                    }}<small class="origin" :class="{ cross: relation(id) === '跨平台' }"
                      >{{ tagName(origin(id)) }} · {{ relation(id) }}</small
                    >
                  </td>
                  <td><button class="link" @click.stop="replace(id, i)">替换</button></td>
                </tr>
              </tbody>
            </table>
            <div class="empty" v-if="!display.length">无符合条件的总成</div>
          </div>
        </div>
      </section>
      <section class="card side">
        <div class="twotabs" role="tablist" aria-label="右侧分析面板">
          <button
            role="tab"
            :aria-selected="tab === '结构示意'"
            :class="{ chosen: tab === '结构示意' }"
            @click="tab = '结构示意'"
          >
            <Network />总成联动</button
          ><button
            role="tab"
            :aria-selected="tab === '变更影响'"
            :class="{ chosen: tab === '变更影响' }"
            @click="tab = '变更影响'"
          >
            变更影响 <em>{{ changes.length }}</em>
          </button>
        </div>
        <template v-if="tab === '结构示意'">
          <div class="selected">
            <div class="line">
              <span class="badge">{{ partCode(focus) || '?' }}</span><strong>{{
                label(focus)
              }}</strong>
            </div>
            <div class="line">
              <button class="link mono" @click="view(focus)">{{ focus }}</button><span
                class="fill"
              ></span
              ><button class="compact" @click="replace(focus)"><ArrowRightLeft />替换</button>
            </div>
            <DrawingChecks :id="focus" :index="checks" title="当前图号" />
            <div class="focus-actions">
              <button class="link" @click="enter(8, focus)">接口档案</button>
              <button class="link" @click="enter(9, focus)">更改影响分析</button>
              <button
                v-if="d.partChecks && idx.byId.has(focus)"
                class="link check-link"
                @click="editChecks(focus)"
              >
                <Pencil />{{ checks.has(focus) ? '编辑' : '添加' }}图号检查事项
              </button>
            </div>
          </div>
          <div class="sourcebar">
            <Tag />来源 · {{ tagName(origin(focus))
            }}<span
              class="tag"
              :class="
                relation(focus) === '同平台'
                  ? 'green'
                  : relation(focus) === '跨平台'
                    ? 'blue'
                    : 'grey'
              "
              >{{ relation(focus) }}</span
            ><span class="fill"></span
            ><button class="link" v-if="targetTag" @click="view(focus)">
              目标平台 {{ uses(focus) }} 个配置
            </button>
          </div>
          <button v-if="edges.length" class="bundle" @click="showSet">
            <Layers />整组同配 · {{ matched?.refs.length || 0 }} 个配置<span class="fill"></span
            >追溯配套件<ChevronRight />
          </button>
          <div class="sectiontitle">
            直接关联 · {{ edges.length }}<span class="fill"></span
            ><small>同配数 / 来源配置数</small>
          </div>
        </template>
        <template v-else>
          <div class="pad" v-if="!changes.length">
            暂无变更。替换左侧任一总成，查看所有改动涉及的关联项。
          </div>
          <div class="delta" v-for="ch in changes" :key="ch.c + ch.kind">
            <b>{{ ch.kind }} · {{ name(ch.c) }}</b
            ><small>{{ ch.from.join('、') || '—' }} → {{ ch.to.join('、') || '—' }}</small>
            <DrawingChecks
              v-for="id in unique([...ch.from, ...ch.to])"
              :key="id"
              :id="id"
              :index="checks"
              :title="ch.to.includes(id) ? '方案件' : '原件'"
            />
          </div>
          <div v-if="changes.length" class="sectiontitle">
            需复核的直接关系 · {{ effects.out.length }}
          </div>
        </template>
        <div class="edges">
          <button
            class="edge"
            v-for="(e, ei) in edgeList"
            :key="e.source + '-' + e.target + '-' + e.id + '-' + ei"
            @click="e.status === '源件移除' ? say(e.check) : evidence(e)"
          >
            <div class="line">
              <code>{{ e.target }}</code><b>{{ name(e.target) }}</b
              ><span class="fill"></span
              ><span class="tag" :class="statusClass(e.status)">{{ e.status }}</span>
            </div>
            <div class="line">
              <small
                >{{ tab === '变更影响' ? partCode(e.source) + ' → ' : '' }}{{ e.kind }} ·
                {{ e.id || '未列出' }}</small
              ><span class="fill"></span><small>{{ e.n }} / {{ e.total }}</small
              ><ChevronRight />
            </div>
          </button>
          <div class="pad muted" v-if="tab === '结构示意' && !edges.length">
            该分类暂未维护联动规则。<button class="link" @click="go(4)">维护关联</button>
          </div>
        </div>
        <div v-if="tab === '变更影响' && paths.length" class="pad">
          <b>间接关联 · 两级路径</b>
          <details v-for="(p, pi) in paths" :key="p.c + '-' + p.via + '-' + p.end + '-' + pi">
            <summary>{{ p.c }} → {{ p.via }} → {{ p.end }} {{ name(p.end) }}</summary>
            <small>{{ name(p.via) }} → {{ name(p.end) }} · {{ p.check }}</small>
          </details>
        </div>
        <div class="hint">
          <Info />历史同配只表示两件在同一配置中出现。点击关系可查搭配明细与设计注意事项。
        </div>
      </section>
    </div>
  </template>
</template>
