<script setup lang="ts">
import { ref, computed } from 'vue'
import { Plus, Check, Tag } from 'lucide-vue-next'
import type { Platform } from '../server/platforms.ts'
import { tagKey } from '../server/platforms.ts'
const p = defineProps<{
  tags: Platform[]
  create: (s: string) => Promise<string>
  allowAuto?: boolean
  busy: boolean
}>()
const value = defineModel<string>({ required: true })
const query = ref('')
const matches = computed(() =>
  p.tags.filter((t) => tagKey(t.name + ' ' + t.prefixes.join(' ')).includes(tagKey(query.value))),
)
const exact = computed(() => p.tags.find((t) => tagKey(t.name) === tagKey(query.value)))
function pick(id: string) {
  value.value = id
  query.value = ''
}
async function add() {
  if (!query.value.trim() || p.busy) return
  const id = exact.value?.id || (await p.create(query.value.trim()))
  if (id) pick(id)
}
</script>
<template>
  <div class="tagpicker">
    <div class="pickline">
      <input
        aria-label="查找或创建平台"
        v-model="query"
        placeholder="查找或输入新平台名称"
        maxlength="32"
        @keydown.enter.prevent="add"
      />
      <button v-if="query.trim()" :disabled="busy" @click="add">
        <Plus v-if="!exact" />{{ exact ? '选用' : '新建并选用' }}
      </button>
    </div>
    <div class="tagchoices" role="group" aria-label="可选平台列表">
      <button
        v-if="!query"
        :class="{ on: value === '' }"
        :aria-pressed="value === ''"
        @click="pick('')"
      >
        未标注
      </button>
      <button
        v-if="!query && allowAuto"
        :class="{ on: value === 'auto' }"
        :aria-pressed="value === 'auto'"
        @click="pick('auto')"
      >
        按前缀识别
      </button>
      <button
        v-for="t in matches"
        :key="t.id"
        :class="{ on: value === t.id }"
        :aria-pressed="value === t.id"
        @click="pick(t.id)"
        :title="t.prefixes.join(' · ')"
      >
        <Check v-if="value === t.id" /><Tag v-else />{{ t.name }}
      </button>
    </div>
    <small v-if="query.trim() && !exact">新建后会保留在平台库，供其他配置选用。</small>
  </div>
</template>
<style scoped>
.tagpicker {
  font-size: 13px;
  font-weight: 400;
}
.pickline {
  display: flex;
  gap: 6px;
  align-items: center;
}
.pickline input {
  flex: 1;
  padding: 8px 10px;
}
.pickline button {
  font-size: 12px;
  padding: 8px;
}
.tagchoices {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 5px 0 10px;
  max-height: 145px;
  overflow: auto;
}
.tagchoices button {
  padding: 5px 9px;
  font-size: 12px;
  max-width: 100%;
  overflow-wrap: anywhere;
  white-space: normal;
}
.tagchoices svg {
  width: 13px;
  height: 13px;
}
.tagchoices .on {
  background: var(--green-soft, #e6f5f1);
  color: var(--green, #087964);
  border-color: var(--green-border, #a7d9cd);
  font-weight: 600;
}
</style>
