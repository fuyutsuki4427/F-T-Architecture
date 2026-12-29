<script setup lang="ts">
import { ref, onMounted, watch, shallowRef } from 'vue'
import style from './parameters/style.css?inline'
import Panel from './parameters/App.vue'
import { updated, navigate, boms, showResources } from './parameters/bridge'
import { db, inspect, demo, open, page, resetFilters, queryIds } from './parameters/state'
import { resolvedTheme } from './workbench/theme.ts'
import type { State } from '../server/domain.ts'
const props = defineProps<{ state: State; vehicle: string; ids?: string[] }>()
const emit = defineEmits<{
  sync: []
  resources: [ids?: string[]]
  show: [id: string, act: string, other?: string]
}>()
defineExpose({
  inspectVehicle(id: string) {
    const m = db.value.find((m) => (m.codes ?? []).includes(id))
    if (!m) return false
    inspect(m)
    return true
  },
})
const host = ref<HTMLElement>()
const root = shallowRef<HTMLElement>()
onMounted(() => {
  const shadow = host.value!.attachShadow({ mode: 'open' })
  const styles = document.createElement('style')
  styles.textContent = style
  const container = document.createElement('div')
  container.id = 'app'
  shadow.append(styles, container)
  root.value = container
  demo.value = props.state.demo
  page.value = 0
  queryIds.value = undefined
  if (props.vehicle) resetFilters()
  if (props.ids) {
    resetFilters()
    queryIds.value = new Set(props.ids)
  }
  showResources.value = (ids) => {
    open('')
    emit('resources', ids)
  }
  navigate.value = (id, action, other) => {
    open('')
    emit('show', id, action, other)
  }
})
watch(
  () => props.state,
  (s) => (boms.value = s.boms),
  { immediate: true },
)
watch(updated, () => emit('sync'))
</script>
<template>
  <div ref="host" :data-theme="resolvedTheme"></div>
  <Teleport v-if="root" :to="root"
    ><Panel
      :vehicle="vehicle"
      :root="root"
      :platform="
        state.platforms.find(
          (t) =>
            t.id === state.bindings.find((b) => b.type === 'vehicle' && b.key === vehicle)?.platformId,
        )?.name || ''
      "
  /></Teleport>
</template>
