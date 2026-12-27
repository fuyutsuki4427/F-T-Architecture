<script setup lang="ts">
import { Tags, Tag, Pencil, Info } from 'lucide-vue-next'
import { useWorkbench } from '../workbench/useWorkbench.ts'

const { d, idx, platformStats, vehicleTag, origin, openLibrary, openEditor } = useWorkbench()
</script>
<template>
  <section class="card">
    <div class="pad">
      <h2><Tags />平台管理</h2>
      <p class="muted">
        整机所属平台由你指定。总成来源按完整图号的人工标注优先，其次匹配已登记的四位前缀。方案可独立切换目标平台。
      </p>
      <div class="line">
        <button @click="openLibrary(1, '')">
          未标注整机 · {{ d.boms.filter((r) => !vehicleTag(r.id)).length }}
        </button>
        <button @click="openLibrary(2, '')">
          未标注总成 · {{ [...idx.byId.keys()].filter((i) => !origin(i)).length }}
        </button>
      </div>
    </div>
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th>平台名称</th>
            <th>图号前缀</th>
            <th>在产整机</th>
            <th>来源总成</th>
            <th>借入图号数</th>
            <th>维护</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="t in platformStats" :key="t.id">
            <td>
              <span class="labelTag"><Tag />{{ t.name }}</span>
            </td>
            <td>
              <code>{{ t.prefixes.join(' · ') || '—' }}</code>
            </td>
            <td>
              <button class="link" @click="openLibrary(1, t.id)">{{ t.vehicles }} 个配置</button>
            </td>
            <td>
              <button class="link" @click="openLibrary(2, t.id)">{{ t.parts }} 个图号</button>
            </td>
            <td>{{ t.borrowed }}</td>
            <td>
              <button class="link" @click="openEditor(t)"><Pencil />编辑</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-if="!d.platforms.length" class="empty">
      还没有平台标签 <button @click="openEditor()">创建第一个平台</button>
    </div>
    <div class="hint">
      <Info />借入图号数按平台内所有在产整机使用的外平台总成去重统计，排除来源未标注的图号。方案草稿不计入统计。
    </div>
  </section>
</template>
