<script setup lang="ts">
import { groups, fields, title, allKeys } from './state'
const props = withDefaults(defineProps<{ fixed?: string[] }>(), { fixed: () => ['name'] })
const model = defineModel<string[]>({ required: true })
function optionalKeys(group: string) {
  return fields.filter((f) => f.group === group && !props.fixed.includes(f.key)).map((f) => f.key)
}
function change(g: string) {
  const keys = optionalKeys(g)
  model.value = keys.every((k) => model.value.includes(k))
    ? model.value.filter((k) => !keys.includes(k))
    : allKeys.filter((k) => model.value.includes(k) || keys.includes(k))
}
</script>
<template>
  <div class="row">
    <b>选择参数 · {{ model.length }}</b>
    <div class="grow" />
    <button class="link" @click="model = [...allKeys]">全选</button>
    <button class="link" @click="model = [...fixed]">
      {{ fixed.includes('platform') ? '仅平台和机型' : '仅机型' }}
    </button>
  </div>
  <div v-for="g in groups" :key="g" class="fieldgroup">
    <button class="link" :disabled="!optionalKeys(g).length" @click="change(g)">{{ g }}</button>
    <label v-for="f in fields.filter((f) => f.group === g)" :key="f.key" class="inline">
      <input type="checkbox" v-model="model" :value="f.key" :disabled="fixed.includes(f.key)" />
      {{ title(f) }}
    </label>
  </div>
</template>
