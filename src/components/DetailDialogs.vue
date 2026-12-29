<script setup lang="ts">
import { Copy, Trash2, Tag, Pencil } from 'lucide-vue-next'
import DrawingChecks from '../DrawingChecks.vue'
import ResourceEditor from '../ResourceEditor.vue'
import VersionBadge from '../VersionBadge.vue'
import PlatformPicker from '../PlatformPicker.vue'
import { parameterSummary } from '../vehicleQuery.ts'
import { code, diff } from '../../server/domain.ts'
import { prefixOf } from '../../server/platforms.ts'
import { nav, versionText } from '../workbench/api.ts'
import { useWorkbench } from '../workbench/useWorkbench.ts'

const {
  d,
  idx,
  checks,
  partVersions,
  label,
  dialog,
  busy,
  key,
  base,
  items,
  planName,
  part,
  history,
  detail,
  rule,
  editing,
  ack,
  pop,
  saveResource,
  example,
  load,
  match,
  save,
  erasePlan,
  exported,
  warningCount,
  warnings,
  copy,
  vehicles,
  draftChecks,
  editChecks,
  saveChecks,
  view,
  inspect,
  retire,
  addRule,
  refsForPart,
  referenceList,
  enter,
  platforms,
  targetTag,
  refTag,
  editTag,
  assignment,
  assignType,
  assignKeys,
  tagName,
  vehicleTag,
  origin,
  saveTag,
  inlineCreate,
  beginBind,
  bindTags,
  modelAssign,
  modelAssignCodes,
  beginBindModel,
  bindModel,
  useTarget,
} = useWorkbench()
</script>
<template>
  <ResourceEditor
    v-if="(dialog === '修改整机' || dialog === '修改总成') && editing"
    :resource="editing"
    :state="d"
    :platforms="platforms"
    :busy="busy"
    @cancel="pop()"
    @save="saveResource"
  />
  <template v-if="dialog === '图号设计检查事项'">
    <b>{{ label(part) }}</b> · <code>{{ part }}</code>
    <p class="muted">
      只对这个完整图号生效，所有使用它的方案共享。每行一条，最多 20 条，每条最多 500 字。
    </p>
    <label
      >设计检查事项
      <textarea
        v-model="draftChecks"
        rows="7"
        placeholder="填写检查内容、适用条件或依据，可粘贴多行"
      ></textarea>
    </label>
    <div class="line">
      <button v-if="checks.has(part)" class="link red" :disabled="busy" @click="saveChecks(true)">
        清除全部事项
      </button>
      <span class="fill"></span>
      <button @click="pop()">取消</button>
      <button class="primary" :disabled="busy || !draftChecks.trim()" @click="saveChecks()">
        保存事项
      </button>
    </div>
  </template>
  <template v-if="dialog === '编辑平台' || dialog === '新建平台'"
    ><label
      >平台名称<input
        v-model="editTag.name"
        maxlength="32"
        placeholder="例如 TE、TM 或自定义名称"
    /></label>
    <label>图号前缀（选填）<input v-model="editTag.prefixes" placeholder="例如 TE3A TE3B" /></label>
    <p class="muted">
      多个前缀用空格或逗号分隔。每个前缀只归属一个平台。修改前缀会重新识别未人工指定来源的总成。改名会同步到所有引用该标签的整机和方案。
    </p>
    <button class="primary" @click="saveTag" :disabled="busy || !editTag.name.trim()">
      保存平台
    </button></template
  >
  <template v-if="dialog === '归属机型'">
    <b>{{
      modelAssignCodes.length === 1
        ? modelAssignCodes[0]
        : '已选 ' + modelAssignCodes.length + ' 台整机'
    }}</b>
    <p class="muted">将所选整机唯一编码归属到上级机型，同一机型下允许挂接多个整机唯一编码。</p>
    <label>
      所属机型
      <select v-model="modelAssign" :disabled="busy">
        <option :value="null">未归属机型（解除关联）</option>
        <option v-for="m in d.parameters" :key="m.id" :value="m.id">
          {{ m.data.name }}{{ m.data.platform ? ' · ' + m.data.platform : '' }}
        </option>
      </select>
    </label>
    <button class="primary" :disabled="busy" @click="bindModel">确认应用</button>
  </template>
  <template v-if="dialog === '方案目标平台' || dialog === '标注整机平台' || dialog === '标注总成来源'">
    <template v-if="dialog === '方案目标平台'">
      <b>{{ base?.id }} · 参考整机所属平台 {{ tagName(vehicleTag(base?.id || '')) }}</b>
      <p>目标平台只影响当前方案的借用判断和资源排序，保存方案后可继续使用。</p>
    </template>
    <template v-else>
      <b>{{ assignKeys.length === 1 ? assignKeys[0] : '已选 ' + assignKeys.length + ' 项' }}</b>
      <p v-if="assignType === 'part'">
        按图号指定来源会应用于所有引用此图号的配置。选「按前缀识别」可取消人工指定。<span
          v-if="assignKeys.length === 1"
          >当前前缀 {{ prefixOf(assignKeys[0]) || '未识别' }} 对应
          {{ tagName(platforms.auto(assignKeys[0])) }}。</span
        >
      </p>
      <p v-else>设置整机所属平台，不更改清单中总成的来源平台。</p>
    </template>
    <PlatformPicker
      :busy="busy"
      :tags="d.platforms"
      v-model="assignment"
      :create="inlineCreate"
      :allow-auto="dialog === '标注总成来源'"
    />
    <button
      class="primary"
      :disabled="busy"
      @click="dialog === '方案目标平台' ? useTarget() : bindTags()"
    >
      确认应用
    </button>
  </template>
  <template v-if="dialog === '选择参考整机' || dialog === '打开方案'">
    <input v-model="key" placeholder="输入整机代号、案例名或方案名" />
    <template v-if="dialog === '选择参考整机'">
      <select v-model="refTag" aria-label="参考整机平台">
        <option value="*">全部平台 · 目标平台优先</option>
        <option value="">未标注</option>
        <option v-for="t in d.platforms" :key="t.id" :value="t.id">{{ t.name }}</option>
      </select>
      <div v-for="r in referenceList.slice(0, 80)" :key="r.id" class="entry">
        <span class="labelTag">{{ tagName(vehicleTag(r.id)) }}</span>
        <b>{{ r.id }} {{ example(r.id)?.title }}</b
        >{{ versionText(r.version) }} · {{ r.items.length }} 项<span class="fill"></span
        ><button @click="load(r)">以此创建</button>
      </div>
      <small>显示前 80 条，输入完整编号可定位更多配置。</small></template
    >
    <template v-else>
      <div v-for="p in d.plans.filter((r) => match(r.name, key))" :key="p.name" class="entry">
        <b>{{ p.name }}</b>{{ p.base.id
        }}<span class="labelTag">{{ tagName(p.platformId ?? vehicleTag(p.base.id)) }}</span
        ><span class="fill"></span><button @click="load(p.base, p)">打开</button
        ><button class="icon" aria-label="删除方案" @click="erasePlan(p)"><Trash2 /></button>
      </div>
      <p v-if="!d.plans.length">暂无已保存方案</p>
      <button @click="pop('选择参考整机')">从整机创建新方案</button>
    </template></template
  >
  <template v-if="dialog === '保存方案'"
    ><label>方案名称<input v-model="planName" maxlength="80" /></label>
    <p>目标平台 · {{ tagName(targetTag) }}。保存参考快照及当前清单，不计入在产配置统计。</p>
    <button class="primary" @click="save" :disabled="busy || !planName.trim()">
      确认保存
    </button></template
  >
  <template v-if="dialog === '复制到 NXTools'">
    <div class="notice" v-if="d.demo">模拟图号仅用于格式验证，请勿插入实际工作装配。</div>
    <div class="notice" v-if="warningCount">存在 {{ warningCount }} 对已知不匹配，请先处理。</div>
    <p>
      共 {{ items.length }} 行 · 保留顺序与重复图号。无表头、无修订。未连接
      Teamcenter，不能确认修订状态及接口兼容性。
    </p>
    <div class="notice" v-for="(m, mi) in warnings" :key="mi">{{ m }}</div>
    <label class="checkbox" v-if="warnings.length"
      ><input type="checkbox" v-model="ack" />已知悉全部提醒，仅确认本次复制</label
    >
    <textarea id="export" readonly rows="10" :value="exported"></textarea
    ><button class="primary" @click="copy" :disabled="!!warningCount || (!!warnings.length && !ack)">
      <Copy />复制纯图号
    </button></template
  >
  <template v-if="dialog === '总成应用记录'"
    ><div class="line">
      <button v-for="i in [8, 9, 10, 12]" :key="i" @click="enter(i, part)">{{ nav[i][0] }}</button>
    </div>
    <h3>{{ part }} · {{ label(part) }}</h3>
    <p>总成当前版本 <VersionBadge :version="partVersions.get(part)" /></p>
    <DrawingChecks :id="part" :index="checks" title="当前图号" />
    <button v-if="d.partChecks && idx.byId.has(part)" class="sub" @click="editChecks(part)">
      <Pencil />{{ checks.has(part) ? '编辑' : '添加' }}图号检查事项
    </button>
    <button class="labelTag" :disabled="!idx.byId.has(part)" @click="beginBind('part', [part])">
      <Tag />来源平台 · {{ tagName(origin(part)) }} ·
      {{ platforms.overrides.has(part) ? '手动指定' : '前缀识别' }}
    </button>
    <p>当前应用于 {{ idx.byId.get(part)?.length || 0 }} 个在产配置</p>
    <details v-for="g in refsForPart" :key="g.id" :open="g.id === targetTag">
      <summary>
        {{ tagName(g.id) }} · {{ g.refs.length }} 个配置
        {{ origin(part) && g.id && g.id !== origin(part) ? ' · 跨平台借用' : '' }}
      </summary>
      <div class="refs">
        <button class="link" v-for="v in g.refs" :key="v.id" @click="inspect(v)">{{ v.id }}</button>
      </div>
    </details></template
  >
  <template v-if="dialog === '整机明细' && detail">
    <div class="line detail-head">
      <b>{{ detail.id }}</b>
      <VersionBadge :version="detail.version" />
      <button class="labelTag" @click="beginBindModel([detail.id])">
        机型 · {{ vehicles.parameters.get(detail.id)?.data.name || '未归属' }}
      </button>
      <button class="labelTag" @click="beginBind('vehicle', [detail.id])">
        <Tag />{{ tagName(vehicleTag(detail.id)) }}
      </button>
      <span class="fill"></span>
      <button class="compact" @click="enter(7, detail.id)">
        {{ vehicles.parameters.has(detail.id) ? '查看参数' : '补录参数' }}
      </button>
      <button class="primary" @click="load(detail)">创建方案</button>
    </div>
    <p v-if="vehicles.parameters.has(detail.id)" class="parameter-brief">
      整机参数 · {{ parameterSummary(vehicles.parameters.get(detail.id)) }}
    </p>
    <details v-if="history.length">
      <summary>历史快照 · {{ history.length }}</summary>
      <div v-for="(h, i) in history" :key="h.stamp + i" class="delta">
        {{ h.bom.id }} · {{ h.bom.version || '—' }} · {{ h.stamp }} UTC
        <small
          v-for="(ch, ci) in diff(h.bom.items, (i ? history[i - 1].bom : detail).items)"
          :key="ci"
          >{{ ch.kind }} {{ ch.from.join('、') }} → {{ ch.to.join('、') }}</small
        >
      </div>
    </details>
    <table>
      <tbody>
        <tr v-for="(id, ri) in detail.items" :key="ri" @click="view(id)">
          <td>{{ code(id) }}</td>
          <td>{{ label(id) }}</td>
          <td>
            {{ id
            }}<small>{{ tagName(origin(id)) }} · {{ platforms.relation(id, vehicleTag(detail.id)) }}</small>
          </td>
        </tr>
      </tbody>
    </table>
    <button class="red" @click="retire(detail)">停产移出</button></template
  >
  <template v-if="dialog === '编辑关联规则'">
    <label v-for="k in ['a', 'b'] as const" :key="k"
      >分类 {{ k.toUpperCase()
      }}<select v-model="rule[k]">
        <option v-for="c in d.dict" :key="c.code" :value="c.code">{{ c.code }} · {{ c.name }}</option>
      </select></label
    >
    <label>关系类型<input v-model="rule.kind" maxlength="20" /></label
    ><label>检查事项<textarea v-model="rule.check" maxlength="500"></textarea></label>
    <p>双向生效。选择新的分类对将新增一条规则。</p>
    <button class="primary" @click="addRule" :disabled="busy">保存规则</button></template
  >
  <template v-if="dialog === '分类字典'"
    ><input v-model="key" placeholder="查找分类、名称或模块" />
    <p>附录 A 转录 · {{ d.dict.length }} 个代号 · 待核实受控版本</p>
    <table>
      <tbody>
        <tr
          v-for="c in d.dict.filter((x) => match(x.code + x.name + x.module, key))"
          :key="c.code"
        >
          <td>{{ c.module }}</td>
          <td>{{ c.code }}</td>
          <td>
            {{ c.name }}<small>{{ c.note }}</small>
          </td>
        </tr>
      </tbody>
    </table></template
  >
  <template v-if="dialog === '使用说明'"
    ><h3>1　选择基准</h3>
    <p>
      点击参考整机编码切换配置。模拟库的案例栏可切换柴油、纯电的驾驶室和安全架配置。DM 图号均为合成数据。
    </p>
    <h3>平台标签</h3>
    <p>
      在「平台标签」登记名称和可选图号前缀。在整机库、总成库点击标签或多选批量标注。方案默认沿用参考整机平台，点击目标平台可切换。跨平台借用仍可选，使用记录仅作为参考。
    </p>
    <h3>三维查看</h3>
    <p>
      在「三维总成」标题栏选择「缩小」可腾出更多空间查看清单。选择「隐藏」后，点击同一位置的「标准」或「缩小」即可恢复。当前浏览器会记住选择。
    </p>
    <p>
      拖动旋转，右键平移，滚轮缩放。点模型或标注切换总成，用下拉框精确定位。可切换分系统视图、拖动拆分滑块，点「单独查看」检查内部件。大图按
      Esc 返回。三维模型仅按分类示意，不推断图号间的实际尺寸或干涉。
    </p>
    <h3>2　试换前桥</h3>
    <p>
      在「总成资源库」点击「修改」维护当前版本。相同图号共享版本，与整机版本独立。可筛选「待核实」查找尚未填写版本的图号。
    </p>
    <p>
      在「总成资源库」或「总成联动」按完整图号维护设计检查事项。直接替换、选用关联件或整组替换时，先核对原件和候选件下方的事项。未填写事项的图号仍需自行核对。
    </p>
    <p>
      点击 311
      前桥，选择替换。检查总成联动，点击任一关联项可查看搭配证据、选取历史配套件。变更影响汇总所有改动和两级关系。
    </p>
    <h3>3　保存与交接</h3>
    <p>
      保存方案后可随时重新打开。复制纯图号后在 NXTools
      中使用快速整机方案。历史记录、规则和示意图不能代替接口校核。
    </p>
    <h3>4　维护资源</h3>
    <p>
      粘贴完整单列清单，填写整机编码并选择 S、S转A 或
      A。点击资源库中的「修改」可预览差异并确认保存。总成改号会同步更正所有在产引用，只换一台请修改该整机的清单。
    </p></template
  >
</template>
