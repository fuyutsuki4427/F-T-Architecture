<script setup lang="ts">
import { ref, watch, computed, onMounted, onBeforeUnmount } from 'vue'
import { Expand, Shrink, RotateCcw, Tags, Box, Focus, PanelTopOpen } from 'lucide-vue-next'
import { assemblies, views, pickKeys } from './assemblies'
import { code } from '../server/domain.ts'
import type { Pin, studio } from './studio'
import MachineFlat from './MachineFlat.vue'
const p = defineProps<{
  compact: boolean
  reference: string
  selected: string
  available: string[]
  targets: string[]
  changed: string[]
  items: string[]
  focus: string
  categoryOf?: (id: string) => string
}>()
const partCat = (id: string) => (p.categoryOf ? p.categoryOf(id) : code(id))
const emit = defineEmits<{ select: [string]; choose: [string] }>()
const canvas = ref<HTMLCanvasElement>(),
  ready = ref(false),
  failed = ref(false),
  big = ref(false),
  pins = ref<Pin[]>([])
const view = ref(0),
  labels = ref(true),
  hood = ref(false),
  explode = ref(0),
  shot = ref(0)
const over = ref(''),
  left = ref(0),
  top = ref(0)
const short = (id: string) =>
  id === '241' && p.available.includes('243') && !p.available.includes('100')
    ? '驱动电机'
    : assemblies[id]?.[0] || '未建模'
const choices = computed(() => [...new Set(p.available)].filter((c) => assemblies[c]))
const coverage = computed(() =>
  pickKeys(view.value, p.selected, p.targets).filter((c) => choices.value.includes(c)),
)
const tone = (id: string) =>
  id === p.selected
    ? 'chosen3'
    : p.changed.includes(id)
      ? 'modified3'
      : p.targets.includes(id)
        ? 'related3'
        : ''
let engine: ReturnType<typeof studio> | undefined,
  dead = false
function sync() {
  engine?.update({
    selected: p.selected,
    available: p.available,
    targets: p.targets,
    changed: p.changed,
    view: view.value,
    explode: explode.value,
    labels: labels.value,
    hood: hood.value && view.value === 0 && !explode.value && choices.value.includes('471'),
  })
}
const strip = computed(() => [
  0,
  8,
  ...(choices.value.some((c) => views[9].codes.includes(c)) ? [9] : []),
  1,
  2,
  3,
  4,
  5,
  6,
])
const defaultSplit = [0, 28, 49, 20, 23, 0, 24, 0, 0, 18]
const systemFor = (c: string) =>
  views[9].codes.includes(c) ? 9 : views.findIndex((v, i) => i > 0 && v.codes.includes(c))
