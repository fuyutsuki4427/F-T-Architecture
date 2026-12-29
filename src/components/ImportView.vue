<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-vue-next'
import PlatformPicker from '../PlatformPicker.vue'
import VersionBadge from '../VersionBadge.vue'
import { versions } from '../../server/domain.ts'
import { versionText } from '../workbench/api.ts'
import { useWorkbench } from '../workbench/useWorkbench.ts'

const {
  d,
  dict,
  name,
  busy,
  pop,
  form,
  previous,
  delta,
  submit,
  platforms,
  importTag,
  vehicleTag,
  tagName,
  origin,
  inlineCreate,
  importStep,
  defaultPartVersion,
  partPlatformOverrides,
  vehicleIdError,
  guideRows,
  guideSummary,
  setDefaultPartVersion,
  setPartVersionOverride,
  setPartPlatformOverride,
  setPartCategoryOverride,
  updateGuideLine,
  removeGuideLine,
  applyAllQuickFixes,
  fillUnlabeledPlatformsWithMachine,
  toggleReviewed,
  confirmAllReviewRows,
  goImportStep,
} = useWorkbench()

type Step2Filter = 'attention' | 'error' | 'new' | 'all'
const step2Filter = ref<Step2Filter>('attention')
const showMetaSupplement = ref(false)
const pinnedRowKeys = ref(new Set<number>())

watch(importStep, (step) => {
  pinnedRowKeys.value = new Set()
  if (step !== 2) {
    showMetaSupplement.value = false
    return
  }
  showMetaSupplement.value = !form.value.id || !!vehicleIdError.value || !form.value.version
  if (guideSummary.value.errorCount + guideSummary.value.reviewCount > 0)
    step2Filter.value = 'attention'
  else if (guideSummary.value.newCount > 0) step2Filter.value = 'new'
  else step2Filter.value = 'all'
})

watch(step2Filter, () => {
  pinnedRowKeys.value = new Set()
})

watch(vehicleIdError, (err) => {
  if (importStep.value === 2 && err) showMetaSupplement.value = true
})

function pinRow(key: number) {
  if (pinnedRowKeys.value.has(key)) return
  const next = new Set(pinnedRowKeys.value)
  next.add(key)
  pinnedRowKeys.value = next
}

function handleGuideInput(key: number, value: string) {
  pinRow(key)
  updateGuideLine(key, value)
}

function handleCategorySelect(key: number, partId: string, catCode: string) {
  pinRow(key)
  setPartCategoryOverride(partId, catCode)
}

const dictGroups = computed(() => {
  const byModule = new Map<string, typeof d.value.dict>()
  for (const c of d.value.dict) {
    const arr = byModule.get(c.module) ?? []
    arr.push(c)
    byModule.set(c.module, arr)
  }
  return [...byModule.entries()].sort((a, b) => a[0].localeCompare(b[0], 'zh-CN'))
})

const filteredStep2Rows = computed(() => {
  const pinned = pinnedRowKeys.value
  if (step2Filter.value === 'error')
    return guideRows.value.filter((r) => r.status === 'error' || pinned.has(r.key))
  if (step2Filter.value === 'attention')
    return guideRows.value.filter(
      (r) => r.status === 'error' || r.status === 'review' || pinned.has(r.key),
    )
  if (step2Filter.value === 'new')
    return guideRows.value.filter((r) => r.isNew || pinned.has(r.key))
  return guideRows.value
})

const effectiveMachinePlatformId = computed(
  () => importTag.value || (previous.value ? vehicleTag(form.value.id) : ''),
)

const effectiveMachinePlatformText = computed(() => {
  if (importTag.value) return tagName(importTag.value)
  if (previous.value) {
    const existingPlatform = vehicleTag(form.value.id)
    if (existingPlatform) return `保留原平台（${tagName(existingPlatform)}）`
  }
  return tagName('')
})

const newAssemblyPreview = computed(() => {
  const seen = new Set<string>()
  return guideRows.value.filter((r) => {
    if (!r.isNew || seen.has(r.id)) return false
    seen.add(r.id)
    return true
  })
})

