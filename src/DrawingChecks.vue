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
  margin: 10px 0 2px;
  padding: 9px 12px;
  border: 1px solid var(--amber-border, #f0d79e);
  border-left: 3px solid #d99726;
  background: var(--amber-bg, #fff5df);
  border-radius: 6px;
  color: var(--amber-ink, #644312);
  font-size: 12.5px;
  overflow-wrap: anywhere;
}
strong {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  color: var(--amber-ink, #89580d);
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
