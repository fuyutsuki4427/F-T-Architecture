<script setup lang="ts">
import { computed } from 'vue'
import { currentVersion } from '../server/domain.ts'

const props = defineProps<{ version?: string }>()
const value = computed(() => currentVersion(props.version ?? ''))
</script>

<template>
  <span
    class="tag"
    :class="value === 'A' ? 'green' : value ? 'blue' : 'amber'"
    :title="value ? undefined : '版本待核实，请点击修改选择当前版本'"
    >{{ value || '—' }}</span
  >
</template>