const selectedModelName = computed(() => {
  if (form.value.modelId === null) return '暂不归属机型'
  return d.value.parameters.find((m) => m.id === form.value.modelId)?.data.name || '已删除机型'
})

const canEnterStep3 = computed(
  () =>
    !busy.value &&
    !!d.value.resourceEditing &&
    !!form.value.id &&
    !vehicleIdError.value &&
    !!form.value.version &&
    guideRows.value.length > 0 &&
    guideRows.value.length <= 500 &&
    guideSummary.value.errorCount === 0,
)

const step3Blocker = computed(() => {
  if (!d.value.resourceEditing) return '当前服务版本较旧，暂不可导入'
  if (!guideRows.value.length) return '请先粘贴总成号列'
  if (guideRows.value.length > 500) return '单次导入上限 500 行，请删减后再继续'
  if (guideSummary.value.errorCount > 0)
    return `还有 ${guideSummary.value.errorCount} 条异常项须修正或删除`
  if (!form.value.id) return '请补填整机唯一编码'
  if (vehicleIdError.value) return vehicleIdError.value
  if (!form.value.version) return '请选择整机当前版本（S / S转A / A）'
  return ''
})

function platformSelectValue(partId: string) {
  return Object.prototype.hasOwnProperty.call(partPlatformOverrides.value, partId)
    ? partPlatformOverrides.value[partId]
    : '__default__'
}

function relationLabel(resolvedPlatformId: string) {
  if (!effectiveMachinePlatformId.value || !resolvedPlatformId) return '未判定'
  return resolvedPlatformId === effectiveMachinePlatformId.value ? '同平台' : '跨平台'
}
</script>

