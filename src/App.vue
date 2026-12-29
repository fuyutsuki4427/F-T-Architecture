<script setup lang="ts">
import {
  ChevronRight,
  Plus,
  Copy,
  Save,
  X,
  Database,
  BookOpen,
  FolderOpen,
  ScanLine,
  Menu,
  Monitor,
  Sun,
  Moon,
} from 'lucide-vue-next'
import ParameterPanel from './ParameterPanel.vue'
import Engineering from './Engineering.vue'
import WorkbenchView from './components/WorkbenchView.vue'
import PlatformsView from './components/PlatformsView.vue'
import LibraryViews from './components/LibraryViews.vue'
import ImportView from './components/ImportView.vue'
import SwapDialogs from './components/SwapDialogs.vue'
import DetailDialogs from './components/DetailDialogs.vue'
import { nav } from './workbench/api.ts'
import { themePref, setTheme, type ThemePreference } from './workbench/theme.ts'
import { provideWorkbench } from './workbench/useWorkbench.ts'

const themeModes: readonly [ThemePreference, string, typeof Monitor][] = [
  ['system', '跟随系统主题', Monitor],
  ['light', '浅色模式', Sun],
  ['dark', '深色模式', Moon],
]

const {
  state,
  d,
  idx,
  page,
  dialog,
  toast,
  failure,
  mobile,
  error,
  base,
  dirty,
  libraryIds,
  parameterVisit,
  parameterPanel,
  entry,
  modalEl,
  pop,
  go,
  openRelated,
  editRule,
  openEditor,
  enter,
  engSave,
  sync,
  show,
} = provideWorkbench()
</script>
<template>
  <div v-if="!state" class="empty">{{ failure || '正在读取本机资源库…' }}</div>
  <div v-else class="shell">
    <aside :class="{ open: mobile }" aria-label="主导航">
      <div class="brand-row">
        <div class="brand">
          <svg viewBox="0 0 40 40" width="32" fill="none" aria-hidden="true">
            <path fill="#60d3b0" d="M2 4h37l-6 9H6zM15 16h10v17l-10 5z" />
            <path fill="#36a79c" d="M28 16h6l-6 10zM7 16h5v10z" /></svg
          >T-Architecture
        </div>
        <button class="icon drawer-close" aria-label="关闭导航菜单" @click="mobile = false">
          <X />
        </button>
      </div>
      <div class="navlabel">设计与分析</div>
      <template v-for="i in [0, 7, 1, 2, 3, 8, 9, 10, 11, 12, 4, 5, 6]" :key="i">
        <div class="navlabel" v-if="i === 8">工程分析</div>
        <div class="navlabel" v-if="i === 4">数据维护</div>
        <button
          class="nav"
          :class="{ active: page === i }"
          :aria-current="page === i ? 'page' : undefined"
          @click="go(i)"
        >
          <component :is="nav[i][1]" aria-hidden="true" />{{ nav[i][0] }}
        </button>
      </template>
      <div class="fill"></div>
      <div class="storage">
        <Database aria-hidden="true" />{{ d.demo ? '本机模拟库' : '本机正式库'
        }}<small>{{ d.boms.length }} 个整机配置 · {{ idx.byId.size }} 个总成</small>
      </div>
      <div class="ver"><i></i> 本地服务已连接 <span>v1.1.0</span></div>
    </aside>
    <div class="shade" v-if="mobile" @click="mobile = false"></div>
    <main>
      <header>
        <button
          class="icon hamburger"
          aria-label="打开导航菜单"
          :aria-expanded="mobile"
          @click="mobile = true"
        >
          <Menu /></button
        >整机设计 <ChevronRight aria-hidden="true" />
        <strong>{{ nav[page][0] }}</strong><span class="fill"></span>
        <span class="demo" v-if="d.demo"><ScanLine aria-hidden="true" />模拟环境 · 仅供试用</span
        ><span class="tag green" v-else>正式数据</span>
        <div class="theme-switch" role="group" aria-label="界面主题">
          <button
            v-for="[mode, tip, Icon] in themeModes"
            :key="mode"
            type="button"
            :title="tip"
            :aria-label="tip"
            :aria-pressed="themePref === mode"
            @click="setTheme(mode)"
          >
            <component :is="Icon" aria-hidden="true" />
          </button>
        </div>
        <button class="sub" @click="pop('使用说明')">
          <BookOpen aria-hidden="true" />使用说明
        </button>
      </header>
      <div class="content" :class="{ 'parameters-view': page === 7 }">
        <div v-if="page !== 7" class="title">
          <h1>{{ page === 0 ? '整机方案工作台' : nav[page][0] }}</h1>
          <template v-if="page === 0"
            ><span v-if="dirty" class="tag amber">未保存</span><span class="fill"></span>
            <button @click="pop('打开方案')"><FolderOpen />打开方案</button
            ><button :disabled="!base" @click="pop('保存方案')"><Save />保存</button>
            <button class="primary" :disabled="!base" @click="pop('复制到 NXTools')">
              <Copy />复制到 NXTools
            </button></template
          >
          <template v-if="page === 1"
            ><span class="fill"></span
            ><button class="primary" @click="go(5)"><Plus />导入清单</button></template
          >
          <template v-if="page === 2"
            ><span class="fill"></span
            ><button @click="pop('总成分类库')"><BookOpen />管理总成分类库</button></template
          >
          <template v-if="page === 6"
            ><span class="fill"></span
            ><button class="primary" @click="openEditor()"><Plus />新建平台</button></template
          >
          <template v-if="page === 4"
            ><span class="fill"></span><button @click="pop('总成分类库')"><BookOpen />总成分类库</button
            ><button @click="go(2)">图号检查事项</button
            ><button class="primary" @click="editRule()"><Plus />新增规则</button></template
          >
        </div>
        <div v-if="error && !dialog" class="notice">{{ error }}</div>
        <div v-if="!d.resourceEditing || !d.partVersions" class="notice">
          当前服务版本较旧。请先保存方案，重启本地服务后刷新页面，再修改资源或导入清单。
        </div>
        <ParameterPanel
          ref="parameterPanel"
          v-if="page === 7"
          :key="parameterVisit"
          :vehicle="entry"
          :ids="libraryIds"
          :state="d"
          @sync="sync"
          @show="show"
          @resources="openRelated(1, $event)"
        />
        <Engineering
          v-else-if="page >= 8"
          :key="page + '-' + entry"
          :section="page"
          :initial="entry"
          :state="d"
          :save="engSave"
          @view="show"
          @open="enter"
        />
        <WorkbenchView v-else-if="page === 0" />
        <PlatformsView v-else-if="page === 6" />
        <ImportView v-else-if="page === 5" />
        <LibraryViews v-else />
      </div>
    </main>
    <div v-if="dialog" class="overlay" @mousedown.self="pop()">
      <section
        ref="modalEl"
        tabindex="-1"
        class="modal"
        role="dialog"
        aria-modal="true"
        :aria-label="dialog"
        @keydown.esc="pop()"
      >
        <div class="cardtitle">
          <h2>{{ dialog }}</h2>
          <span class="fill"></span><button class="icon" aria-label="关闭" @click="pop()"><X /></button>
        </div>
        <div class="body">
          <div class="notice" v-if="error">{{ error }}</div>
          <SwapDialogs />
          <DetailDialogs />
        </div>
      </section>
    </div>
    <div class="toast" role="status" v-if="toast">{{ toast }}</div>
  </div>
</template>
