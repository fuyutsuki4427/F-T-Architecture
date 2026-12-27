<script setup lang="ts">
import { ClipboardCheck } from 'lucide-vue-next'

defineProps<{ id: string; index: Map<string, string[]>; title: string }>()
</script>

<template>
  <div class="drawing-checks" v-if="index.has(id)">
    <strong
      ><ClipboardCheck />{{ title }} · 设计检查事项 <code>{{ id }}</code></strong
    >
    <ul>
      <li v-for="line in index.get(id)" :key="line">{{ line }}</li>
    </ul>
  </div>
</template>

<style scoped>
.drawing-checks {
  margin: 8px 0;
  padding: 9px 12px;
  border-left: 3px solid #daa03c;
  background: #fff8e9;
  border-radius: 4px;
  color: #644312;
  font-size: 13px;
  overflow-wrap: anywhere;
}
strong {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  color: #89580d;
  font-size: 12px;
}
code {
  color: inherit;
  font-size: 12px;
  min-width: 0;
}
ul {
  margin: 4px 0 0;
  padding-left: 18px;
}
li + li {
  margin-top: 3px;
}
</style>
