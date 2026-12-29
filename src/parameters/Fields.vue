<script setup lang="ts">
import { computed } from 'vue'
import { groups, fields, title, allKeys } from './state'
const props = withDefaults(defineProps<{ fixed?: string[]; exclude?: readonly string[] }>(), {
  fixed: () => ['name'],
  exclude: () => [],
})
const model = defineModel<string[]>({ required: true })
const availableFields = computed(() => fields.filter((f) => !props.exclude.includes(f.key)))
const availableGroups = computed(() =>
  groups.filter((g) => availableFields.value.some((f) => f.group === g)),
)
const availableKeys = computed(() => availableFields.value.map((f) => f.key))
const selectedCount = computed(() => model.value.filter((k) => availableKeys.value.includes(k)).length)
function optionalKeys(group: string) {
  return availableFields.value
    .filter((f) => f.group === group && !props.fixed.includes(f.key))
    .map((f) => f.key)
}
function change(g: string) {
  const keys = optionalKeys(g)
  model.value = keys.every((k) => model.value.includes(k))
    ? model.value.filter((k) => !keys.includes(k))
    : allKeys.filter((k) => model.value.includes(k) || keys.includes(k))
}
function selectAll() {
  model.value = allKeys.filter((k) => model.value.includes(k) || availableKeys.value.includes(k))
}
</script>
<template>
  <div class="row">
    <b>选择参数 · {{ selectedCount }}</b>
    <div class="grow" />
    <button class="link" @click="selectAll">全选</button>
    <button class="link" @click="model = [...fixed]">
      {{ fixed.includes('platform') ? '仅平台和机型' : '仅机型' }}
    </button>
  </div>
  <div v-for="g in availableGroups" :key="g" class="fieldgroup">
    <button class="link" :disabled="!optionalKeys(g).length" @click="change(g)">{{ g }}</button>
    <label v-for="f in availableFields.filter((f) => f.group === g)" :key="f.key" class="inline">
      <input type="checkbox" v-model="model" :value="f.key" :disabled="fixed.includes(f.key)" />
      {{ title(f) }}
    </label>
  </div>
</template>
