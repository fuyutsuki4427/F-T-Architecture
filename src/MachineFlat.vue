<script setup lang="ts">
import { computed } from 'vue'
import { isElectric } from './assemblies'
const p = defineProps<{ selected: string; available: string[]; targets: string[]; changed: string[] }>()
const emit = defineEmits<{ select: [string] }>()
const electric = computed(() => isElectric(p.available))
const labels: [string, string, number, number, number, number][] = [
  ['131', '散热系', 198, 131, 75, 64],
  ['100', '发动机', 283, 121, 216, 23],
  ['243', '动力电池', 269, 132, 216, 23],
  ['241', '电驱动', 329, 152, 346, 23],
  ['461', '安全架', 464, 53, 531, 23],
  ['451', '驾驶室', 422, 72, 531, 23],
  ['561', '后悬挂', 583, 161, 683, 94],
  ['311', '前桥', 240, 189, 76, 166],
  ['320', '前轮', 255, 221, 120, 242],
  ['372', '变速箱', 386, 178, 365, 249],
  ['340', '后轮', 545, 204, 657, 230],
]
const visible = computed(() =>
  labels.filter(
    ([c]) =>
      p.available.includes(c) &&
      !(c === '243' && p.available.includes('100')) &&
      !(c === '461' && p.available.includes('451')),
  ),
)
const tone = (c: string) =>
  c === p.selected
    ? 'active'
    : p.changed.includes(c)
      ? 'altered'
      : p.targets.includes(c)
        ? 'linked'
        : ''
