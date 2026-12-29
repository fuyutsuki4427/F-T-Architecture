# T-Architecture

拖拉机整机工程工作台 1.2.0 · 本机试用版。

- [整机参数库、接口档案、更改复核、关联发现、通用化与案例](docs/工程工作台.md)

- [试用与现场验证](docs/快速开始.md)
- [内网部署准备](docs/内网部署.md)

## 开发

Windows x64，Node.js 24.14.1，Vue 3，TypeScript，内置 SQLite。开发机需安装 Rust 和 Cargo。首次运行 npm ci，再依次执行 npm run build、npm test、npm start。离线构建需预先缓存锁定依赖。构建产物位于 web。运行阶段无 npm 依赖。

内部附录数据保存在独立的 private/dictionary.json，不进入 Git。新检出时先从授权离线包恢复该文件。格式为带 rows 数组的对象，每条提供 code、name、module、groupName、note，未拆分类可用 null 代号。源文件为 UTF-8。数据库、备份及便携包均不得推送到公开仓库。

## 资源修改

整机和总成的当前版本分别维护，只允许 S、S转A、A。同一完整图号共享总成版本。资源库默认查看，点击「修改」进入草稿，预览影响后确认保存。更正编码或图号还需输入原值。整机清单修改只影响单台，图号更正同步所有在产引用。原清单进入历史，保存过的方案保留原快照。详见[资源库操作说明](docs/快速开始.md)。

## 平台数据

平台采用稳定 ID，名称和前缀可以更新。server/platforms.ts 计算来源、候选排序和使用证据。模拟库第一次升级只添加标签和映射，正式库不预填。平台标签不写入冻结 BOM，当前平台归属与应用统计会随着人工修正重新计算。保存方案会单独记录目标平台。

## 图号设计检查事项

在总成资源库或工作台按完整图号维护检查事项。SQLite 按图号独立存储，所有引用该图号的方案共享最新内容。分类关联规则、图号对的工程结论和单个图号的检查事项分别维护。替换时显示图号提醒，导出清单仍为纯图号。

## 代码

- **后端服务（`server/`）**：
  - `server/main.ts`：本机 HTTP 服务、静态资源分发与可选受控内网代理入口。
  - `server/domain.ts`：图号解析、数量差异、同配索引、整组追溯和两级规则遍历，前后端与测试共用。
  - `server/store.ts`、`server/storeSchema.ts`、`server/storeMutations.ts`：SQLite 状态仓储门面、库表初始化/增量迁移及事务写入与乐观锁校验。
  - `server/parameters.ts`、`server/parameterCalculator.ts`、`server/parameterBatch.ts`：整机参数库读写、离线 Rust 计算组件调用及批量校验/预演/入库逻辑。
  - `server/engineering.ts`、`server/actions.ts`、`server/platforms.ts`、`server/fixtures.ts`、`server/migrate.ts`：接口档案、更改影响追溯、关联发现、通用化分析、平台归属计算、模拟数据生成与 TracBase 数据迁移。
- **离线参数计算与 Excel 组件（`calculator/`）**：Rust 实现的参数清洗、加权选型排序与 Excel 读写工具（构建为 `ta-calculator`）。
- **前端界面（`src/`）**：
  - `src/App.vue`、`src/workbench/`（`api.ts`、`theme.ts`、`useWorkbench.ts`、`usePlatformState.ts`）：应用主壳、浅色/深色/跟随系统主题管理与统一状态组合式模块。
  - `src/components/`（`WorkbenchView.vue`、`LibraryViews.vue`、`PlatformsView.vue`、`ImportView.vue`、`SwapDialogs.vue`、`DetailDialogs.vue`）：方案工作台、整机/总成资源库、对比与规则、平台管理、清单导入及通用弹窗视图。
  - `src/Engineering.vue` 及子视图（`Ports.vue`、`Analysis.vue`、`Discovery.vue`、`Commonality.vue`、`Cases.vue`、`InterfaceCompare.vue`）：工程工作台五大分析模块与接口对比组件。
  - `src/Machine.vue`、`src/MachineFlat.vue`、`src/studio.ts`、`src/assemblies.ts`、`src/bonnet.ts`：三维交互视图、二维回退图与按需加载的 Three.js 场景引擎。
  - `src/ParameterPanel.vue` 与 `src/parameters/`（含 `styles/`）：通过 Shadow DOM 隔离嵌入的整机参数库（查询、对比、智能选型、参数分布图表、批量录入）。
  - `src/style.css` 与 `src/styles/`（`tokens.css`、`shell.css`、`workbench.css`、`overlays.css`）：全局设计 Token、壳层、工作台与弹窗响应式样式。
