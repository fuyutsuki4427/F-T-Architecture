<script setup lang="ts">
import { computed, ref } from 'vue'
import type { State } from '../server/domain.ts'
import type { Case } from '../server/engineering.ts'
const p = defineProps<{
  state: State
  initial: string
  save: (a: string, p: unknown) => Promise<boolean>
}>()
const blank = (): Case => ({
  id: '',
  title: '',
  stage: '',
  condition: '',
  cause: '',
  fix: '',
  basis: '',
  result: '',
  platform: '',
  vehicles: [],
  parts: p.initial ? [p.initial] : [],
  classes: [],
  ports: [],
  published: false,
})
const fields = {
  title: '问题现象',
  stage: '发生阶段',
  condition: '适用工况与例外',
  cause: '原因',
  fix: '处理措施',
  basis: '依据或受控资料编号',
  result: '验证结论',
}
const query = ref(p.initial),
  draft = ref(blank()),
  editing = ref(false)
const tag = (id: string) => p.state.platforms.find((x) => x.id === id)?.name || ''
const ports = (c: Case) =>
  p.state.engineering.ports.filter((x) => c.ports.includes(x.id)).map((x) => x.part + ' ' + x.name)
const scope = (c: Case) =>
  [tag(c.platform), ...c.vehicles, ...c.parts, ...c.classes, ...ports(c)].filter(Boolean).join(' · ')
const rows = computed(() =>
  p.state.engineering.cases.filter((c) =>
    (Object.values(c).join(' ') + scope(c)).toLowerCase().includes(query.value.toLowerCase()),
  ),
)
const split = (ev: Event) => (ev.target as HTMLInputElement).value.split(/[,，、\s]+/).filter(Boolean)
function edit(c?: Case) {
  draft.value = c ? JSON.parse(JSON.stringify(c)) : blank()
  editing.value = true
}
async function submit() {
  if (await p.save('case', draft.value)) {
    editing.value = false
    query.value = ''
  }
}
function publish(c: Case) {
  if (
    confirm((c.published ? '确认解除提醒，保留历史案例？' : '确认发布到以下范围？') + '\n' + scope(c))
  )
    p.save('publishCase', { id: c.id, publish: !c.published, confirmed: true })
}
</script>
<template>
  <section class="card">
    <div class="eng-line">
      <input v-model.trim="query" placeholder="检索正文、资料编号、平台、接口或图号" /><button
        class="primary"
        @click="edit()"
      >
        新增案例
      </button>
    </div>
    <form v-if="editing" @submit.prevent="submit">
      <div class="eng-grid">
        <div>
          <label v-for="(title, k) in fields"
            >{{ title }}<textarea v-model="draft[k]" rows="2" :required="k === 'title'"></textarea>
          </label>
        </div>
        <div>
          <h3>适用范围</h3>
          <p>平台和机型作为限制条件。图号、分类、接口命中任一项触发。多个编码用空格分隔。</p>
          <label
            >平台<select v-model="draft.platform">
              <option value="">不限制</option>
              <option v-for="t in state.platforms" :value="t.id">{{ t.name }}</option>
            </select></label
          >
          <label v-for="(title, k) in { vehicles: '整机', parts: '图号', classes: '分类' }"
            >{{ title
            }}<input
              :value="draft[k].join(' ')"
              @change="draft[k] = split($event)"
              :list="k === 'parts' ? 'engParts' : k === 'vehicles' ? 'engBoms' : undefined"
          /></label>
          <label v-for="x in state.engineering.ports"
            ><input type="checkbox" :value="x.id" v-model="draft.ports" />{{ x.part }} ·
            {{ x.name }}</label
          >
          <button class="primary">保存档案</button>
          <button type="button" @click="editing = false">取消</button>
        </div>
      </div>
    </form>
    <p>共 {{ rows.length }} 条 · 保存后默认仅供查阅，发布前请确认适用对象。</p>
    <article v-for="c in rows">
      <div class="eng-line">
        <span class="tag" :class="c.published ? 'amber' : 'blue'">{{
          c.published ? '提醒中' : '已留档'
        }}</span
        ><b>{{ c.title }}</b
        ><button v-if="!c.published" class="link" @click="edit(c)">维护</button
        ><button @click="publish(c)">{{ c.published ? '解除提醒' : '发布提醒' }}</button>
      </div>
      <p>{{ scope(c) }}</p>
      <template v-for="(title, k) in fields"
        ><p v-if="k !== 'title' && c[k]">{{ title }} · {{ c[k] }}</p></template
      >
    </article>
  </section>
</template>
