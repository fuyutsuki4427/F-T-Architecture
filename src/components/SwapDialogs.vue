<script setup lang="ts">
import { Info } from 'lucide-vue-next'
import DrawingChecks from '../DrawingChecks.vue'
import InterfaceCompare from '../InterfaceCompare.vue'
import { states, unique } from '../../server/domain.ts'
import { scopeChoices, statusClass } from '../workbench/api.ts'
import { useWorkbench } from '../workbench/useWorkbench.ts'

const {
  d,
  idx,
  checks,
  name,
  label,
  dialog,
  busy,
  key,
  items,
  focus,
  target,
  other,
  memo,
  verdict,
  picked,
  candidates,
  rowIndex,
  limit,
  swapRules,
  apply,
  swapLinked,
  messages,
  inspect,
  decide,
  supporting,
  options,
  pos,
  set,
  checked,
  chooseSet,
  applySet,
  preview,
  partial,
  candidateChecks,
  targetTag,
  sourceScope,
  tagName,
  vehicleTag,
  origin,
  relation,
  sameCount,
  uses,
  ordered,
} = useWorkbench()
</script>
<template>
  <template v-if="dialog === '替换总成' || dialog === '添加总成'">
    <div class="line" v-if="target">
      <b>{{ label(target) }}</b><code>{{ target }}</code
      ><span class="fill"></span><button class="link red" @click="apply('')">从方案移除</button>
    </div>
    <DrawingChecks v-if="target" :id="target" :index="checks" title="原件" />
    <details v-if="target && swapRules.length" class="swap-rules">
      <summary>关联检查 · {{ swapRules.length }} 条</summary>
      <p v-for="r in swapRules" :key="r.ruleId || r.target">
        <b>{{ r.target }} {{ name(r.target) }} · {{ r.kind }}</b>
        <small>{{ r.check }}</small>
      </p>
    </details>
    <p class="muted">
      {{ target ? '按同分类列出在产资源，应用后重新计算关联。' : '从在产资源中选择要添加的总成。' }}
    </p>
    <div class="line">
      <b>目标平台 · {{ tagName(targetTag) }}</b
      ><small>同平台优先，跨平台仍可选</small>
    </div>
    <input v-model="key" placeholder="按图号、分类、名称或平台筛选" />
    <div class="choiceTabs">
      <button
        v-for="v in ['', ...scopeChoices]"
        :key="v"
        :class="{ active: sourceScope === v }"
        @click="sourceScope = v"
      >
        {{ v || '全部来源' }}
      </button>
    </div>
    <div class="entry" v-for="id in candidates.slice(0, limit)" :key="id">
      <div class="candidate-info">
        <b>{{ id }}</b>　<span
          :class="[
            'tag',
            relation(id) === '同平台' ? 'green' : relation(id) === '跨平台' ? 'blue' : 'grey',
          ]"
          >{{ tagName(origin(id)) }} · {{ relation(id) }}</span
        >
        <small
          >{{ label(id) }} ·
          <template v-if="targetTag">目标平台 {{ uses(id) }} 个 / </template>全部
          {{ idx.byId.get(id)?.length }} 个配置</small
        >
        <DrawingChecks :id="id" :index="checks" title="候选件" />
        <div
          v-for="(m, mi) in [
            ...messages(preview(id, rowIndex)),
            ...candidateChecks(id, preview(id, rowIndex)),
          ]"
          :key="mi"
          class="notice"
        >
          {{ m }}
        </div>
        <InterfaceCompare :state="d" :original="target" :candidate="id" :items="items" />
        <details v-if="messages(preview(id, rowIndex), true).some((x) => x.startsWith('案例档案'))">
          <summary>查阅相关案例</summary>
          <p v-for="(m, mi) in messages(preview(id, rowIndex), true)" :key="mi">{{ m }}</p>
        </details>
      </div>
      <button @click="apply(id)">{{ target ? '应用替换' : '添加' }}</button>
    </div>
    <button v-if="limit < candidates.length" @click="limit += 100">加载更多</button>
    <p v-if="!candidates.length">暂无符合条件的其他资源</p>
  </template>
  <template v-if="dialog === '搭配依据' && picked">
    <div class="line">
      <b>{{ label(picked.source) }} ↔ {{ name(picked.target) }}</b
      ><span class="tag" :class="statusClass(picked.status)">{{ picked.status }}</span>
    </div>
    <p class="mono">{{ picked.source }} ↔ {{ picked.id || '未列出' }}</p>
    <div class="hint"><Info />{{ picked.kind }} · {{ picked.check }}</div>
    <DrawingChecks :id="picked.source" :index="checks" title="主件" />
    <DrawingChecks :id="picked.id" :index="checks" title="当前关联件" />
    <p v-if="picked.record">已录依据 · {{ picked.record.note }}</p>
    <h3>同配记录</h3>
    <select v-model="other">
      <option
        v-for="x in unique([picked.id, ...ordered(picked.options)]).filter(Boolean)"
        :key="x"
        :value="x"
      >
        {{ x }} · {{ tagName(origin(x)) }} · {{ relation(x) }}
        {{ x === picked.id ? '· 当前' : '' }}
      </option>
    </select>
    <template v-if="other"
      ><div
        v-for="(m, mi) in [
          ...messages(preview(other, items.indexOf(picked.id))),
          ...candidateChecks(other, preview(other, items.indexOf(picked.id))),
        ]"
        :key="mi"
        class="notice"
      >
        {{ m }}
      </div>
      <InterfaceCompare :state="d" :original="picked.id" :candidate="other" :items="items"
    /></template>
    <DrawingChecks v-if="other !== picked.id" :id="other" :index="checks" title="候选关联件" />
    <div class="line">
      <p>
        全部 {{ supporting.length }} / {{ picked.total }} 个配置共同使用<small v-if="targetTag"
          >{{ tagName(targetTag) }} 内 {{ sameCount(supporting) }} /
          {{ uses(picked.source) }} 个配置共同使用</small
        >
      </p>
      <span class="fill"></span>
      <button v-if="other && other !== picked.id" @click="swapLinked(other)">应用此关联件</button>
    </div>
    <div class="refs">
      <button v-for="v in supporting" :key="v.id" class="link" @click="inspect(v)">
        {{ v.id }} · {{ tagName(vehicleTag(v.id)) }}
      </button>
    </div>
    <template v-if="picked.id && other === picked.id"
      ><h3>记录当前图号对的工程结论</h3>
      <select v-model="verdict">
        <option v-for="s in states" :key="s">{{ s }}</option></select
      ><textarea v-model="memo" placeholder="填写适用条件、版本与验证依据" maxlength="500"></textarea>
      <button @click="decide" class="primary" :disabled="!memo.trim() || busy">
        保存结论
      </button></template
    >
  </template>
  <template v-if="dialog === '整组搭配追溯'">
    <b>{{ focus }} · {{ label(focus) }}</b>
    <DrawingChecks :id="focus" :index="checks" title="主件" />
    <p class="muted">
      取当前总成及所有直接关联分类，逐份核对同一配置内的图号和数量。整组同配只说明清单一致，缺项也须复核。
    </p>
    <template v-if="set">
      <select :value="pos" @change="chooseSet" aria-label="选择历史组合">
        <option v-for="(x, i) in options" :key="i" :value="i">
          {{ x.refs[0].id }} 等 {{ x.refs.length }} 个配置 ·
          {{ targetTag ? '目标平台 ' + x.local + ' 个 · ' : '' }}
          {{ x.exact ? '整组相同' : x.gap.length + ' 项差异' }}{{ x.complete ? '' : ' · 清单缺项' }}
        </option>
      </select>
      <div class="refs">
        <button class="link" v-for="v in set.refs" :key="v.id" @click="inspect(v)">
          {{ v.id }} · {{ tagName(vehicleTag(v.id)) }}
        </button>
      </div>
      <p v-if="set.exact" class="hint">该组图号与当前方案相同。确认所有适用接口后再借用。</p>
      <template v-else
        ><h3>按此配置联动替换</h3>
        <p class="muted">仅允许选择一对一的替换。缺项、多号和当前主件保持原样，需单独核对。</p>
        <div v-for="r in set.gap" :key="r.c" class="group-change">
          <label
            ><input
              type="checkbox"
              v-model="checked"
              :value="r.c"
              :disabled="!set.eligible.includes(r)"
            />{{ r.c }} {{ name(r.c) }}
            <small class="mono"
              >{{ r.from.join('、') || '未列' }} → {{ r.to.join('、') || '未列' }}</small
            ><small v-for="(id, ii) in r.to" :key="id + '-' + ii"
              >{{ tagName(origin(id)) }} · {{ relation(id) }}</small
            ></label
          >
          <DrawingChecks
            v-for="id in unique(r.from)"
            :key="'from' + id"
            :id="id"
            :index="checks"
            title="原件"
          />
          <DrawingChecks
            v-for="id in unique(r.to)"
            :key="'to' + id"
            :id="id"
            :index="checks"
            title="历史配套件"
          />
        </div>
        <div class="line">
          <div v-for="(m, mi) in messages(partial)" :key="mi" class="notice">{{ m }}</div>
          <template v-for="r in set.eligible.filter((x) => checked.includes(x.c))" :key="r.c"
            ><InterfaceCompare :state="d" :original="r.from[0]" :candidate="r.to[0]" :items="partial" />
            <div v-for="(m, mi) in candidateChecks(r.to[0], partial)" :key="mi" class="notice">
              {{ m }}
            </div></template
          >
          <button @click="checked = set.eligible.map((r) => r.c)">全选可替换项</button
          ><button class="primary" :disabled="!checked.length" @click="applySet">
            应用 {{ checked.length }} 项变更
          </button>
        </div>
      </template>
    </template>
    <p v-else>在产库中尚未收录此图号，无法获取历史组合。</p>
  </template>
</template>
