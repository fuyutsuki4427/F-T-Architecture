<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { State } from '../server/domain.ts'
import type { Port, Field } from '../server/engineering.ts'
import InterfaceCompare from './InterfaceCompare.vue'
const props = defineProps<{
  state: State
  part: string
  save: (a: string, p: unknown) => Promise<boolean>
}>()
const e = computed(() => props.state.engineering)
const spec = (id: string) => e.value.specs.find((x) => x.id === id)!
const ports = computed(() => e.value.ports.filter((x) => x.part === props.part))
const blank = () => ({ name: '', unit: '', value: '', mate: '' })
const fresh = () => ({
  id: '',
  name: '',
  target: '',
  spec: '',
  mode: 'local',
  title: '',
  fields: [] as Field[],
  basis: '',
  note: '',
})
const draft = ref(fresh()),
  compare = ref(''),
  mate = ref('')
function edit(x?: Port) {
  if (!x) {
    draft.value = fresh()
    return
  }
  const s = spec(x.spec)
  draft.value = {
    ...x,
    mode: s.shared ? 'link' : 'local',
    fields: s.fields.map((f) => ({ ...f })),
    title: s.name,
    note: s.note,
    basis: s.basis,
  }
}
watch(
  () => props.part,
  () => edit(),
)
const refs = computed(() => e.value.ports.filter((x) => x.spec === draft.value.spec))
const modifies = computed(
  () =>
    draft.value.mode === 'shared' &&
    refs.value.some((x) => x.id === draft.value.id) &&
    spec(draft.value.spec)?.shared,
)
function loadShared() {
  const s = spec(draft.value.spec)
  if (s)
    Object.assign(draft.value, {
      fields: s.fields.map((x) => ({ ...x })),
      title: s.name,
      note: s.note,
      basis: s.basis,
    })
}
function template(id: string) {
  const s = spec(id)
  if (s) draft.value.fields = s.fields.map((f) => ({ ...f, value: '' }))
}
async function save() {
  if (
    modifies.value &&
    !confirm(
      '将同步修改以下所有接口，确认继续？\n' +
        refs.value.map((x) => x.part + ' · ' + x.name).join('\n'),
    )
  )
    return
  if (
    await props.save('port', {
      ...draft.value,
      part: props.part,
      confirmed: refs.value.map((x) => x.id).sort(),
    })
  )
    edit()
}
</script>
<template>
  <div class="eng-grid">
    <section class="card">
      <div class="eng-card-head">
        <h2>接口清单 · {{ ports.length }}</h2>
      </div>
      <p v-if="!ports.length">本图号尚未建档。可独立填写，也可选择已有共享规格。</p>
      <article v-for="x in ports" :key="x.id">
        <div class="eng-line">
          <button class="link" @click="edit(x)">维护</button>
          <b>{{ x.name }}</b>
          <span class="muted">· {{ x.target || '通用' }}</span>
          <span class="tag blue">{{ spec(x.spec).shared ? '共享 · ' + spec(x.spec).name : '独立' }}</span>
        </div>
        <p v-for="(f, fi) in spec(x.spec).fields" :key="fi">
          {{ f.name }} · {{ f.value || '—' }} {{ f.unit }}{{ f.mate ? ' ↔ ' + f.mate : '' }}
        </p>
        <p v-if="spec(x.spec).note || spec(x.spec).basis">
          {{ spec(x.spec).note }} {{ spec(x.spec).basis }}
        </p>
      </article>
      <h3>手动对照</h3>
      <div class="eng-line">
        <input v-model="compare" list="engParts" placeholder="同类图号" /><input
          v-model="mate"
          list="engParts"
          placeholder="配套图号"
        />
      </div>
      <InterfaceCompare :state="state" :candidate="part" :original="compare" :items="[mate]" />
    </section>
    <section class="card">
      <div class="eng-card-head">
        <h2>{{ draft.id ? '维护接口' : '新增接口' }}</h2>
        <button @click="edit()">清空新建</button>
      </div>
      <label class="eng-field"
        ><span class="field-label">接口名称</span
        ><input v-model.trim="draft.name" placeholder="例如 托架安装"
      /></label>
      <label class="eng-field"
        ><span class="field-label">配套分类</span
        ><select v-model="draft.target">
          <option value="">未指定</option>
          <option v-for="c in state.dict" :key="c.code" :value="c.code">
            {{ c.code }} · {{ c.name }}
          </option>
        </select></label
      >
      <label class="eng-field"
        ><span class="field-label">维护方式</span
        ><select v-model="draft.mode">
          <option value="local">独立规格（共享转独立时保留当前值）</option>
          <option value="shared">创建或修改共享规格</option>
          <option value="link">引用共享规格</option>
        </select></label
      >
      <template v-if="draft.mode === 'link'">
        <label class="eng-field"
          ><span class="field-label">共享规格</span
          ><select v-model="draft.spec" @change="loadShared">
            <option value="">请选择规格</option>
            <option v-for="s in e.specs.filter((x) => x.shared)" :key="s.id" :value="s.id">
              {{ s.name }}
            </option>
          </select></label
        >
        <p v-for="(f, fi) in spec(draft.spec)?.fields" :key="fi">
          {{ f.name }} · {{ f.value }} {{ f.unit }}
        </p></template
      >
      <template v-else>
        <label v-if="draft.mode === 'shared'" class="eng-field"
          ><span class="field-label">共享名称</span><input v-model="draft.title"
        /></label>
        <div class="eng-field">
          <span class="field-label">参数模板</span>
          <select @change="template(($event.target as HTMLSelectElement).value)">
            <option value="">从已有接口套用参数模板（替换字段，不带数值）</option>
            <option v-for="x in e.ports" :key="x.id" :value="x.spec">
              {{ x.part }} · {{ x.name }}
            </option>
          </select>
          <button class="compact" type="button" @click="draft.fields.push(blank())">＋ 添加参数</button>
        </div>
        <div class="eng-line param-row" v-for="(f, i) in draft.fields" :key="i">
          <input v-model="f.name" placeholder="参数名" /><input
            v-model="f.value"
            placeholder="数值"
          /><input v-model="f.unit" placeholder="单位" /><input
            v-model="f.mate"
            placeholder="对端参数"
          /><button type="button" @click="draft.fields.splice(i, 1)">移除</button>
        </div>
        <label class="eng-field eng-field-top"
          ><span class="field-label">说明</span><textarea v-model="draft.note"></textarea></label
        ><label class="eng-field"
          ><span class="field-label">资料依据</span><input v-model="draft.basis"
        /></label>
      </template>
      <div class="notice" v-if="modifies">
        同步影响 {{ refs.length }} 个接口
        <p v-for="x in refs" :key="x.id">{{ x.part }} · {{ x.name }}</p>
      </div>
      <div class="eng-actions">
        <button class="primary" @click="save">{{ modifies ? '确认共享更新' : '保存接口' }}</button>
      </div>
    </section>
  </div>
</template>