- **三维建模与离线打包（`assets/`、`tools/`）**：
  - `assets/tractor.glb` 已内置。需要重建时使用 Blender 5.3.1，以命令 `blender -b --factory-startup --python-exit-code 1 -P tools/tractor.py` 生成 `work/TA-40.blend` 和 GLB，然后执行测试和构建。分组名 `TA_` 后接三位分类，网格按材质分开。`tools/model/` 下按车身、底盘、动力、悬挂、车轮和摄影棚拆分脚本。附加 `-- --draft --preview` 可快速生成 `work/preview.glb` 和 `work/TA-preview.blend`，略过烘焙且不会覆盖正式资源。
  - 另用同一命令附加 `-- --options` 生成 `assets/options.glb`，包含 452、461、620 和 241～247。工作台合并两份本地模型，按清单分类显示。单独生成整车可附加 `-- --rops`、`-- --electric` 或 `-- --rops --electric`，在 `work` 目录输出各自的 GLB 与 Blender 文件。
  - `tools/package.py` 按白名单打包运行时、所有 `server/*.ts` 模块、`web/` 产物、计算组件与文档。

## 三维资源

TA / 165 为原创概念示意。参照 John Deere 6R 手册的整车比例、动力和挂接示意，以及《profi》2025 年 8 月 Fendt 620 Vario 试车照片中的驾驶室、后悬挂和行走系统。未嵌入厂商图像、CAD 或品牌标识。演示轴距 2.62 m，打开角 68°，均为模型参数。每个分类只有一种几何，不能用于接口尺寸、运动包络或安全判断。

工作台按 GLB 中的铰点和安装点驱动开罩动作。Blender 文件设有原生约束，选中 TA_471 修改 Y 轴旋转即可开合，TA_478 和气撑杆自动跟随。F12 用 Cycles 渲染。摄影棚和相机位于 Studio 集合，默认只参与渲染，未写入 GLB。

## 离线打包

1. 完成构建和测试，将 Node.js 24.14.1 官方发行许可置于 `work/NODE-LICENSE.txt`。同版本重新打包前先留存需要回退的旧包。
2. 运行 `python tools/package.py`，输出为 `dist/T-Architecture-1.2.0-Windows-x64.zip`。文档改动也需重新打包。ZIP 包含内部分类字典，不含业务数据库，仅限授权范围流转。
3. 运行 `python tools/smoke.py`。脚本按 package.json 的版本选包，在临时目录验证 603 台模拟配置、两份三维模型、正式库隔离、写入与重启、历史记录和代理请求校验。
4. 验证通过后，在 PowerShell 中执行下列命令生成同名校验文件。将 ZIP 和校验文件一起交付，保留校验值以区分同版本的不同构建。

```powershell
$zip = Get-Item -LiteralPath .\dist\T-Architecture-1.2.0-Windows-x64.zip
$hash = (Get-FileHash -LiteralPath $zip.FullName -Algorithm SHA256).Hash
"$hash  $($zip.Name)" | Set-Content -LiteralPath ($zip.FullName + '.sha256') -Encoding ascii
```