<template>
  <div class="notice" v-if="d.demo">
    当前为模拟库，请仅粘贴测试数据。真实验证请单独启动空白正式库。
  </div>

  <nav class="import-stepper" aria-label="整机导入引导步骤">
    <button
      type="button"
      class="import-step"
      :class="{ active: importStep === 1, done: importStep > 1 }"
      @click="goImportStep(1)"
    >
      <span class="step-num"><Check v-if="importStep > 1" /><template v-else>1</template></span>
      <span class="step-copy">
        <strong>填写整机与粘贴总成号</strong>
        <small>{{ guideSummary.total ? `已粘贴 ${guideSummary.total} 行` : '输入基础信息并粘贴清单' }}</small>
      </span>
    </button>
    <button
      type="button"
      class="import-step"
      :class="{ active: importStep === 2, done: importStep > 2 }"
      :disabled="!guideSummary.total"
      @click="goImportStep(2)"
    >
      <span class="step-num"><Check v-if="importStep > 2" /><template v-else>2</template></span>
      <span class="step-copy">
        <strong>核对补全与新总成版本</strong>
        <small v-if="guideSummary.errorCount" class="step-warn">
          {{ guideSummary.errorCount }} 条异常 · {{ guideSummary.reviewCount }} 条待复核
        </small>
        <small v-else-if="guideSummary.reviewCount">
          {{ guideSummary.reviewCount }} 条待复核 · {{ guideSummary.newCount }} 个新总成
        </small>
        <small v-else>
          新总成 {{ guideSummary.newCount }} 个（默认全{{ defaultPartVersion }}）
        </small>
      </span>
    </button>
    <button
      type="button"
      class="import-step"
      :class="{ active: importStep === 3 }"
      :disabled="!canEnterStep3"
      @click="goImportStep(3)"
    >
      <span class="step-num">3</span>
      <span class="step-copy">
        <strong>确认差异并入库</strong>
        <small>{{ previous ? '核对覆盖变更' : '核对新增配置与版本' }}</small>
      </span>
    </button>
  </nav>

  <!-- Step 1: 填写整机基础信息并粘贴总成号列 -->
  <div v-if="importStep === 1" class="importgrid">
    <div class="card pad">
      <h2>步骤 1 / 3 · 填写整机并粘贴总成号</h2>
      <p class="muted">
        从 PLM 或 Excel 复制一列总成图号粘贴到下方。粘贴完成后将自动筛出异常和待复核条目，引导你逐项补全信息。
      </p>

      <label>
        整机唯一编码
        <input
          v-model.trim="form.id"
          maxlength="80"
          spellcheck="false"
          placeholder="例如 TEST-001"
        />
        <small v-if="vehicleIdError" class="red">{{ vehicleIdError }}</small>
        <small v-else-if="previous" class="amber-note">
          库内已有此整机（当前版本 {{ versionText(previous.version) }}，{{ previous.items.length }} 行），导入后将更新其清单并保留历史快照
        </small>
        <small v-else-if="form.id">将作为新在产整机配置入库</small>
      </label>

      <div class="import-field">
        <span class="field-label">整机当前版本</span>
        <div class="import-seg" role="group" aria-label="整机当前版本">
          <button
            v-for="v in versions"
            :key="v"
            type="button"
            :class="{ active: form.version === v }"
            @click="form.version = v"
          >
            {{ v }}
          </button>
        </div>
      </div>

      <label>
        所属机型（选填）
        <select v-model="form.modelId" :disabled="busy">
          <option :value="null">暂不归属机型</option>
          <option v-for="m in d.parameters" :key="m.id" :value="m.id">
            {{ m.data.name }}{{ m.data.platform ? ' · ' + m.data.platform : '' }}
          </option>
        </select>
      </label>

      <div class="import-field">
        <span class="field-label">整机所属平台</span>
        <PlatformPicker
          :busy="busy"
          :tags="d.platforms"
          v-model="importTag"
          :create="inlineCreate"
        />
        <small v-if="previous && !importTag && vehicleTag(form.id)">
          留空将保留原平台（{{ tagName(vehicleTag(form.id)) }}）；如需清除平台请在整机资源库中操作。
        </small>
      </div>

      <div class="import-field">
        <span class="field-label">新添加总成默认版本</span>
        <div class="import-seg" role="group" aria-label="新添加总成默认版本">
          <button
            type="button"
            :class="{ active: defaultPartVersion === 'A' }"
            @click="setDefaultPartVersion('A')"
          >
            全 A（默认）
          </button>
          <button
            type="button"
            :class="{ active: defaultPartVersion === 'S' }"
            @click="setDefaultPartVersion('S')"
          >
            全 S
          </button>
        </div>
        <small>
          本次新入库的总成默认设为 <b>{{ defaultPartVersion }}</b>，可一键切为全 S，下一步也可逐条手动改 A / S / S转A；已有总成沿用原版本。
        </small>
      </div>

      <label>
        总成号列
        <textarea
          rows="9"
          v-model="form.raw"
          placeholder="在此处按 Ctrl + V，每行一个总成图号"
        ></textarea>
      </label>

      <div class="import-actions">
        <button
          type="button"
          class="primary"
          :disabled="!guideSummary.total || busy"
          @click="goImportStep(2)"
        >
          下一步：核对补全与设置版本
          <ArrowRight />
        </button>
      </div>
    </div>

    <div class="card">
      <div class="cardtitle">
        <h2>粘贴识别概览 · {{ guideSummary.total }} 行</h2>
        <span class="fill"></span>
        <span class="tag amber" v-if="previous">
          已有 {{ versionText(previous.version) }} → {{ form.version || '待选版本' }}
        </span>
      </div>

      <div v-if="!guideSummary.total" class="import-empty-guide">
        <h3>三步完成整机资源导入</h3>
        <ol>
          <li><strong>填写整机并粘贴总成号列</strong>：支持直接从 PLM / Excel 粘贴，单次上限 500 行。</li>
          <li><strong>逐项引导补全异常与复核项</strong>：自动识别表头、多余列、已更正图号、未识别分类、格式待核及未标注平台，支持行内直接修正与补全。</li>
          <li><strong>统一或逐条确认新总成版本</strong>：新总成默认全 A，可一键切换全 S，也可在引导阶段逐项修改后确认差异入库。</li>
        </ol>
      </div>

      <template v-else>
        <div class="import-kpi-bar">
          <span class="tag" :class="guideSummary.errorCount ? 'danger' : 'green'">
            异常 {{ guideSummary.errorCount }}
          </span>
          <span class="tag" :class="guideSummary.reviewCount ? 'amber' : 'grey'">
            待复核 {{ guideSummary.reviewCount }}
          </span>
          <span class="tag blue">
            新总成 {{ guideSummary.newCount }}（默认全{{ defaultPartVersion }}）
          </span>
          <span class="tag grey">库内已有 {{ guideSummary.existingCount }}</span>
        </div>

        <div class="import-banner danger" v-if="guideSummary.errorCount">
          <AlertTriangle />
          <span>
            发现 <b>{{ guideSummary.errorCount }}</b> 条异常和 <b>{{ guideSummary.reviewCount }}</b> 条待复核项，请点击「下一步」进入引导补全与修正。
          </span>
        </div>
        <div class="import-banner amber" v-else-if="guideSummary.reviewCount">
          <AlertTriangle />
          <span>
            图号格式已通过基础校验，另有 <b>{{ guideSummary.reviewCount }}</b> 条待复核项（如表外分类、重复行或平台未标注），建议进入下一步核对补全。
          </span>
        </div>
        <div class="import-banner green" v-else>
          <CheckCircle2 />
          <span>
            全部 {{ guideSummary.total }} 行识别正常。进入下一步可检查或微调 {{ guideSummary.newCount }} 个新总成的版本。
          </span>
        </div>

        <div class="scroll library">
          <table>
            <thead>
              <tr>
                <th>行</th>
                <th>图号</th>
                <th>分类</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in guideRows" :key="r.key">
                <td>{{ r.row }}</td>
                <td class="mono">
                  {{ r.id || '（空行）' }}
                  <small v-if="!r.invalid">
                    {{ tagName(r.resolvedPlatformId) }} · {{ relationLabel(r.resolvedPlatformId) }}
                  </small>
                </td>
                <td>{{ r.invalid ? '—' : name(r.c) }}</td>
                <td>
                  <span v-if="r.status === 'error'" class="tag danger">
                    {{ r.flags.join(' · ') }}
                  </span>
                  <span v-else-if="r.status === 'review'" class="tag amber">
                    {{ r.flags.join(' · ') }}
                  </span>
                  <span v-else-if="r.isNew" class="tag blue">
                    新总成 · {{ r.effectiveVersion }}
                  </span>
                  <span v-else class="tag green">通过</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>
  </div>

  <!-- Step 2: 逐项引导核对异常/复核项 & 设定新总成版本 -->
  <section v-else-if="importStep === 2" class="card import-guide-card">
    <div class="cardtitle">
      <h2>步骤 2 / 3 · 核对补全异常与复核项，并确认新总成版本</h2>
      <span class="fill"></span>
      <span class="tag" :class="guideSummary.errorCount ? 'danger' : 'green'">
        异常 {{ guideSummary.errorCount }}
      </span>
      <span class="tag" :class="guideSummary.unconfirmedReviewCount ? 'amber' : 'grey'">
        待复核 {{ guideSummary.unconfirmedReviewCount }} / {{ guideSummary.reviewCount }}
      </span>
      <span class="tag blue">新总成 {{ guideSummary.newCount }}</span>
    </div>

    <div class="import-banner danger" v-if="guideSummary.errorCount">
      <AlertTriangle />
      <span>
        以下异常行包含非纯图号或已更正图号，请直接在表格中修正图号、点击快捷建议或删除无关行，异常清零后即可进入差异确认。
      </span>
    </div>
    <div class="import-banner amber" v-else-if="guideSummary.unconfirmedReviewCount">
      <AlertTriangle />
      <span>
        异常已全部处理。还有 <b>{{ guideSummary.unconfirmedReviewCount }}</b> 条待复核项，请核对图号、补全缺失的来源平台或点击「确认保留」。
      </span>
    </div>
    <div class="import-banner green" v-else>
      <CheckCircle2 />
      <span>
        所有异常与复核项均已就绪。你可以在下方微调单个新总成的版本，或直接进入差异确认。
      </span>
    </div>

    <div class="import-missing-meta" v-if="showMetaSupplement">
      <div class="meta-title">补充整机基础信息（进入差异确认前必填）</div>
      <div class="meta-fields">
        <label class="meta-field">
          <span>整机唯一编码</span>
          <input
            v-model.trim="form.id"
            maxlength="80"
            spellcheck="false"
            placeholder="例如 TEST-001"
          />
          <small v-if="vehicleIdError" class="red">{{ vehicleIdError }}</small>
        </label>
        <div class="meta-field">
          <span>整机当前版本</span>
          <div class="import-seg compact-seg" role="group" aria-label="补选整机当前版本">
            <button
              v-for="v in versions"
              :key="v"
              type="button"
              :class="{ active: form.version === v }"
              @click="form.version = v"
            >
              {{ v }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="import-toolbar">
      <div class="import-batch-version">
        <span class="toolbar-label">新总成版本</span>
        <div class="import-seg compact-seg" role="group" aria-label="批量切换新总成版本">
          <button
            type="button"
            :class="{ active: defaultPartVersion === 'A' && !guideSummary.customNewCount }"
            @click="setDefaultPartVersion('A')"
          >
            全 A
          </button>
          <button
            type="button"
            :class="{ active: defaultPartVersion === 'S' && !guideSummary.customNewCount }"
            @click="setDefaultPartVersion('S')"
          >
            全 S
          </button>
        </div>
        <small>
          A {{ guideSummary.newVersionCounts.A }} · S {{ guideSummary.newVersionCounts.S }} · S转A
          {{ guideSummary.newVersionCounts['S转A'] }}
          <template v-if="guideSummary.customNewCount">
            （已单独调整 {{ guideSummary.customNewCount }} 项）
          </template>
        </small>
      </div>

      <span class="fill"></span>

      <div class="import-quick-actions">
        <button
          v-if="guideSummary.quickFixCount"
          type="button"
          class="compact"
          @click="applyAllQuickFixes"
        >
          <Wand2 />一键清理异常建议 ({{ guideSummary.quickFixCount }})
        </button>
        <button
          v-if="guideSummary.unlabeledCount && effectiveMachinePlatformId"
          type="button"
          class="compact"
          @click="fillUnlabeledPlatformsWithMachine"
        >
          <Sparkles />未标注项按整机平台补全 ({{ guideSummary.unlabeledCount }})
        </button>
        <button
          v-if="guideSummary.unconfirmedReviewCount"
          type="button"
          @click="confirmAllReviewRows"
        >
          <Check />全部待复核项确认保留 ({{ guideSummary.unconfirmedReviewCount }})
        </button>
        <button type="button" @click="pop('总成分类库')">
          <BookOpen />管理总成分类
        </button>
      </div>
    </div>

    <div class="import-filter-bar" role="tablist" aria-label="清单筛选">
      <button
        type="button"
        role="tab"
        :aria-selected="step2Filter === 'attention'"
        :class="{ active: step2Filter === 'attention' }"
        @click="step2Filter = 'attention'"
      >
        异常与待复核 ({{ guideSummary.errorCount + guideSummary.reviewCount }})
      </button>
      <button
        v-if="guideSummary.errorCount"
        type="button"
        role="tab"
        :aria-selected="step2Filter === 'error'"
        :class="{ active: step2Filter === 'error' }"
        @click="step2Filter = 'error'"
      >
        仅看异常 ({{ guideSummary.errorCount }})
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="step2Filter === 'new'"
        :class="{ active: step2Filter === 'new' }"
        @click="step2Filter = 'new'"
      >
        新添加总成 ({{ guideSummary.newCount }})
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="step2Filter === 'all'"
        :class="{ active: step2Filter === 'all' }"
        @click="step2Filter = 'all'"
      >
        全部清单 ({{ guideSummary.total }})
      </button>
    </div>

    <div class="scroll import-guide-table-wrap">
      <table class="import-guide-table" v-if="filteredStep2Rows.length">
        <thead>
          <tr>
            <th style="width: 78px">行 / 状态</th>
            <th style="min-width: 240px">总成图号（可手动修正）</th>
            <th style="width: 195px">归属分类（未识别可指定）</th>
            <th style="width: 175px">来源平台（可补全）</th>
            <th style="width: 175px">总成版本</th>
            <th style="width: 130px">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="r in filteredStep2Rows"
            :key="r.key"
            :class="{
              'row-error': r.status === 'error',
              'row-review': r.status === 'review' && !r.isReviewed,
              'row-reviewed': r.status === 'review' && r.isReviewed,
            }"
          >
            <td>
              <div class="row-num">#{{ r.row }}</div>
              <span v-if="r.status === 'error'" class="tag danger">异常</span>
              <span v-else-if="r.status === 'review' && !r.isReviewed" class="tag amber">
                待复核
              </span>
              <span v-else-if="r.status === 'review'" class="tag green">已复核</span>
              <span v-else-if="r.isNew" class="tag blue">新总成</span>
              <span v-else class="tag grey">已有</span>
            </td>

            <td>
              <input
                class="mono guide-id-input"
                :class="{ 'input-error': r.status === 'error' }"
                :value="r.raw"
                spellcheck="false"
                placeholder="输入完整总成图号"
                :aria-label="'第 ' + r.row + ' 行总成图号'"
                @focus="pinRow(r.key)"
                @input="handleGuideInput(r.key, ($event.target as HTMLInputElement).value)"
              />
              <div class="guide-quick-row" v-if="r.suggestedId || r.aliasTarget">
                <button
                  v-if="r.suggestedId"
                  type="button"
                  class="link"
                  @click="handleGuideInput(r.key, r.suggestedId)"
                >
                  提取图号：{{ r.suggestedId }}
                </button>
                <button
                  v-if="r.aliasTarget"
                  type="button"
                  class="link"
                  @click="handleGuideInput(r.key, r.aliasTarget)"
                >
                  替换为更正后图号：{{ r.aliasTarget }}
                </button>
              </div>
              <ul class="guide-reasons" v-if="r.blockingReasons.length || r.reviewReasons.length">
                <li v-for="(msg, mi) in r.blockingReasons" :key="'b' + mi" class="reason-error">
                  {{ msg }}
                </li>
                <li v-for="(msg, mi) in r.reviewReasons" :key="'r' + mi" class="reason-review">
                  {{ msg }}
                </li>
              </ul>
            </td>

            <td>
              <template v-if="!r.invalid && !r.aliasTarget">
                <template v-if="r.isAutoRecognized">
                  <div class="mono">
                    {{ r.c }}
                    <span v-if="r.autoMatchKind === 'exact'" class="tag green manual-cat-tag">精确图号</span>
                    <span v-else-if="r.autoMatchKind === 'extra'" class="tag grey manual-cat-tag"
                      >附加号 {{ r.matchedCode }}</span
                    >
                  </div>
                  <small>{{ name(r.c) }}</small>
                </template>
                <template v-else>
                  <select
                    class="guide-select"
                    :value="r.isCategoryOverridden ? r.c : ''"
                    :aria-label="'第 ' + r.row + ' 行手动指定总成分类'"
                    @focus="pinRow(r.key)"
                    @change="
                      handleCategorySelect(r.key, r.id, ($event.target as HTMLSelectElement).value)
                    "
                  >
                    <option value="">未识别（暂不指定）</option>
                    <optgroup v-for="[modName, list] in dictGroups" :key="modName" :label="modName">
                      <option v-for="c in list" :key="c.code" :value="c.code">
                        {{ c.code }} · {{ c.name }}
                      </option>
                    </optgroup>
                  </select>
                  <small v-if="r.isCategoryOverridden" class="green-text">
                    已手动指定 · {{ r.c }} {{ name(r.c) }}
                  </small>
                  <small v-else class="amber-note">未识别 · 可选择库内总成</small>
                </template>
              </template>
              <span v-else class="muted">—</span>
            </td>

            <td>
              <template v-if="!r.invalid && !r.aliasTarget">
                <select
                  class="guide-select"
                  :value="platformSelectValue(r.id)"
                  :aria-label="'第 ' + r.row + ' 行来源平台'"
                  @change="setPartPlatformOverride(r.id, ($event.target as HTMLSelectElement).value)"
                >
                  <option value="__default__">默认（{{ tagName(origin(r.id)) }}）</option>
                  <option v-if="r.isPlatformOverridden" value="auto">
                    按前缀推导（{{ tagName(platforms.auto(r.id)) }}）
                  </option>
                  <option value="">暂不标注</option>
                  <option v-for="t in d.platforms" :key="t.id" :value="t.id">
                    {{ t.name }}
                  </option>
                </select>
                <small>{{ relationLabel(r.resolvedPlatformId) }}</small>
              </template>
              <span v-else class="muted">—</span>
            </td>

            <td>
              <template v-if="!r.invalid && !r.aliasTarget">
                <template v-if="r.existingVersion">
                  <VersionBadge :version="r.existingVersion" />
                  <small>沿用库内版本</small>
                </template>
                <template v-else-if="r.isNew">
                  <div class="ver-pills" role="group" :aria-label="'新总成 ' + r.id + ' 版本'">
                    <button
                      v-for="v in versions"
                      :key="v"
                      type="button"
                      :class="{ active: r.effectiveVersion === v }"
                      @click="setPartVersionOverride(r.id, v)"
                    >
                      {{ v }}
                    </button>
                  </div>
                  <small>
                    {{ r.isVersionOverridden ? '已手动修改' : '默认全' + defaultPartVersion }}
                  </small>
                </template>
                <template v-else>
                  <select
                    class="guide-select"
                    :value="r.effectiveVersion"
                    :aria-label="'补全总成 ' + r.id + ' 版本'"
                    @change="setPartVersionOverride(r.id, ($event.target as HTMLSelectElement).value)"
                  >
                    <option value="">待核实（不修改）</option>
                    <option v-for="v in versions" :key="v" :value="v">{{ v }}</option>
                  </select>
                  <small>库内已有 · 可顺手补全</small>
                </template>
              </template>
              <span v-else class="muted">—</span>
            </td>

            <td>
              <div class="guide-row-ops">
                <button
                  v-if="r.status === 'review'"
                  type="button"
                  class="compact"
                  :class="{ 'is-confirmed': r.isReviewed }"
                  @click="toggleReviewed(r.key)"
                >
                  <Check />{{ r.isReviewed ? '已确认' : '确认保留' }}
                </button>
                <button
                  type="button"
                  class="icon danger-icon"
                  title="删除此行"
                  :aria-label="'删除第 ' + r.row + ' 行'"
                  @click="removeGuideLine(r.key)"
                >
                  <Trash2 />
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-else class="empty">
        <template v-if="step2Filter === 'attention'">
          当前没有异常或待复核条目，可切换到「新添加总成」或直接进入下一步。
        </template>
        <template v-else-if="step2Filter === 'new'">本次清单中的总成均已在库内，无新增总成。</template>
        <template v-else>清单为空，请返回第 1 步重新粘贴。</template>
      </div>
    </div>

    <div class="import-footer">
      <button type="button" @click="goImportStep(1)"><ArrowLeft />返回第 1 步</button>
      <div class="import-footer-info">
        <span v-if="step3Blocker" class="red">{{ step3Blocker }}</span>
        <span v-else class="muted">
          共 {{ guideSummary.total }} 行（去重 {{ guideSummary.uniqueCount }} 个）· 新总成
          {{ guideSummary.newCount }} 个（A {{ guideSummary.newVersionCounts.A }} / S
          {{ guideSummary.newVersionCounts.S }} / S转A {{ guideSummary.newVersionCounts['S转A'] }}）
          <template v-if="guideSummary.platformOverrideCount">
            · 手动补全平台 {{ guideSummary.platformOverrideCount }} 项
          </template>
          <template v-if="guideSummary.categoryOverrideCount">
            · 手动指定分类 {{ guideSummary.categoryOverrideCount }} 项
          </template>
        </span>
      </div>
      <button type="button" class="primary" :disabled="!canEnterStep3" @click="goImportStep(3)">
        下一步：查看导入差异
        <ArrowRight />
      </button>
    </div>
  </section>

  <!-- Step 3: 确认差异并入库 -->
  <section v-else class="card import-guide-card">
    <div class="cardtitle">
      <h2>步骤 3 / 3 · 差异确认与入库汇总</h2>
      <span class="fill"></span>
      <span class="tag amber" v-if="previous">
        更新已有整机 · {{ versionText(previous.version) }} → {{ form.version }}
      </span>
      <span class="tag green" v-else>新增整机配置 · {{ form.version }}</span>
    </div>

    <div class="import-confirm-grid">
      <div class="confirm-box">
        <span class="muted">整机唯一编码</span>
        <strong class="mono">{{ form.id }}</strong>
      </div>
      <div class="confirm-box">
        <span class="muted">整机当前版本</span>
        <VersionBadge :version="form.version" />
      </div>
      <div class="confirm-box">
        <span class="muted">所属平台 / 机型</span>
        <strong>{{ effectiveMachinePlatformText }} · {{ selectedModelName }}</strong>
      </div>
      <div class="confirm-box">
        <span class="muted">新添加总成版本初始化</span>
        <strong>
          共 {{ guideSummary.newCount }} 个（A {{ guideSummary.newVersionCounts.A }} · S
          {{ guideSummary.newVersionCounts.S }} · S转A {{ guideSummary.newVersionCounts['S转A'] }}）
        </strong>
      </div>
    </div>

    <div class="import-banner amber" v-if="guideSummary.reviewCount">
      <AlertTriangle />
      <span>
        清单中保留了 {{ guideSummary.reviewCount }} 条待复核标记（如表外分类、格式待核、重复行或未标注平台），如需调整可返回第 2 步。
      </span>
    </div>

    <div v-if="newAssemblyPreview.length" class="import-new-preview">
      <div class="subhead">
        <h3>本次将初始化版本的新总成（{{ newAssemblyPreview.length }} 个）</h3>
        <button type="button" class="link" @click="goImportStep(2)">返回第 2 步微调</button>
      </div>
      <div class="new-chips">
        <span v-for="item in newAssemblyPreview" :key="item.id" class="new-chip">
          <code class="mono">{{ item.id }}</code>
          <VersionBadge :version="item.effectiveVersion" />
          <small v-if="item.isCategoryOverridden">
            {{ item.c }} {{ name(item.c) }}
          </small>
          <small v-if="item.isPlatformOverridden">{{ tagName(item.resolvedPlatformId) }}</small>
        </span>
      </div>
    </div>

    <div class="subhead">
      <h3>清单差异 · {{ guideSummary.total }} 行</h3>
    </div>
    <div class="scroll import-delta-wrap">
      <div class="delta" v-for="(r, ri) in delta" :key="ri">
        {{ r.kind }} · {{ r.c }} {{ name(r.c) }}
        <small>{{ r.from.join('、') || '—' }} → {{ r.to.join('、') || '—' }}</small>
      </div>
      <div class="empty" v-if="!delta.length">图号和数量均无变化</div>
    </div>

    <div class="import-footer">
      <button type="button" :disabled="busy" @click="goImportStep(2)">
        <ArrowLeft />返回第 2 步调整
      </button>
      <span class="fill"></span>
      <button type="button" class="primary" :disabled="!canEnterStep3" @click="submit">
        <Check />{{ previous ? '确认更新清单' : '确认新增配置' }}
      </button>
    </div>
  </section>
</template>