function switchTo(i: number) {
  const candidate = views[i].codes.find((c) => p.available.includes(c))
  if (candidate && i > 0 && !views[i].codes.includes(p.selected)) emit('select', candidate)
  hood.value = false
  view.value = i
  explode.value = defaultSplit[i] || 0
  shot.value = 0
  over.value = ''
  engine?.reset(0)
}
function locate(ev: Event) {
  const id = (ev.target as HTMLSelectElement).value,
    c = partCat(id)
  if (
    view.value === 0 &&
    !['451', '461', '452', '471', '477', '478', '455', '320', '340', '220'].includes(c)
  ) {
    const i = systemFor(c)
    if (i > 0) switchTo(i)
  }
  emit('choose', id)
}
function shotChange(ev: Event) {
  shot.value = Number((ev.target as HTMLSelectElement).value)
  engine?.reset(shot.value)
}
function escape(e: KeyboardEvent) {
  if (e.key === 'Escape') big.value = false
}
function fallback() {
  failed.value = true
  big.value = false
  engine?.dispose()
  engine = undefined
}
watch(
  () => p.selected,
  (c) => {
    if (!assemblies[c]) {
      if (!views[view.value].codes.length) switchTo(0)
      return
    }
    if (views[view.value].codes.length && !views[view.value].codes.includes(c)) {
      const i = systemFor(c)
      if (i > 0) switchTo(i)
    }
  },
)
watch(
  () => p.reference,
  () => switchTo(0),
)
watch(choices, (cs) => {
  if (view.value && !pickKeys(view.value, p.selected, p.targets).some((c) => cs.includes(c)))
    switchTo(0)
})
watch([view, explode, choices], () => {
  if (view.value !== 0 || explode.value || !choices.value.includes('471')) hood.value = false
})
watch(
  [view, explode, labels, hood, () => p.selected, () => p.available, () => p.targets, () => p.changed],
  sync,
)
onMounted(async () => {
  window.addEventListener('keydown', escape)
  try {
    const mod = await import('./studio')
    if (!canvas.value || dead) return
    engine = mod.studio(canvas.value, {
      select: (c) => emit('select', c),
      loaded: () => (ready.value = true),
      fail: fallback,
      pins: (layout) => (pins.value = layout),
      hover: (id, x, y) => {
        over.value = id
        left.value = Math.max(4, Math.min(x + 13, (canvas.value?.clientWidth || 0) - 162))
        top.value = y < 50 ? y + 12 : y - 39
      },
    })
    sync()
  } catch (e) {
    console.error(e)
    fallback()
  }
})
onBeforeUnmount(() => {
  dead = true
  window.removeEventListener('keydown', escape)
  engine?.dispose()
})
</script>
<template>
  <div v-if="failed" class="blueprint" :class="{ reduced: compact }">
    <MachineFlat
      :selected="selected"
      :available="available"
      :targets="targets"
      :changed="changed"
      @select="emit('select', $event)"
    />
    <small>三维加载失败 · 已回退到二维示意，请检查 WebGL 2 和模型文件</small>
  </div>
  <section v-else :class="['viewer', { big, reduced: compact && !big }]">
    <div class="viewerTop">
      <select
        aria-label="系统视图"
        class="system"
        :value="view"
        @change="switchTo(Number(($event.target as HTMLSelectElement).value))"
      >
        <option
          v-for="(v, i) of views"
          :key="i"
          :value="i"
          :disabled="!pickKeys(i, p.selected, p.targets).some((c) => choices.includes(c))"
        >
          {{ v.title }}
        </option>
      </select>
      <select class="locate" :title="focus" aria-label="选择总成定位" :value="p.focus" @change="locate">
        <option v-for="(id, i) in items" :key="i" :value="id">
          {{ partCat(id) || '—' }} {{ short(partCat(id))
          }}{{ available.filter((c) => c === partCat(id)).length > 1 ? ' · ' + id : '' }}
        </option>
      </select>
      <span class="grow"></span>
      <button
        title="显示或隐藏标注"
        aria-label="显示或隐藏标注"
        :aria-pressed="labels"
        @click="labels = !labels"
      >
        <Tags />
      </button>
      <button
        title="单独查看当前总成"
        aria-label="单独查看当前总成"
        :aria-pressed="view === 7"
        :disabled="!assemblies[selected]"
        @click="switchTo(view === 7 ? 0 : 7)"
      >
        <Focus />
      </button>
      <button title="恢复整车视角" aria-label="恢复整车视角" @click="switchTo(0)"><RotateCcw /></button>
      <button :title="big ? '退出大图' : '放大查看'" aria-label="切换大图" @click="big = !big">
        <Shrink v-if="big" /><Expand v-else />
      </button>
    </div>
    <div class="stage">
      <canvas
        ref="canvas"
        :class="{ point: over }"
        aria-label="三维拖拉机，左键旋转、右键平移、滚轮缩放"
      ></canvas>
      <div class="center" v-if="!ready">加载本地三维模型…</div>
      <div class="center" v-else-if="!coverage.length">当前清单没有该视图的可用几何</div>
      <svg class="leaders" width="100%" height="100%" v-if="labels">
        <g v-for="pin in pins" :class="tone(pin.id)">
          <path
            :d="
              'M' +
              pin.x +
              ' ' +
              pin.y +
              ' L' +
              (pin.u +
                (pin.side ? -1 : 1) *
                  (pin.side
                    ? Math.min(128, (pin.u - pin.x) * 0.64)
                    : Math.min(128, (pin.x - pin.u) * 0.64))) +
              ' ' +
              pin.v +
              ' H' +
              pin.u
            "
          />
          <circle :cx="pin.x" :cy="pin.y" r="7" fill="currentColor" opacity=".24" />
          <circle :cx="pin.x" :cy="pin.y" r="3.2" stroke="#e6fbff" fill="currentColor" />
        </g>
      </svg>
      <button
        v-for="pin in pins"
        :key="pin.id"
        :class="['callout', tone(pin.id)]"
        :style="{
          left: pin.u + 'px',
          top: pin.v + 'px',
          transform: 'translate(' + (pin.side ? '-100%' : '0') + ',-50%)',
        }"
        @click="emit('select', pin.id)"
      >
        <b>{{ pin.id }}</b>{{ short(pin.id) }}
      </button>
      <div class="tip3" v-if="over" :style="{ left: left + 'px', top: top + 'px' }">
        {{ over }} · {{ short(over) }}
      </div>
      <div
        class="variantNote"
        v-if="
          view === 0 &&
          ((available.includes('451') && available.includes('461')) ||
            (available.includes('100') && available.includes('241')))
        "
      >
        含多种结构，示意位置可能重叠。请拆分或单件查看。
      </div>
      <div class="stamp">
        <Box /> {{ new Set(coverage).size }} / {{ new Set(available).size }} 类 · 示意模型
      </div>
      <div class="hint3" v-if="!assemblies[selected]">当前分类暂无几何</div>
      <div v-else class="hint3">拖动旋转 · 滚轮缩放</div>
    </div>
    <div class="viewerFoot">
      <select aria-label="观察方向" :value="shot" @change="shotChange">
        <option
          v-for="(s, i) in [
            '前侧轴测',
            '左视',
            '正视',
            '俯视',
            '后侧',
            '正后视',
            '右视',
            '右前侧',
            '仰视',
          ]"
          :value="i"
        >
          {{ s }}
        </option>
      </select>
      <button
        v-if="view === 0 && choices.includes('471')"
        class="openHood"
        :aria-pressed="hood"
        :disabled="!!explode"
        :title="explode ? '将拆分调回 0% 可开罩' : '机罩与前大灯同步翻起'"
        @click="hood = !hood"
      >
        <PanelTopOpen />{{ hood ? '合上机罩' : '开启机罩' }}
      </button>
      <span class="grow"></span>
      <label
        >拆分<input
          type="range"
          min="0"
          max="100"
          step="1"
          aria-label="拆分程度"
          v-model.number="explode"
          :disabled="view === 7"
        /><b>{{ explode }}%</b></label
      >
    </div>
    <div v-if="!compact || big" class="strip">
      <button
        v-for="i in strip"
        :key="i"
        :class="{ cur: view === i }"
        :disabled="!pickKeys(i, p.selected, p.targets).some((c) => choices.includes(c))"
        @click="switchTo(i)"
      >
        {{ views[i].title }}
      </button>
    </div>
  </section>