</script>
<template>
  <svg viewBox="0 0 760 273" aria-label="整机结构示意，点击标注选择总成">
    <defs>
      <linearGradient id="paint" x2="0.25" y2="1">
        <stop :stop-color="electric ? '#81c9ff' : '#6caba2'" />
        <stop offset=".5" :stop-color="electric ? '#2671c4' : '#41877b'" />
        <stop offset="1" :stop-color="electric ? '#1c4984' : '#1c524e'" />
      </linearGradient>
      <linearGradient id="glass" x2=".4" y2="1">
        <stop stop-color="#d9eef5" />
        <stop offset="1" stop-color="#86acb6" />
      </linearGradient>
      <linearGradient id="metal" x2=".7" y2="1">
        <stop stop-color="#eaf0ed" />
        <stop offset="1" stop-color="#879ba3" />
      </linearGradient>
      <g id="wheel" stroke="#263641">
        <circle r="69" fill="#283b47" />
        <g v-for="n in 28" :key="n" :transform="'rotate(' + (n * 360) / 28 + ')'">
          <path d="M-6 -63L-9 -70L-4 -74H6L8 -69L6 -63" fill="#344856" />
          <path d="M-6 -68L-3 -71H5" stroke="#607581" fill="none" />
        </g>
        <circle r="60" fill="none" stroke="#526774" stroke-width="2" />
        <circle r="52" fill="none" stroke="#1d2b33" stroke-width="2" />
        <circle r="42" fill="url(#metal)" stroke-width="3" />
        <circle r="35" fill="#708998" />
        <circle r="30" fill="url(#metal)" />
        <circle
          v-for="i in 10"
          :key="i"
          cx="0"
          cy="-19"
          r="2.3"
          fill="#455766"
          :transform="'rotate(' + 36 * i + ')'"
        />
        <circle r="12" fill="#4c6675" />
        <circle r="8" fill="#889eaa" />
      </g>
    </defs>
    <path stroke="#bccdd1" stroke-dasharray="5 3" d="M143 238h469M238 229v16m267-16v16" />
    <ellipse cx="386" cy="236" rx="216" ry="4" fill="#203445" opacity=".12" />
    <g stroke="#263c46" stroke-width="2" stroke-linejoin="round">
      <path fill="#4c606a" d="M174 155h72l66-27 92 7 47 14 89-14v53l-141 7-65-8-160 4z" />
      <path d="M183 173h-31l-4-23h38v35" fill="#425561" />
      <path d="M157 156h25m-24 5h24m-23 5h23" stroke="#90a2aa" />
      <path
        d="M575 149l18 15 4 36h-11l-5-28-26-9m7 5 45 33 5-4m-46-56 31 5"
        fill="none"
        stroke-width="5"
      />
      <g v-if="available.includes('451')">
        <path fill="url(#glass)" stroke-width="5" d="M350 131l27-92 115 1 15 86-76 29h-75z" />
        <path fill="#f6ffff" opacity=".38" stroke="none" d="M382 44h25l-42 78zm38 0h10l-32 87h-17z" />
        <path d="M375 131l-2-8 14-4 10 26h-9m21-18 9-12-5-29q3-6 10-4l10 38-3 15h-21z" fill="#384a53" />
        <path
          d="M394 134l-13-28m-11 5 23-10m3-60-16 94m71-94 4 83m30-84 10 54m-124 30h81"
          fill="none"
          stroke-width="4"
        />
        <path d="M361 40l12-10h120l15 10-3 6-142-2z" fill="url(#paint)" />
        <rect x="381" y="35" width="19" height="5" rx="2" fill="#fcf4d5" />
        <rect x="475" y="35" width="18" height="5" rx="2" fill="#fcf4d5" />
        <path d="M476 29v-9h10v9z" fill="#e9a04b" />
        <path d="M358 55h-16v29h8v-23h14" fill="#354a54" />
      </g>
      <g v-else-if="available.includes('461')">
        <path d="M480 138L458 38H445" fill="none" stroke-width="9" />
        <path d="M453 34V23h10v11" fill="#feab36" />
        <circle cx="467" cy="78" r="5" fill="#a6b6c1" />
        <path
          d="M388 137l-10-26m-10 4 22-9m35 32h-19v-13h19l4-39q3-6 10-4l-4 56z"
          fill="#465767"
          stroke-width="4"
        />
      </g>
      <path v-if="available.includes('220')" d="M343 95h-13V61l-3-6 8-4 5 8z" fill="#354a54" />
      <path d="M354 101q-113-5-155 10l-12 15v42h58l37-14h77z" fill="url(#paint)" />
      <path d="M197 119l135-9 11 5-141 11" stroke="none" fill="#cbe4b1" />
      <path d="M201 130l132-10-7 24-128 11" fill="#234b50" />
      <path v-for="n in 13" :key="n" :d="'M' + (215 + n * 8) + ' 130l-4 14'" stroke="#517378" />
      <g v-if="electric">
        <rect x="233" y="125" width="65" height="22" rx="3" fill="url(#metal)" />
        <path d="M247 128v16m12-16v16m12-16v16m12-16v16" stroke="#6b879c" />
        <path d="M298 136h14l16 16" stroke="#ffaa3c" stroke-width="4" fill="none" />
        <circle cx="329" cy="152" r="9" fill="#95d4ff" />
      </g>
      <path d="M188 127l17-3 10 8-26 3z" fill="#fff7d8" />
      <path d="M355 135h79l-10 28h-69z" fill="url(#paint)" />
      <path d="M352 162v42h47v-42m-55 13h61m-61 15h61m-61 14h61" stroke-width="4" fill="none" />
      <path d="M286 157h49v40h-39l-16-13z" fill="#4f6572" />
      <path d="M301 165h24m-20 7h22m-22 7h22" stroke="#8da2aa" />
      <path d="M412 164q8-95 119-89l47 16 4 10-55-9q-86-4-102 74z" fill="url(#paint)" />
      <path d="M557 88h17v10h-17z" fill="#d76844" />
      <use href="#wheel" transform="translate(506 163)" />
      <path d="M183 182q17-88 113-31l9 16q-77-50-122 15" fill="url(#paint)" />
      <use href="#wheel" transform="translate(240 186) scale(.69)" />
    </g>
    <g
      v-for="[c, t, x, y, l, h] in visible"
      :key="c"
      tabindex="0"
      role="button"
      :aria-label="t"
      @keydown.enter="emit('select', c)"
      @click="emit('select', c)"
      :class="['pin', tone(c)]"
    >
      <path
        :d="'M' + x + ' ' + y + ' L' + (x + l) / 2 + ' ' + h + ' H' + l"
        fill="none"
        stroke="var(--line)"
        stroke-width="1.5"
      />
      <circle :cx="x" :cy="y" r="10" fill="var(--line)" opacity=".27" />
      <circle :cx="x" :cy="y" r="5.5" fill="var(--line)" stroke="white" stroke-width="2" />
      <rect
        :x="l - 49"
        :y="h - 14"
        width="98"
        height="28"
        rx="5"
        fill="var(--bg)"
        stroke="var(--line)"
      />
      <text :x="l" :y="h + 5" text-anchor="middle" font-size="14" font-weight="600" fill="var(--fg)">
        {{ c }} {{ t }}
      </text>
    </g>
  </svg>
</template>
<style scoped>
.pin {
  --line: #94a8b4;
  --bg: #fff;
  --fg: #43576b;
  cursor: pointer;
}
.linked {
  --line: #47aa90;
  --bg: #ecfaf5;
  --fg: #167560;
}
.altered {
  --line: #d49942;
  --bg: #fff6dd;
  --fg: #95500d;
}
.active,
.pin:hover,
.pin:focus {
  --line: #05816c;
  --bg: #067e69;
  --fg: #fff;
  outline: none;
}
</style>
