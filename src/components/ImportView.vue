<script setup lang="ts">
import PlatformPicker from '../PlatformPicker.vue'
import { versions } from '../../server/domain.ts'
import { versionText } from '../workbench/api.ts'
import { useWorkbench } from '../workbench/useWorkbench.ts'

const {
  d,
  name,
  busy,
  form,
  rows,
  previous,
  delta,
  review,
  submit,
  platforms,
  importTag,
  tagName,
  origin,
  inlineCreate,
} = useWorkbench()
</script>
<template>
  <div class="notice" v-if="d.demo">
    当前为模拟库，请仅粘贴测试数据。真实验证请单独启动空白正式库。
  </div>
  <div class="importgrid">
    <div class="card pad">
      <h2>粘贴单台整机清单</h2>
      <p class="muted">从 PLM 导出表格中复制一列纯图号，不含标题、版本和路径，每行一件。</p>
      <label>整机唯一编码<input v-model.trim="form.id" placeholder="例如 TEST-001" /></label>
      <label
        >所属机型（选填）<select v-model="form.modelId" :disabled="busy">
          <option :value="null">暂不归属机型</option>
          <option v-for="m in d.parameters" :key="m.id" :value="m.id">
            {{ m.data.name }}{{ m.data.platform ? ' · ' + m.data.platform : '' }}
          </option>
        </select></label
      >
      <b>整机所属平台</b
      ><PlatformPicker
        :busy="busy"
        :tags="d.platforms"
        v-model="importTag"
        :create="inlineCreate"
      />
      <label
        >当前版本<select v-model="form.version">
          <option disabled value="">请选择</option>
          <option v-for="v in versions" :key="v">{{ v }}</option>
        </select></label
      >
      <label
        >总成号列<textarea
          rows="10"
          v-model="form.raw"
          placeholder="在此处按 Ctrl + V"
        ></textarea>
      </label>
      <button
        class="primary"
        @click="submit"
        :disabled="
          busy ||
          !form.id ||
          !form.version ||
          !d.resourceEditing ||
          !rows.length ||
          rows.length > 500 ||
          rows.some((r) => r.invalid)
        "
      >
        {{ review ? (previous ? '确认更新清单' : '确认新增配置') : '查看导入差异' }}
      </button>
    </div>
    <div class="card">
      <div class="cardtitle">
        <h2>{{ review ? '差异确认' : '清单预览' }} · {{ rows.length }} 行</h2>
        <span class="fill"></span
        ><span class="tag amber" v-if="previous"
          >已有 {{ versionText(previous.version) }} → {{ form.version || '请选择版本' }}</span
        >
      </div>
      <div class="hint">
        重复行保留原数量，表外分类保留原号。非纯图号请先核对。单次上限 500 行。
      </div>
      <div class="scroll library">
        <table v-if="!review">
          <thead>
            <tr>
              <th>行</th>
              <th>图号</th>
              <th>分类</th>
              <th>提示</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in rows" :key="r.row">
              <td>{{ r.row }}</td>
              <td>
                {{ r.id
                }}<small
                  >{{ tagName(origin(r.id)) }} · {{ platforms.relation(r.id, importTag) }}</small
                >
              </td>
              <td>{{ name(r.c) }}</td>
              <td :class="{ red: r.invalid }">{{ r.flags.join(' · ') || '通过' }}</td>
            </tr>
          </tbody>
        </table>
        <template v-else
          ><div class="delta" v-for="(r, ri) in delta" :key="ri">
            {{ r.kind }} · {{ r.c }} {{ name(r.c)
            }}<small>{{ r.from.join('、') || '—' }} → {{ r.to.join('、') || '—' }}</small>
          </div>
          <div class="empty" v-if="!delta.length">图号和数量均无变化</div></template
        >
      </div>
    </div>
  </div>
</template>