</template>
<style scoped>
.viewer {
  background: radial-gradient(ellipse at 49% 42%, #30495a 0%, #162d3f 53%, #0a1929 100%);
  display: flex;
  flex-direction: column;
  color: #d9e7ef;
  isolation: isolate;
}
.viewer.big {
  position: fixed;
  inset: 0;
  z-index: 12;
  padding: 10px;
}
.viewerTop,
.viewerFoot,
.strip,
.viewerFoot label,
.stamp {
  display: flex;
  align-items: center;
  gap: 6px;
}
.viewerTop {
  padding: 12px 13px 0;
}
.viewerFoot {
  padding: 5px 14px 12px;
  font-size: 12px;
}
.viewerFoot button.openHood {
  white-space: nowrap;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 8px;
}
.viewerFoot button.openHood:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
.viewerFoot {
  flex-wrap: wrap;
}
.viewerFoot input {
  accent-color: #44dab4;
  padding: 0;
  width: clamp(70px, 10vw, 145px);
  cursor: pointer;
}
.viewerFoot b {
  width: 35px;
  text-align: right;
  font: 12px Consolas;
}
.grow {
  flex: 1;
}
.viewer select,
.viewer button {
  color: #dcebf3;
  background: rgba(25, 48, 64, 0.84);
  border: 1px solid rgba(114, 152, 174, 0.34);
  border-radius: 6px;
  font-size: 12px;
  padding: 5px 8px;
  line-height: 1.5;
  cursor: pointer;
  max-width: 152px;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    color 0.14s ease;
}
.viewer select {
  padding: 5px 7px;
}
.viewer select.system {
  color: #8cf2da;
  font-weight: 600;
  width: 108px;
}
.viewer button:hover:not(:disabled),
.viewer [aria-pressed='true'] {
  background: rgba(23, 98, 90, 0.78);
  border-color: #66d4bc;
  color: #d6fff4;
}
.stage {
  position: relative;
  min-height: 0;
  height: clamp(300px, 24vw, 437px);
}
.reduced .stage,
.blueprint.reduced :deep(svg) {
  height: clamp(156px, 13vw, 210px);
}
.reduced .viewerTop {
  padding-top: 6px;
}
.reduced .viewerFoot {
  padding-bottom: 6px;
}
.big .stage {
  flex: 1;
  height: auto;
}
.stage canvas {
  display: block;
  height: 100%;
  width: 100%;
  cursor: grab;
  touch-action: none;
}
.stage canvas.point {
  cursor: pointer;
}
.stage canvas:active {
  cursor: grabbing;
}
.center {
  position: absolute;
  inset: 48% 0 auto;
  text-align: center;
  pointer-events: none;
}
.leaders {
  position: absolute;
  inset: 0;
  pointer-events: none;
  color: #a1b7ca;
}
.leaders path {
  stroke: currentColor;
  stroke-width: 1;
  fill: none;
  opacity: 0.82;
}
.leaders .chosen3 {
  color: #54ffce;
}
.leaders .related3 {
  color: #70b8ff;
}
.leaders .modified3 {
  color: #ffb741;
}
.viewer .callout {
  position: absolute;
  text-align: center;
  background: rgba(14, 32, 46, 0.9);
  backdrop-filter: blur(4px);
  color: #e6f0f7;
  border-color: rgba(114, 152, 174, 0.55);
  gap: 5px;
  padding: 4px 8px;
  font-size: 12px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
}
.callout b {
  font: 600 11px Consolas, monospace;
  color: #9ec0d4;
}
.callout.chosen3 {
  background: #087361;
  color: #ffffff;
  border-color: #5ef5c7;
  box-shadow: 0 0 0 2px rgba(94, 245, 199, 0.2), 0 4px 14px rgba(0, 0, 0, 0.3);
}
.chosen3 b {
  color: #7ffed3;
}
.callout.modified3 {
  border-color: #f0ab45;
  color: #ffd48d;
}
.modified3 b {
  color: #ffbf67;
}
.callout.related3 {
  border-color: #509ad3;
  color: #d4edff;
}
.related3 b {
  color: #7acbff;
}
.tip3 {
  position: absolute;
  pointer-events: none;
  font-size: 12px;
  background: #07111af5;
  padding: 6px 10px;
  border-radius: 5px;
  color: #bcf5f9;
}
.variantNote {
  position: absolute;
  top: 6px;
  left: 50%;
  transform: translateX(-50%);
  background: #352919ed;
  color: #ffe4a9;
  font-size: 12px;
  padding: 4px 8px;
  border-radius: 4px;
  pointer-events: none;
}
.stamp,
.hint3 {
  position: absolute;
  font-size: 11px;
  bottom: 2px;
  color: #a1bbcb;
  pointer-events: none;
}
.stamp {
  left: 14px;
}
.stamp svg {
  width: 13px;
  height: 13px;
}
.hint3 {
  right: 15px;
}
.strip {
  gap: 4px;
  overflow: auto;
  flex-wrap: wrap;
  background: rgba(8, 24, 38, 0.72);
  border-top: 1px solid rgba(114, 152, 174, 0.28);
  padding: 7px 10px;
}
.strip button {
  flex: 1;
  white-space: nowrap;
  padding: 5px 8px;
  color: #b4cbd9;
  background: transparent;
  border-color: transparent;
}
.strip button.cur {
  background: #0d7a67;
  border-color: rgba(110, 240, 200, 0.45);
  color: #ffffff;
  font-weight: 600;
}
.big .strip {
  justify-content: center;
}
@media (max-width: 1140px) {
  .viewerTop select {
    width: 104px;
  }
  .viewerTop {
    gap: 3px;
  }
  .viewer .callout {
    padding: 3px 5px;
    font-size: 11px;
  }
  .strip {
    gap: 0;
    padding: 6px;
  }
  .strip button {
    padding: 4px;
  }
}
@media (max-width: 500px) {
  .viewerTop select {
    width: 90px;
  }
  .viewerTop {
    padding: 10px 6px 0;
  }
  .stage {
    height: 254px;
  }
  .hint3 {
    display: none;
  }
}
</style>
