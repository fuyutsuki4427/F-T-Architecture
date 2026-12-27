# T-Architecture

拖拉机整机工程工作台 1.0.1 · 本机试用版。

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

- server/domain.ts 实现图号解析、数量差异、同配索引、整组追溯和两级规则遍历，前端与测试共用。
- server/fixtures.ts 包含模拟数据发生器和待审核的工程检查规则。
- server/store.ts 封装 SQLite、历史快照和并发提交检查。
- server/main.ts 提供本机 HTTP 服务与可选受控代理入口。
- src/App.vue、src/Machine.vue 分别提供业务界面和三维交互视图。src/studio.ts 按需加载 Three.js。src/assemblies.ts 定义分类、标注点和分系统视图。
- assets/tractor.glb 已内置。需要重建时使用 Blender 5.3.1，以命令 blender -b --factory-startup --python-exit-code 1 -P tools/tractor.py 生成 work/TA-40.blend 和 GLB，然后执行测试和构建。分组名 TA_ 后接三位分类，网格按材质分开。tools/model/ 下按车身、底盘、动力、悬挂、车轮和摄影棚拆分脚本。附加 -- --draft --preview 可快速生成 work/preview.glb 和 work/TA-preview.blend，略过烘焙且不会覆盖正式资源。

- 另用同一命令附加 `-- --options` 生成 assets/options.glb，包含 452、461、620 和 241～247。工作台合并两份本地模型，按清单分类显示。单独生成整车可附加 `-- --rops`、`-- --electric` 或 `-- --rops --electric`，在 work 目录输出各自的 GLB 与 Blender 文件。

## 三维资源

TA / 165 为原创概念示意。参照 John Deere 6R 手册的整车比例、动力和挂接示意，以及《profi》2025 年 8 月 Fendt 620 Vario 试车照片中的驾驶室、后悬挂和行走系统。未嵌入厂商图像、CAD 或品牌标识。演示轴距 2.62 m，打开角 68°，均为模型参数。每个分类只有一种几何，不能用于接口尺寸、运动包络或安全判断。

工作台按 GLB 中的铰点和安装点驱动开罩动作。Blender 文件设有原生约束，选中 TA_471 修改 Y 轴旋转即可开合，TA_478 和气撑杆自动跟随。F12 用 Cycles 渲染。摄影棚和相机位于 Studio 集合，默认只参与渲染，未写入 GLB。

## 离线打包

构建后将所用 Node.js 24.14.1 官方发行许可置于 work/NODE-LICENSE.txt，运行 python tools/package.py。打包白名单排除数据库及工作目录。ZIP 包含分类字典，请仅在授权范围流转。
