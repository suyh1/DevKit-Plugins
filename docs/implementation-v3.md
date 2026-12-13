# DevKit V3.1 执行台账

**D42 后复核 · 70 项保留通过，6 项待验收，M07 进行中。** 旧统计保留在 D42 恢复点。详见[接续方案附录 D](architecture-v3.1.md#resume-d42)。 [D42 证据](evidence/frozen-d42/README.md) · [逐插件业务](evidence/business-review.md) · [命中复核](evidence/boundary-review.md)。环境列记录本机，其他平台按证据中的托管运行器结果计。

[实施基线](architecture-v3.1.md) · [逐包映射](v3-ownership.md) · [源码及测试定位](v3-references.json)

## M00 · 2026-12-13

main 与远端相同，初始工作区干净。DevKit cacc889d42ed00274f55523c69b8a65c11c32e3c，DevKit-Plugins af4c9eb18ef48c328cec6eb7051e792e42e95526。签名校验后实数 43 包、58 声明、38 逻辑插件、53 入口。themes.ts 含默认及 11 可选风格。已有动态入口、客户端和服务加载，静态宿主归属和业务分支仍待移除。

Windows x64 Node 24.14.1，npm ls 与安装锁核对通过。两仓 npm test 基线 693 + (101 + 103) 通过，0 失败，两个 posttest 均因无改动跳过。Linux x64、ARM64 和 macOS ARM64 未运行。本机回退目录 D:/myself-project/devkit-v31-backup-20261213 包含经 git bundle verify 的两仓 main 历史、两份 dist、宿主 configs 与 base-h.log、base-p.log。仅在隔离路径恢复匹配版本，不覆盖当前数据。正式锁 SHA-256 d78f3e4b5e5e2c80f138b49523896cd3a453282fed6ca8b62decc7f3a2c57e35。

以上为 M00 建账时的基线。最新进度见文末的 D42 后复核。

|编号|章节与任务|责任仓库|负责人|依赖|状态|代码 SHA|环境|实测|证据|阻塞|
|---|---|---|---|---|---|---|---|---|---|---|
| C01 | 附录 B 导入完整基线，按四个平台和远程目标切换 | 插件 | Codex | M04 | 已通过 | 017661b / 2e26d8a + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 附录 A 主入口和主分类逐个比对，四平台 43/58/38/53，无孤立入口 | [冻结记录](evidence/frozen-d38/README.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| C02 | 附录 B 在“创作与生成”和“测试与验证”分别检索 Mock，再同时选择两项 | 插件 | Codex | M02 | 已通过 | 017661b / 2e26d8a + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 冻结契约分别匹配生成和模拟入口，合并为 1 个插件 | [冻结记录](evidence/frozen-d38/README.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| C03 | 附录 B 录入以 AI 或普通算法实现的两个语音转文字插件，另录入一个仅供调用的识别引擎 | 插件 | Codex | M04 | 已通过 | ab28a03 / 842a56f / c6cfb01 / 1a409d8 + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | AI 和常规转写按结果归类，可调用引擎区分为提供者 | [双端冻结](evidence/frozen-d36/README.md) · [分类断言](../tests/taxonomy.test.mjs) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| C04 | 附录 B 录入屏幕朗读扩展、音频文件转写工具、设备驱动、离线词典资源 | 插件 | Codex | M04 | 已通过 | ab28a03 / 842a56f / c6cfb01 / 1a409d8 + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 读屏、转写、驱动及词典分别归入四类 | [双端冻结](evidence/frozen-d36/README.md) · [分类断言](../tests/taxonomy.test.mjs) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| C05 | 附录 B 录入生成设计图的工具、配色主题、侧边导航和只显示业务指标的卡片 | 插件 | Codex | M04 | 已通过 | ab28a03 / 842a56f / c6cfb01 / 1a409d8 + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 创作工具、实际主题与布局、计算型卡片按用途归类 | [双端冻结](evidence/frozen-d36/README.md) · [分类断言](../tests/taxonomy.test.mjs) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| C06 | 附录 B 输入未登记领域、错误分类、重复平台包、无效主入口、未声明的入口覆盖、循环替代关系 | 插件 | Codex | M01 | 已通过 | 1a580a9 + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 隔离构建输入诊断，错误领域、分类、平台、入口、覆盖与循环替代全部拒绝 | [对照](evidence/taxonomy-review.md) · [新版拒绝提示](evidence/frozen-d40/README.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| C07 | 附录 B 在冻结的旧宿主中安装带新分类的签名离线包，执行改名、合并、拆分和回退 | 插件 | Codex | M01 | 已通过 | 017661b / 3b99405 / 3a7467d / 016d93b + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 签名离线拆分与回滚、原始草稿、改名合并、历史筛选、分类与权限不变，D40 及 D42 补验 v99 提示 | [对照](evidence/taxonomy-review.md) · [新版拒绝提示](evidence/frozen-d40/README.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| C08 | 附录 B 同一插件的两个入口分别声明不同领域和不同类别，交叉选择不在同一入口上的条件 | 插件 | Codex | M04 | 已通过 | 1a580a9 / 209fdea + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 同入口过滤，禁用整栏后搜索及深链接不可用，接口 404。仅缺操作权限返回 403，授权 200 | [契约](../tests/taxonomy.test.mjs) · [访客](evidence/frozen-d38/restricted.json) · [窄屏](evidence/frozen-d38/hidden-390.png) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| C09 | 附录 B 用相同输入分别查阅记录、诊断成因、验证合规、执行恢复 | 插件 | Codex | M04 | 已通过 | ab28a03 / 842a56f / c6cfb01 / 1a409d8 + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 同一领域查看、分析、验证、保护的分类回归通过 | [双端冻结](evidence/frozen-d36/README.md) · [分类断言](../tests/taxonomy.test.mjs) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| C10 | 附录 B 仅更换分类、标签和商店展示名，再尝试调用未授权操作 | 插件 | Codex | M01 | 已通过 | ab28a03 / 842a56f / c6cfb01 / 1a409d8 + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 分类及显示变更不自动启用，注册表保持一致，未授权操作四次被拒绝 | [双端冻结](evidence/frozen-d36/README.md) · [分类断言](../tests/taxonomy.test.mjs) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| M00 | 七 建立台账 | 插件 | Codex | 不适用，首项 | 已通过 | d5ab44c / 016d93b + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 77 项固定编号、两仓基线、配置与构建回退点及 183 处原始命中均已核对 | [归属](v3-ownership.md) · [逐插件](evidence/business-review.md) · [逐文件复核](evidence/boundary-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| M01 | 七 统一注册 | 两仓 | Codex | M00 | 待验收 | 3b99405 / 016d93b + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 空宿主、引入新包、注册与拒绝、升级和恢复。C06、C07、C10、V01 通过 | [D38](evidence/frozen-d38/README.md) · [对照](evidence/taxonomy-review.md) · [新版拒绝提示](evidence/frozen-d40/README.md) · [D42](evidence/frozen-d42/README.md) · [复核](architecture-v3.1.md) | 修复完整键路由，收窄 SDK 业务类型，补签名冲突回归。 |
| M02 | 七 打通两个代表插件 | 两仓 | Codex | M01 | 待验收 | 017661b / 016d93b + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | P06、P10 和 C02 通过，归档 403/401/200，Mock 10→7，双端同一批包，V02 和 V03 通过 | [D38](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) · [复核](architecture-v3.1.md) | 原归档、Mock 结果保留。M01 修复后复验权限、路由及双端输出。 |
| M03 | 七 试点主题和 UI | 两仓 | Codex | M02 | 待验收 | 017661b / 3a7467d / 016d93b + 407df71 / 4be528b / 2c8d1d7 | Windows x64 · Node 24.14.1 | T06、T09、V07、V08 通过。侧栏和最近使用分别为 1.0.0，独立升级 9.0.0 后回滚，声明及摘要见 D42 布局表 | [组合](evidence/appearance-review.md) · [终端与图表](evidence/appearance-render.md) · [D42](evidence/frozen-d42/README.md) · [声明](../plugins/ui-side-navigation/plugin.json) · [组件](../plugins/ui-recent-widget/plugin.json) · [复核](architecture-v3.1.md) | 补多区域推荐、部分替换、可定位故障的局部恢复。 |
| M04 | 七 迁移其余外观和目录 | 两仓 | Codex | M03 | 待验收 | 017661b / 016d93b + 407df71 / 4be528b / 2c8d1d7 | Windows x64 · Node 24.14.1 | 11 主题、8 布局、C01 至 C10、V05 和 V06 通过，核心界面与动态目录、分类、基础回退复核 | [组合](evidence/appearance-review.md) · [终端与图表](evidence/appearance-render.md) · [对照](evidence/taxonomy-review.md) · [新版拒绝提示](evidence/frozen-d40/README.md) · [D42](evidence/frozen-d42/README.md) · [复核](architecture-v3.1.md) | 补浅深色分别指定主题，核验商店与设置预览及缺失主题提示。 |
| M05 | 七 迁完所有业务界面和搜索 | 两仓 | Codex | M04 | 待验收 | d5aa7a7 / d025194 / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 18 栏目与 26 工具动态注册。实测 114 入口，483 + 15 联调。检索、帮助、业务停用与恢复见 V03、V04 和业务表 | [逐插件](evidence/business-review.md) · [逐文件复核](evidence/boundary-review.md) · [D42](evidence/frozen-d42/README.md) · [复核](architecture-v3.1.md) | 原业务通过证据保留。复验新入口键下的检索、收藏、草稿和帮助。 |
| M06 | 七 迁完共享与协议 | 两仓 | Codex | M05 | 待验收 | febb8e2 / ea274d9 + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 38 个逻辑插件及 V09 复核。17 包配置说明、权限和任务撤销、断连重试、两架构原生串口及三目标 SSH 回环 | [逐插件](evidence/business-review.md) · [协议](evidence/driver-verification.md) · [D42](evidence/frozen-d42/README.md) · [四平台](https://github.com/suyh1/DevKit-Plugins/actions/runs/49126134242) · [复核](architecture-v3.1.md) | 原服务通过证据保留。复验共享、协议身份、撤权、断连和清理。 |
| M07 | 七 去掉旧目录和构建依赖 | 两仓 | Codex | M06 | 进行中 | 407df71 / 016d93b + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 两仓独立构建与联调完成，C、V 全部复核。D42 十组退出 0，未发布。原始扫描 183 处，新增绑定 0。正式 verify 拒绝开发包 | [逐文件复核](evidence/boundary-review.md) · [D40](evidence/frozen-d40/README.md) · [D42](evidence/frozen-d42/README.md) · [四平台](https://github.com/suyh1/DevKit-Plugins/actions/runs/49126134242) · [复核](architecture-v3.1.md) | 已复现旧包注册，待移除旧执行路径、审计、隔离交付演练及新冻结。 |
| P01 | 附录 A task-search | 插件 | Codex | M06 | 已通过 | d5aa7a7 / d025194 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 智能搜索 62 个问题，命中 50、正确放弃 12。另测禁用和恢复。包、权限声明、双语帮助与双端六步核对通过 | [入口及回归](evidence/client-registration.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P02 | 附录 A code-format | 插件 | Codex | M06 | 已通过 | d5aa7a7 / d025194 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 五种格式化模式、撤销、复制、导出、转发。包、权限声明、双语帮助与双端六步核对通过 | [入口及回归](evidence/client-registration.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P03 | 附录 A frontend-performance | 插件 | Codex | M06 | 已通过 | ba7babb / 0a0cd46 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | Source Map、CPU 火焰图、体积报告示例及两档宽度。包、权限声明、双语帮助与双端六步核对通过 | [报告及编辑器](evidence/reports.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P04 | 附录 A git | 插件 | Codex | M06 | 已通过 | ab28a03 / 842a56f / a58e136 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 真实本地仓库的部分暂存、提交、分支和上游，另验布局。包、权限声明、双语帮助与双端六步核对通过 | [操作与布局](evidence/desktop-34.md) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P05 | 附录 A java-diagnostics | 插件 | Codex | M06 | 已通过 | ba7babb / 0a0cd46 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 线程栈、GC 停顿、JAR、Maven 四项示例。包、权限声明、双语帮助与双端六步核对通过 | [报告及编辑器](evidence/reports.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P06 | 附录 A project-archive | 插件 | Codex | M02 | 已通过 | f8f0308 / e466682 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 实际项目压缩与下载，拒绝越权及跨用户删除，撤权与再授权。包、权限声明、双语帮助与双端六步核对通过 | [冻结与布局](evidence/frozen-d9/README.md) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P07 | 附录 A protobuf | 插件 | Codex | M06 | 已通过 | ba7babb / 0a0cd46 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | Protobuf 字段差异与兼容性报告、布局。包、权限声明、双语帮助与双端六步核对通过 | [报告及编辑器](evidence/reports.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P08 | 附录 A excel | 插件 | Codex | M06 | 已通过 | d5aa7a7 / d025194 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | Excel 文件、工作表切换和结果。包、权限声明、双语帮助与双端六步核对通过 | [入口及回归](evidence/client-registration.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P09 | 附录 A geography | 插件 | Codex | M06 | 已通过 | ab28a03 / 842a56f / a58e136 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 离线坐标分析、转换与地图渲染。包、权限声明、双语帮助与双端六步核对通过 | [操作与布局](evidence/desktop-34.md) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P10 | 附录 A mock-data | 插件 | Codex | M02 | 已通过 | 911765b / 43c78e6 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 桌面 10→7 条、独立服务输出与工作区读写授权。包、权限声明、双语帮助与双端六步核对通过 | [测试及限制](evidence/frozen-d9/README.md) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P11 | 附录 A parquet | 插件 | Codex | M06 | 已通过 | d5aa7a7 / d025194 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | Parquet 文件、列筛选及窄屏。包、权限声明、双语帮助与双端六步核对通过 | [入口及回归](evidence/client-registration.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P12 | 附录 A db-workbench | 插件 | Codex | M06 | 已通过 | ab28a03 / 842a56f / a58e136 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | SQLite 只读、Redis 首末项、服务集成和读屏。包、权限声明、双语帮助与双端六步核对通过 | [操作与布局](evidence/desktop-34.md) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P13 | 附录 A sql-analysis | 插件 | Codex | M06 | 已通过 | ba7babb / 0a0cd46 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 日志转 SQL、执行计划、方言转换、DDL 分析。包、权限声明、双语帮助与双端六步核对通过 | [报告及编辑器](evidence/reports.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P14 | 附录 A sqlite-viewer | 插件 | Codex | M06 | 已通过 | d5aa7a7 / d025194 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | SQLite 只读离线查看、虚拟列、CSV。包、权限声明、双语帮助与双端六步核对通过 | [入口及回归](evidence/client-registration.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P15 | 附录 A font-inspector | 插件 | Codex | M06 | 已通过 | d5aa7a7 / d025194 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | Arial 文件解析及样字渲染。包、权限声明、双语帮助与双端六步核对通过 | [入口及回归](evidence/client-registration.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P16 | 附录 A image-tools | 插件 | Codex | M06 | 已通过 | d5aa7a7 / d025194 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | WebP→PNG 实际导出，另测像素差异和站点图标。包、权限声明、双语帮助与双端六步核对通过 | [入口及回归](evidence/client-registration.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P17 | 附录 A mermaid | 插件 | Codex | M06 | 已通过 | d5aa7a7 / d025194 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 离线绘图、缩放、资源加载和禁用后恢复。包、权限声明、双语帮助与双端六步核对通过 | [入口及回归](evidence/client-registration.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P18 | 附录 A svg-optimizer | 插件 | Codex | M06 | 已通过 | ba7babb / 0a0cd46 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | SVG 优化示例及两档宽度。包、权限声明、双语帮助与双端六步核对通过 | [报告及编辑器](evidence/reports.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P19 | 附录 A documents | 插件 | Codex | M06 | 已通过 | ab28a03 / 842a56f / a58e136 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 知识库双端编辑、版本冲突保留副本、只读、24 种焦点配色。包、权限声明、双语帮助与双端六步核对通过 | [操作与布局](evidence/desktop-34.md) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P20 | 附录 A linux-manual | 插件 | Codex | M06 | 已通过 | 805560c / 0748c51 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 23 章手册、目录及全文查找、停用后保留个人文档、恢复和只读。包、权限声明、双语帮助与双端六步核对通过 | [逐项日志](evidence/m07-first.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P21 | 附录 A project-todos | 插件 | Codex | M06 | 已通过 | ab28a03 / 842a56f / a58e136 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 待办迁移后重新打开、双端授权与布局。包、权限声明、双语帮助与双端六步核对通过 | [操作与布局](evidence/desktop-34.md) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P22 | 附录 A whiteboard | 插件 | Codex | M06 | 已通过 | ab28a03 / 842a56f / a58e136 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 80 张画板末项可见、双会话批注与授权。包、权限声明、双语帮助与双端六步核对通过 | [操作与布局](evidence/desktop-34.md) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P23 | 附录 A file-transfer | 插件 | Codex | M06 | 已通过 | 972a8b3 / f272ccf + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | FTP 列表、上传下载、重名拒绝及连接租约。包、权限声明、双语帮助与双端六步核对通过 | [会话实测](evidence/display-grants.md) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P24 | 附录 A protocol-lab | 插件 | Codex | M06 | 已通过 | 3270784 / afa44ff / 1018dde / 4801f02 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | TCP 应答、Modbus 解码、断连释放与重连。包、权限声明、双语帮助与双端六步核对通过 | [冻结和联调](evidence/frozen-d21/README.md) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P25 | 附录 A relay | 插件 | Codex | M06 | 已通过 | f8f0308 / e466682 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 隧道状态、路由恢复与回滚。Windows 及 Linux 路由 CI。包、权限声明、双语帮助与双端六步核对通过 | [冻结与布局](evidence/frozen-d9/README.md) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P26 | 附录 A remote-desktop | 插件 | Codex | M06 | 已通过 | 972a8b3 / f272ccf + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | VNC 登录、重连、只读，网页网关剪贴板与文件往返。包、权限声明、双语帮助与双端六步核对通过 | [会话实测](evidence/display-grants.md) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P27 | 附录 A telnet | 插件 | Codex | M06 | 已通过 | 972a8b3 / f272ccf + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | Telnet 协商与换行、会话占用、停用与切换。包、权限声明、双语帮助与双端六步核对通过 | [会话实测](evidence/display-grants.md) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P28 | 附录 A traffic-proxy | 插件 | Codex | M06 | 已通过 | 65d7e13 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 真实本机 HTTP 转发、故障模拟、HAR、长连接与释放。包、权限声明、双语帮助与双端六步核对通过 | [联调](evidence/m05.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P29 | 附录 A audit-release | 插件 | Codex | M06 | 已通过 | 65d7e13 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 发布单登记与审计回归，访客权限。包、权限声明、双语帮助与双端六步核对通过 | [联调](evidence/m05.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P30 | 附录 A containers | 插件 | Codex | M06 | 已通过 | 65d7e13 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | Compose 注册、备份、表单错误读屏、容器 CI。包、权限声明、双语帮助与双端六步核对通过 | [联调](evidence/m05.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P31 | 附录 A cron-jobs | 插件 | Codex | M06 | 已通过 | 65d7e13 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | Cron 预览、命令执行、任务租约、重试与访客撤权。包、权限声明、双语帮助与双端六步核对通过 | [联调](evidence/m05.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P32 | 附录 A incident-blackbox | 插件 | Codex | M06 | 已通过 | 65d7e13 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 脱敏快照、时间线、Markdown 导出及草稿恢复。包、权限声明、双语帮助与双端六步核对通过 | [联调](evidence/m05.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P33 | 附录 A runbooks | 插件 | Codex | M06 | 已通过 | 65d7e13 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 脚本执行、权限边界与表单失败读屏。包、权限声明、双语帮助与双端六步核对通过 | [联调](evidence/m05.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P34 | 附录 A terminal-tools | 插件 | Codex | M06 | 已通过 | a748ba0 / fd08bcc + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | Telnet 查找，停用保留会话与输出，重新挂载。包、权限声明、双语帮助与双端六步核对通过 | [桌面回归](../scripts/session-smoke.cjs) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P35 | 附录 A env-vault | 插件 | Codex | M06 | 已通过 | b045993 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 脱敏、显示、撤权清空、写入故障与版本检查。包、权限声明、双语帮助与双端六步核对通过 | [访客回归](evidence/portal-routes.md) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P36 | 附录 A fleet-radar | 插件 | Codex | M06 | 已通过 | 65d7e13 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 本机采样、离线导入、差异、历史快照和导出。包、权限声明、双语帮助与双端六步核对通过 | [联调](evidence/m05.txt) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| P37 | 附录 A serial-driver | 插件 | Codex | M06 | 已通过 | 7258aff / b3937d4 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b / 813804c | Windows x64 · Node 24.14.1 | Windows 枚举，Linux x64、ARM64 原生 PTY 双向收发与重连，双端六步通过。未接物理串口 | [离线和局域网](evidence/lan-delivery.md) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) · [原生串口](evidence/serial-loopback.md) | 不适用，本项已实测，覆盖范围见证据 |
| P38 | 附录 A ssh-node | 插件 | Codex | M06 | 已通过 | 7258aff / b3937d4 + 017661b / 2e26d8a / 3a7467d + 407df71 / 4be528b / 813804c | Windows x64 · Node 24.14.1 | Windows x64、Linux x64、ARM64 真实 SSH 回环运行包内 Node，停启与双端六步通过。未向外部主机上传 | [离线和局域网](evidence/lan-delivery.md) · [双端冻结](evidence/frozen-d38/README.md) · [逐插件](evidence/business-review.md) · [D42](evidence/frozen-d42/README.md) · [原生执行](evidence/runtime-probe.md) | 不适用，本项已实测，覆盖范围见证据 |
| T01 | 六 极简扁平 | 插件 | Codex | M04 | 已通过 | 5c5cd90 / 69fcecc / 927b5dd + 017661b / 2e26d8a / 016d93b + 407df71 / 4be528b / 2c8d1d7 | Windows x64 · Node 24.14.1 | 桌面试用、取消、应用、三种模式、升级、回滚和卸载，网页与快传重授权、新样式及卸载回退通过。提示、终端和图表实测 | [浅色](evidence/themes/minimal-light.png) [深色](evidence/themes/minimal-dark.png) [冻结及跨端实测](evidence/frozen-d38/README.md) · [组合](evidence/appearance-review.md) · [终端与图表](evidence/appearance-render.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| T02 | 六 自然有机 | 插件 | Codex | M04 | 已通过 | 5c5cd90 / 69fcecc / 927b5dd + 017661b / 2e26d8a / 016d93b + 407df71 / 4be528b / 2c8d1d7 | Windows x64 · Node 24.14.1 | 桌面试用、取消、应用、三种模式、升级、回滚和卸载，网页与快传重授权、新样式及卸载回退通过。提示、终端和图表实测 | [浅色](evidence/themes/organic-light.png) [深色](evidence/themes/organic-dark.png) [冻结及跨端实测](evidence/frozen-d38/README.md) · [组合](evidence/appearance-review.md) · [终端与图表](evidence/appearance-render.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| T03 | 六 编辑杂志 | 插件 | Codex | M04 | 已通过 | 5c5cd90 / 69fcecc / 927b5dd + 017661b / 2e26d8a / 016d93b + 407df71 / 4be528b / 2c8d1d7 | Windows x64 · Node 24.14.1 | 桌面试用、取消、应用、三种模式、升级、回滚和卸载，网页与快传重授权、新样式及卸载回退通过。提示、终端和图表实测 | [浅色](evidence/themes/editorial-light.png) [深色](evidence/themes/editorial-dark.png) [冻结及跨端实测](evidence/frozen-d38/README.md) · [组合](evidence/appearance-review.md) · [终端与图表](evidence/appearance-render.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| T04 | 六 新野兽派 | 插件 | Codex | M04 | 已通过 | 5c5cd90 / 69fcecc / 927b5dd + 017661b / 2e26d8a / 016d93b + 407df71 / 4be528b / 2c8d1d7 | Windows x64 · Node 24.14.1 | 桌面试用、取消、应用、三种模式、升级、回滚和卸载，网页与快传重授权、新样式及卸载回退通过。提示、终端和图表实测 | [浅色](evidence/themes/brutalist-light.png) [深色](evidence/themes/brutalist-dark.png) [冻结及跨端实测](evidence/frozen-d38/README.md) · [组合](evidence/appearance-review.md) · [终端与图表](evidence/appearance-render.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| T05 | 六 柔和界面 | 插件 | Codex | M04 | 已通过 | 5c5cd90 / 69fcecc / 927b5dd + 017661b / 2e26d8a / 016d93b + 407df71 / 4be528b / 2c8d1d7 | Windows x64 · Node 24.14.1 | 桌面试用、取消、应用、三种模式、升级、回滚和卸载，网页与快传重授权、新样式及卸载回退通过。提示、终端和图表实测 | [浅色](evidence/themes/soft-light.png) [深色](evidence/themes/soft-dark.png) [冻结及跨端实测](evidence/frozen-d38/README.md) · [组合](evidence/appearance-review.md) · [终端与图表](evidence/appearance-render.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| T06 | 六 macOS 毛玻璃 | 插件 | Codex | M03 | 已通过 | 5c5cd90 / 69fcecc / 927b5dd + 017661b / 2e26d8a / 016d93b + 407df71 / 4be528b / 2c8d1d7 | Windows x64 · Node 24.14.1 | 桌面试用、取消、应用、三种模式、升级、回滚和卸载，网页与快传重授权、新样式及卸载回退通过。提示、终端和图表实测 | [浅色](evidence/themes/glass-light.png) [深色](evidence/themes/glass-dark.png) [冻结及跨端实测](evidence/frozen-d38/README.md) · [组合](evidence/appearance-review.md) · [终端与图表](evidence/appearance-render.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| T07 | 六 现代渐变 | 插件 | Codex | M04 | 已通过 | 5c5cd90 / 69fcecc / 927b5dd + 017661b / 2e26d8a / 016d93b + 407df71 / 4be528b / 2c8d1d7 | Windows x64 · Node 24.14.1 | 桌面试用、取消、应用、三种模式、升级、回滚和卸载，网页与快传重授权、新样式及卸载回退通过。提示、终端和图表实测 | [浅色](evidence/themes/gradient-light.png) [深色](evidence/themes/gradient-dark.png) [冻结及跨端实测](evidence/frozen-d38/README.md) · [组合](evidence/appearance-review.md) · [终端与图表](evidence/appearance-render.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| T08 | 六 复古怀旧 | 插件 | Codex | M04 | 已通过 | 5c5cd90 / 69fcecc / 927b5dd + 017661b / 2e26d8a / 016d93b + 407df71 / 4be528b / 2c8d1d7 | Windows x64 · Node 24.14.1 | 桌面试用、取消、应用、三种模式、升级、回滚和卸载，网页与快传重授权、新样式及卸载回退通过。提示、终端和图表实测 | [浅色](evidence/themes/retro-light.png) [深色](evidence/themes/retro-dark.png) [冻结及跨端实测](evidence/frozen-d38/README.md) · [组合](evidence/appearance-review.md) · [终端与图表](evidence/appearance-render.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| T09 | 六 北欧极光 | 插件 | Codex | M03 | 已通过 | 5c5cd90 / 69fcecc / 927b5dd + 017661b / 2e26d8a / 016d93b + 407df71 / 4be528b / 2c8d1d7 | Windows x64 · Node 24.14.1 | 桌面试用、取消、应用、三种模式、升级、回滚和卸载，网页与快传重授权、新样式及卸载回退通过。提示、终端和图表实测 | [浅色](evidence/themes/nord-light.png) [深色](evidence/themes/nord-dark.png) [冻结及跨端实测](evidence/frozen-d38/README.md) · [组合](evidence/appearance-review.md) · [终端与图表](evidence/appearance-render.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| T10 | 六 赛博终端 | 插件 | Codex | M04 | 已通过 | 5c5cd90 / 69fcecc / 927b5dd + 017661b / 2e26d8a / 016d93b + 407df71 / 4be528b / 2c8d1d7 | Windows x64 · Node 24.14.1 | 桌面试用、取消、应用、三种模式、升级、回滚和卸载，网页与快传重授权、新样式及卸载回退通过。提示、终端和图表实测 | [浅色](evidence/themes/cyber-light.png) [深色](evidence/themes/cyber-dark.png) [冻结及跨端实测](evidence/frozen-d38/README.md) · [组合](evidence/appearance-review.md) · [终端与图表](evidence/appearance-render.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| T11 | 六 落日余晖 | 插件 | Codex | M04 | 已通过 | 5c5cd90 / 69fcecc / 927b5dd + 017661b / 2e26d8a / 016d93b + 407df71 / 4be528b / 2c8d1d7 | Windows x64 · Node 24.14.1 | 桌面试用、取消、应用、三种模式、升级、回滚和卸载，网页与快传重授权、新样式及卸载回退通过。提示、终端和图表实测 | [浅色](evidence/themes/sunset-light.png) [深色](evidence/themes/sunset-dark.png) [冻结及跨端实测](evidence/frozen-d38/README.md) · [组合](evidence/appearance-review.md) · [终端与图表](evidence/appearance-render.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| V01 | 八 冻结宿主，安装全新插件 | 两仓 | Codex | M01 | 已通过 | 017661b / 2e26d8a + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 新签名探针提供桌面入口、复写、帮助、CLI 与网页授权。双端同包，宿主四个摘要不变 | [冻结记录](evidence/frozen-d38/README.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| V02 | 八 打包插件增加删除成品权限 | 两仓 | Codex | M02 | 已通过 | 017661b / 2e26d8a + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 归档下载 200，未授权或跨账户 403，撤权 401，重新授权后本人删除 200，源文件保留 | [冻结记录](evidence/frozen-d38/README.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| V03 | 八 Mock 修改条数，图片插件增加格式 | 两仓 | Codex | M02/M05 | 已通过 | 017661b / 016d93b + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | Windows 上真实 Mock 默认、边界、提示与生成，WebP、PNG 文件头及后缀，AVIF 不支持提示通过 | [D38](evidence/frozen-d38/README.md) · [帮助与校验](evidence/frozen-d38/business-help/README.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| V04 | 八 搜索和跨插件跳转 | 两仓 | Codex | M05 | 已通过 | 017661b / 3a7467d + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 桌面、窄屏、命令面板、工具库、9020 / 9031 / 9017 端口精确跳转，搜索及目标分别停用，检索边界与授权通过 | [冻结检索](evidence/frozen-d38/search.json) · [入口](evidence/client-registration.txt) · [权限](evidence/frozen-d38/restricted.json) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| V05 | 八 分类与目录 | 两仓 | Codex | M04 | 已通过 | 017661b / 3b99405 / 3a7467d / 016d93b + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | C01 至 C10 全部已有实测。43 包、58 声明、38 组、53 入口。语言切换、收藏、权限和离线导入通过 | [D38](evidence/frozen-d38/README.md) · [对照](evidence/taxonomy-review.md) · [新版拒绝提示](evidence/frozen-d40/README.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| V06 | 八 主题切换 | 两仓 | Codex | M04 | 已通过 | 5c5cd90 / 69fcecc / 927b5dd + 407df71 / 4be528b / 2c8d1d7 | Windows x64 · Node 24.14.1 | 11 主题桌面升级、回滚和卸载，网页与快传升级、重新授权及卸载。33 + 144 组合、37 次提示、72 组图表和终端 | [冻结及跨端实测](evidence/frozen-d26/README.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| V07 | 八 界面扩展组合 | 两仓 | Codex | M03 | 已通过 | 017661b / 3a7467d + 407df71 / 4be528b / 2c8d1d7 | Windows x64 · Node 24.14.1 | 220 行草稿，滚动位置、冲突确认、键盘、30 秒试用回退、组件启停和保存失败保持原组合 | [组合](evidence/appearance-review.md) · [终端与图表](evidence/appearance-render.md) · [D42](evidence/frozen-d42/README.md) · [声明](../plugins/ui-side-navigation/plugin.json) · [组件](../plugins/ui-recent-widget/plugin.json) | 不适用，本项已实测，覆盖范围见证据 |
| V08 | 八 异常与授权 | 两仓 | Codex | M03 | 已通过 | fe7ba1e / 53bda81 / 4258dc7 + 407df71 / 4be528b / 2c8d1d7 | Windows x64 · Node 24.14.1 | 非法样式、布局和越权拒绝，模拟停帧 5081ms 回退，保留草稿和重试，模拟两次异常启动后可永久停用，重载生效 | [桌面](evidence/m04-appearance.txt) [服务](evidence/frozen-m04.json) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| V09 | 八 完整生命周期 | 两仓 | Codex | M06 | 已通过 | 5c5cd90 / 69fcecc / 927b5dd + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 38 个业务插件双端六步。运行中拒绝更改，重复 ID、损坏包、卸载后样式、草稿与失败回滚均实测 | [冻结及跨端实测](evidence/frozen-d26/README.md) · [D42](evidence/frozen-d42/README.md) | 不适用，本项已实测，覆盖范围见证据 |
| V10 | 八 界面和平台 | 两仓 | Codex | M07 | 已通过 | db7eb1d / e669085 + 407df71 / 4be528b | Windows x64 · Node 24.14.1 | 四平台托管 Electron 联调通过。Windows 桌面和窄屏，分栏、多卡片、首末项、1000 条 Git 列表、80 张画板、键盘及读屏分轮验证 | [操作与布局](evidence/desktop-34.md) · [D42](evidence/frozen-d42/README.md) · [四平台](https://github.com/suyh1/DevKit-Plugins/actions/runs/49126134242) | 不适用，本项已实测，覆盖范围见证据 |

## M01 检查点

- 已核对 [宿主 26bbd08](https://github.com/suyh1/DevKit/commit/26bbd08efe79effc6e08e02e2d60304c33cc4b5e) 与 [插件 b6d666c](https://github.com/suyh1/DevKit-Plugins/commit/b6d666c49880e73c90a779a48a58def586c7aa81)。公共声明 SDK 2.0、签名格式 2 与词表 1.0。保留旧目录兼容路径，私有 SDK 仍待替换。
- 宿主 npm run build、npm test 693 通过。node --test server/official-plugins.check.mjs server/offline-plugins.check.mjs server/plugin-contract-v2.check.mjs 通过 28，Windows 跳过 1 次标记提交失败模拟。npm run test:release 16 通过。[输出](evidence/m1-h.txt)。两仓 docs:update、docs:check 已执行。宿主首次 test:docs 因夹具漏带公共契约失败 1，修正后通过 8。DEVKIT_TEST_CROSS_REPO 和 DEVKIT_TEST_CROSS_REPO_UI 均设为 1 后 npm run test:dev-plugins 通过 14，无跳过。[输出](evidence/m1-docs2.txt)
- 插件 npm test 101+103 通过，[posttest](evidence/m1-p-tests.txt) 实际启用 40 包。npm run build、verify -- --development、test:host（DEVKIT_HOST_REPO 指向 toolkit）、test:docs 4 项通过。[四平台契约](evidence/m1-p.txt)。正式校验如期拒绝开发摘要，未写锁。宿主 npm run dev:plugins -- --smoke --changed 启用 40 包，44 个入口通过 390/1360 宽度检查。Linux 两架构和 macOS 仅接口，未作实机结论。
- 回退目录下 freeze-m1/source 与 alone-plugins/source 由 git archive 分别导出后 npm ci --ignore-scripts。独立构建均成功。[插件](evidence/alone-plugins.txt) 105+103 通过。[宿主](evidence/freeze-m1.txt) 仅 299 通过，394 跳过，两边 posttest 无相邻仓库均跳过。不能认定 M07 通过。
- 使用同一份 3.7.0 隔离构建。freeze-m1/source/artifacts 下 windows-x64 安装包、desktop-runtime/DevKit-win32-x64 运行目录及 release-3.7.0 服务 ZIP。ZIP 解压至 freeze-m1/extracted。在插件仓库运行 node scripts/test-frozen.mjs <解压目录> <安装包> <app.asar> <服务ZIP> <DevKit.exe>。首次缺少新 Mock 声明，重建插件后完成。直接使用 ZIP 内的 store 和进程内临时公钥，未运行安装向导或用桌面加载此次升级。两个业务包只改变临时版本、说明和命令，尚不能证明删除操作和 Mock 上限变化。
- M02 首轮出现结果状态初始化顺序错误，宿主构建失败、2 个前端测试失败、Mock Electron 打开失败。修正后复跑。下一步核对两仓 git status，补完动态权限及冻结场景。

首轮云端 [主构建](https://github.com/suyh1/DevKit/actions/runs/49084799083) 与 [四平台](https://github.com/suyh1/DevKit/actions/runs/49084799019) 的 CLI 副本漏带新契约，修正见 DevKit 896aea5efa618e34ff2e9be2ff1b794efa6f183b。node --test server/desktop-plugin-cli.check.mjs 本机复跑 2 项通过。插件[构建](https://github.com/suyh1/DevKit-Plugins/actions/runs/49084818408)成功，发布跳过。M02 修正后主程序 npm run build、npm test 693 和插件 npm test 105+103 通过，双方 posttest 核对 mock-data、project-archive，--smoke --changed 实测 3 个入口通过。

## M02 · 2026-12-13
- 两仓 main 远端已核对。DevKit 262c7370b07fa10e0829f91a2c386bbcfcf4f1f4，DevKit-Plugins ea751dba0da6e86cfe7f01cef20a122ca275cde5，0405eff854cdd5a6d37391e664481350108e5be0。修复结果视图初始化顺序后两仓 npm test 693 与 105 + 103 通过，两插件 dev:plugins -- --smoke --changed 实际运行，三个界面核对两档宽度。
- 使用 M01 同一份解压服务 ZIP 的实际插件存储，进程内临时信任根，运行 scripts/test-frozen.mjs。首次升级样本缺失 excludes，修复样本后通过，5 份文件均未变化。仅临时包增加测试权限。未在打包版 Electron、HTTP 授权设置和访客页面完成全链路。
- [四平台 CI](https://github.com/suyh1/DevKit/actions/runs/49085427581) 成功，[主构建](https://github.com/suyh1/DevKit/actions/runs/49085427550) HTTP 测试失败。DevKit 44efbbc682d6d263796dbd8e0b53be2eaf33e328 修正禁用路由、测试签名与网关夹具。test:http 两仓联调通过 61 跳过 3，隔离通过 24 跳过 39，隔离 test:ops 失败 7，通过 2 跳过 36。迁移全部 11 个持久化断言，补齐 Windows 后台辅助脚本后独立通过 11。网关断言在插件仓库通过 7，Windows 跳过 shell 2。继续按入口补齐缺失授权，复核隔离回归。

## M03 · 2026-12-13

- 已核对 [宿主 1fda5ba](https://github.com/suyh1/DevKit/commit/1fda5ba71d100df994fe4b705dfe7daf78b7daae) 与 [插件 2af9251](https://github.com/suyh1/DevKit-Plugins/commit/2af92516073c5193722ec18711bf8e1dcf3f0f4a)。持久化测试迁移提交为插件 14b54080734a297ecd59a8c70c38db5d052d37b4，宿主 a4fdfe0f56e5c7ec64b9b5ecf4dfce81b7174433。[主构建](https://github.com/suyh1/DevKit/actions/runs/49086569213)、[四平台检查](https://github.com/suyh1/DevKit/actions/runs/49086569188)、[插件 CI](https://github.com/suyh1/DevKit-Plugins/actions/runs/49086567825) 成功。上次 44efbbc 主构建失败，a4fdfe0 自动取消。
- ui-side-navigation@1.0.0 声明 shell.navigation 替换，ui-recent-widget@1.0.0 声明 overview.widgets 追加。两者未发布。临时 Electron 同时安装两个 UI 和 T06/T09，核对四个 SHA。分别拒绝再同意，显示并恢复基础界面。此时旧可选主题样式仍存在，需 M04 移除后复跑。未单独验证升级回滚。
- 宿主初次 npm test 6 项失败，原因是访客会话测试无完整 DOM。修复后 693 项通过。test:ops 33 通过 1 跳过。插件 npm test 123 + 103 通过 2 跳过。test:host 检查 52 声明和 47 包。两仓 build、插件开发验证通过。test:docs 宿主 7 通过，Python 路径缺失跳过 1，插件 4 通过。继续验证 M04 同宿主安装与撤销。

## M04 · 2026-12-13

- 远端核对 DevKit fe7ba1e5d919f4a457833bb9805030819b7e035d，插件 53bda8197b4f8d36857c8d479e23472b9cc53575，冻结用例 4258dc76728a9da86b0e5fb0deef258f5fda46a1。宿主仅保留基础主题与受控参数，材质按类型概括，未做逐像素等效验收。主题安装与授权使用相同窗口，第一轮截图读到旧帧，重新等待合成后记录 22 张截图。[组合联调](evidence/m04-mixed.txt) 包含 Mock 工具与栏目、打包及 UI；三种远程运行时仅实际注册，未建立远程连接。
- 两仓 build、docs:update、docs:check、test:docs 成功 8 / 4。主程序目录筛选曾有 TypeScript 类型错误，修复后 npm test 695，通过 test:dev-plugins 14（联调与 UI 开启），test:ops 33 跳过 1，test:release 16。插件 test:host 核对 52 类型及 56 包，npm test 125+103 跳过 2，追加分类用例后独立 npm test 129+103 跳过 2。分类八个样本组通过，C07、C10 尚缺完整验证。
- D:/myself-project/devkit-v31-backup-20261213 下 freeze-m4/source 和 alone-m4/source 均为 git archive 后 npm ci --ignore-scripts，插件独立 build 和 verify -- --development 成功。宿主独立构建、Windows 安装包与服务 ZIP 成功。无相邻仓库宿主 npm test 301 通过 394 跳过，两个独立 posttest 跳过。冻结命令 node scripts/test-frozen.mjs <解压服务> <安装包> <app.asar> <服务ZIP> <DevKit.exe> --appearance。临时测试信任根仅注入解压服务的插件存储。31 次安装，所有外观包拒绝无效资源，升级、停用、启动、回滚和卸载均通过，五个 SHA 不变。未证明打包版桌面与 HTTP 授权。
- 旧发行包设计回归先漏两个共享栏目，提供旧字段提示后仍因旧版待办入口缺少 bindings 失败。单跑导航通过，粘贴 JSON 的识别断言失败。后续用开发签名夹具复测，不回加专属分支。下一步迁移工作台入口和权限生命周期，继续冻结桌面、访客测试及 C07、C10。

### 冻结 Electron 补验
- 使用 DevKit 6895a8955535ad854331ec9f436852c8319a2e55 导出干净源码。插件 4258dc76728a9da86b0e5fb0deef258f5fda46a1 基础上新增 scripts/desktop-fixtures.mjs 和 scripts/frozen-desktop.cjs。仅在外部隔离源码副本的构建前替换测试公钥并重新签名相同基线目录。构建后不改宿主。路径为备份目录下 freeze-ui/source/artifacts，临时签名包位于 freeze-ui/packages，实测输出 freeze-ui/out2。没有写入用户配置，没有安装系统级程序。
- 使用仓库固定 Electron 执行冻结的 app.asar 主入口，在独立配置下从空安装记录开始，通过实际导入 IPC 和工具界面执行。不是直接启动 NSIS 安装后的 DevKit.exe。首次隐藏窗口截图滞后，等待绘制并增加输出断言后重跑。[旧版 10 条](evidence/frozen-desktop/mock-10.png)、[新版 7 条](evidence/frozen-desktop/mock-7.png)、[未预置工具](evidence/frozen-desktop/new-tool.png)。新工具启停卸载，Mock 与代码项目打包停用、启用、回退 1.2.0、卸载，最后无活动包。安装包、程序、应用归档及服务 ZIP 四份[哈希](evidence/frozen-desktop/desktop.json)全部一致。此轮未操作访客端。M04 主构建 49087526099 与四平台 49087526150 成功。
- 通用回退增加版本和身份校验，原子提交后清理不再保留的版本。主程序 695 通过、安装与离线契约 28 通过 1 跳过。开发包回归已验证共享设置、待办清单、文件共享，白板退出对照时像素比较失败，设计回归缺智能搜索。保留原断言并复跑。

## M05 · 首批声明与帮助

插件 65d7e13，主程序 a5b5011 已核对远端。插件 56 包开发构建、校验及跨仓检查通过。白板截图一致性首轮失败，调整画布读取后，独立运行的设计及共享设置回归均通过。主程序首次构建因帮助 ID 类型失败，收窄类型后通过。后台 33 通过 1 跳过，发行检查 16 通过，开发联调单测 13 通过 1 跳过，文档 7 通过 1 跳过。插件 28 包联调只对日志列出的入口完成渲染或示例，其他入口未逐一确认。冻结桌面证据由 df3baf8 归档。下一步按 M06 动态权限接口补齐 M02 访客端验证。

## M06 · 访客与独立服务

主程序 84c88f288c2a9b8ed5b16fbb2c560d2a76d788f2，插件 e01865cda67983deaec3cad11f9847ad481ca449。已核对远端。用 git archive 隔离宿主，npm ci、build、Windows x64 NSIS、独立服务 ZIP 通过，独立 npm test 301 通过 394 跳过，posttest 无邻仓。插件在解压服务中执行 test-frozen.mjs --appearance --portal，31 次安装，五个 SHA-256 前后一致。流程验证接口及真实 HTTP，未运行安装器。一次 Node 文件句柄回收警告待定位。

跨仓宿主 695 通过，HTTP 61 通过 3 跳过（Linux 两项、TLS），项目 39 通过 1 跳过，后台 33 通过 1 跳过，文档 8、发行 16、开发联调 14 通过，新增权限契约单测单跑通过。插件 131 通过 2 跳过，文档 4 通过，SDK 重建后 56 包四平台接口通过。Mock、文档和打包 Electron 宽窄屏通过。首次共享回归停用后丢失草稿提示，修复会话范围后完整重跑通过。仍需移除宿主静态业务引用、单独验证权限 UI 和平台，不作为 M07 最终证据。

## M07 · 首轮独立构建

主程序 0748c51e276fdc37dcc37a1d7f126058ff07fefe，插件 805560c1fc955205e1830dda9fe64b9b1b265e09 及 9322453 已核对。测试用旧签名清单移至 test/fixtures，未进入 ASAR 和 ZIP，测试用例仍需继续迁移。两仓分别 git archive、npm ci、build。主程序 301 通过 394 跳过，插件 131 通过 2 跳过及 103 通过，两个 posttest 缺少邻仓。新 ZIP 的 check-project-server、31 次安装与 5 个文件哈希对比通过，另有 FileHandle 警告。主程序远端 [构建](https://github.com/suyh1/DevKit/actions/runs/49091488437) 和 [四平台接口](https://github.com/suyh1/DevKit/actions/runs/49091488498) 成功，不代表四平台桌面实测。

跨仓 695 单测、8 文档、16 发行检查通过。首轮协议依赖旧目录，改用显式签名样本复测。全量协议测试发现 Java 进程身份核验失败，单跑 SSH 与 JAR 断连两项通过。访客未启用栏目返回 200 而非 404，后续修订守卫后 8 项通过。待办跳转时序修订后通过，随后协作回归在 Mock 从 HTTP 导入超时，正在复测。以上仅按各轮所用代码记录，不构成最终交付。

### M07 · 冻结复验 9aec005 / 897d9f6

隔离构建 freeze-7ui，测试密钥仅在隔离副本。scripts/desktop-fixtures.mjs、frozen-desktop.cjs 通过 Electron 直接运行固定 app.asar，未执行系统安装程序。scripts/test-frozen.mjs --appearance --portal 使用同套 ZIP 解压后的服务。桌面与服务分别比对安装器、DevKit.exe、ASAR 和 ZIP，四个摘要两侧逐项相同，服务端另核对加载器。桌面包生成自 805560c，897d9f6 补充分组与授权测试。Node 报文件句柄回收 DEP0137，待查。

源码回归主程序 696 通过，插件 132+103 通过、2 跳过，开发联调 15 通过，跨仓专项 50 通过、2 跳过。首次 SSH 断连 Java 身份校验失败后单测重跑通过，访客停用访问修复后通过。sharing-settings 的原图对照仍有间歇 PNG 不一致。后续工作区正在迁出共享说明并修正预览重绘，先重建 dist 再执行 npm run test:host 和 Electron 回归。CI 49092041288、49092041222 成功，非四平台桌面实机证据。

### M05、M06 · 文件输出与共享声明复验

分别推送 ad7929e、e8edd6f、4cc6ab9、887d507。宿主 696 通过，新增动态文件入口单测所在文件独立重跑 4 通过。插件 132+103 通过、2 跳过。首次 test:host 先于构建读到旧目录而失败，重建后 56 包 × 4 平台通过。sharing-settings 通过。冻结 freeze-7img 使用与前轮相同隔离流程，SHA-256 详见[桌面](evidence/frozen-image/desktop.json)及[服务](evidence/frozen-image/service.json)，安装器、运行程序、ASAR、ZIP 前后不变。服务仍有 DEP0137 警告。

宿主跨仓检查以 887d507 为迁移起点。动态扫描列出 174 个文件的 1526 行候选引用，包含测试与普通词误报，不能据此认定清零。新增指纹阻断，npm run audit:host 严格模式要求无命中。下一步移出静态共享字段并复跑权限与共享测试。

### M06 / M07 · bce3b9d / ea25e26

新增跨仓检查 58f32b0、83df5c2，Actions 49093296522 通过。旧权限断言迁至插件 scripts/test-host-catalog.mjs。初次共享测试出现未知接口 403、未安装的签名包授权被忽略和桌面夹具空字段，均已修复。TLS 首次环境变量误填 1 报 ENOENT，指定 Git 自带 OpenSSL 复测。node --test 共享、协议、TLS 等 9 个文件共 58 项全部通过；主程序构建成功，697 测试通过，启用 DEVKIT_TEST_CROSS_REPO 和 DEVKIT_TEST_CROSS_REPO_UI 后 15 项开发联调通过，test:release 16 和 test:docs 8 通过。插件 134+103 通过、2 个仅 Linux 用例跳过，文档 4 通过。Electron 的 sharing-settings 与 design 均通过。首次修复后的跨仓扫描 1453 行候选、0 新增。冻结夹具释放项目存储后 DEP0137 消失，隔离每个导入尝试后 Windows 临时包 rename EPERM 不再复现。

后续改动为 scripts/dev-regression.mjs 与 electron/search-smoke.cjs，按逻辑插件计数并验证目录与搜索。下一条命令 node scripts/dev-regression.mjs search，并检查共享网页是否按实时声明增加新栏目。

### M05–M07 · 访客界面、搜索、包资源

005ac87 / c022faa 已按访问者投影注册动态页面并验证深链接撤销，698 测试、文档 8 通过，首次漏设 Python 导致跳过 1 项，已补跑。f1d4cfc / a067ec5 将业务搜索测试迁至插件，首次因未安装时的提示和空在线缓存失败。已测试签名临时目录、关闭后的文字命令和重新启用后的语义输入。临时目录外安装被拒后改用系统临时会话。复跑命令 node scripts/dev-regression.mjs search。53fb410 / 06fb6e8 移出固定模型、脚本、手册、驱动文件清单。曾有 2 个旧版资源包用例失败，现按已校验的归档文件表识别只读数据，恢复后 58 通过、2 跳过（实时官方库、系统特定标记失败）。插件 134+103 通过、2 个 Linux 用例跳过。下一步补齐依赖图和可选入口校验，执行两仓独立构建及新一轮冻结验证。

2026-12-13 18:04 · M01/M04/M07 复核。01ffb79 / d0fe4b8 / c0d0112 均已推送并核对。[记录](evidence/frozen-d8/README.md)。阶段工作区干净，未改发布锁。继续删除宿主目录中的业务定义，补停用后草稿恢复和 PNG 控件验证。

2026-12-13 18:22 · M05 与 M07。911765b / 43c78e6 已推送核对，[测试及限制](evidence/frozen-d9/README.md)。台账以当前追加记录为准。正在迁移协作样式和检查授权后的窄屏布局。

2026-12-13 18:24 · f8f0308 / e466682 已推送核对。[冻结与布局](evidence/frozen-d9/README.md)。已提交的样式变更后继续清理分析工具固定定义。

2026-12-13 18:30 · M05 0992597 / beb9bdd 已推送核对。23 份分析定义及样例移交 12 包，联调实际运行 24 入口。原 3 项分析用例与 1 项文件任务恢复用例保留全部断言并迁入插件 tests/analysis-host.test.tsx，npm run test:host 运行 4 项。初次跨仓 React 重复加载及停用后文件任务被保存为空文本已修复。主程序补充 3 项通用生命周期回归和文件任务保护，699 通过、文档 8 和协议 6 通过。插件 135+103 通过 2 跳过、文档 4。[实测](evidence/analysis-entries.txt)。宿主后续变更未在 911765b 冻结范围，下一步移交双栏模式和结果布局。

2026-12-13 · ba7babb / 0a0cd46 已推送并核对。主程序首轮 697 通过 2 失败，恢复动态注册用例并迁移拼写断言后 699 通过。文档 8，契约 6，搜索 62 题答对 50、弃答 12、错答 0，桌面 search 两档通过。插件构建及开发校验、文档 4、135 + 103 通过、2 跳过，test:host 11 通过。严格扫描尚有 155 文件 1146 候选行。下一步迁出文件专属业务，复跑 dev:plugins -- --smoke --changed，再重建冻结宿主。

2026-12-13 · d5aa7a7 / d025194 均已核实 origin/main。主程序测试 297 通过，测试迁移至插件 test:host 441 通过，无测试条件跳过。开发联调 18、发行检查 16、文档 8、契约 6、专项 54 通过 2 跳过（Windows 权限、未发布实时目录）。插件构建及开发校验 56 包，文档 4，135 + 103 通过、Linux 路由 2 跳过，SDK 53。严格扫描 139 文件 840 候选行，无新增。见[原始摘要](evidence/client-registration.txt)。保留上轮冻结证据，新一轮 freeze-d17 与 solo17p 已开始。后续先复核两份独立构建、真实访客和五项哈希，再处理共享操作与协议。

2026-12-13 · 本轮冻结通过的范围及限制见[冻结复验](evidence/frozen-d17/README.md)。819e889 扩展非发布工作流，已按 d5aa7a7 启动[四平台桌面检查](https://github.com/suyh1/DevKit-Plugins/actions/runs/49100953529)，结果待核实。下一步继续 M06 协议与访客资源投影。

V10 首轮 Linux 的 Electron 启动因沙箱辅助程序权限失败。5043233 在临时 runner 设置 root:root 和 4755，未禁用沙箱。[第二轮](https://github.com/suyh1/DevKit-Plugins/actions/runs/49101233063)仍使用 d5aa7a7，结果待核查。

四平台首轮 49100953529 的 Windows x64 完成桌面检查，macOS ARM64 在图片压缩对照 390 像素下测得面板横向溢出 54 像素。Linux 两种架构受 Electron 沙箱启动失败影响。已在图片包收紧网格、文件名和系统控件宽度，待复验，不能用 Windows 截图代替。

M06 / V10 复核见 [访客回归](evidence/portal-routes.md)。两仓 main 已核对远端，另有会话驱动和测试迁移尚未提交。下一步验证协议驱动、复跑四平台及冻结验收。

M06 驱动调度、V10 长路径修正已推送，见 [驱动和矩阵](evidence/driver-verification.md)。在途改动含连接参数声明、CSV 表头和显示协议，待规则校验和联调。下一步复验签名声明、撤权和跨仓验证后再冻结。

2026-12-13 · 1018dde / 4801f02 / e2ccf36 已核对远端。[新包与原插件复验](evidence/frozen-d21/README.md)。严格扫描未通过，下一步清理宿主对旧签名目录的测试依赖，保留原回归。

2026-12-13 · 972a8b3 / f272ccf 已核对远端。[显示和权限](evidence/display-grants.md)。下一步把旧签名目录和原交付断言迁到插件仓库。

2026-12-13 · 7258aff / b3937d4 已核对远端。[离线和局域网](evidence/lan-delivery.md)。当前无未提交源码。下一步扩展布局插槽、组合授权和撤销，再复测冻结宿主。

2026-12-13 · 20a2f6a、9d2f242 / 17955d6 已核对远端。[六区域验证](evidence/layout-slots.md)。无未提交源码。下一步为独立快传及提示窗口接入经过筛选的主题，随后重做冻结验收。

2026-12-13 · 5c5cd90 / 69fcecc / 927b5dd 已核对远端。[冻结及跨端实测](evidence/frozen-d26/README.md)。保留 DEP0137 警告。下一步清理终端固定入口及宿主业务测试。

M06 · a748ba0 / fd08bcc 已推送并核对。Windows 运行 node scripts/dev-regression.mjs sessions 通过，覆盖并行会话、保存、VNC 密码错误和恢复、只读切换及终端查找。改动包 47713c41b5575f018d1fdb202e47f42680a2fc18eb271d65e19ae3c54995b5bb。宿主 298、契约 12，插件 138 + 103（2 项仅 Linux）、跨仓 445 + 15。严格扫描仍有 460 行候选，不能据增量检查判定完成。D26 早于终端改动。

M07 · 82b3b49 / 294131f、11e0a5d / 26a628f 两批推送与远端哈希均已核对。[证据及失败重试](evidence/service-tests.md)。下一步核对 49113078571，迁移桌面回归及残留分支。

M06/M07 · 已记录 c3aef0b、bccbd16、182b87c、41571f8。接续核对 49114080756 重试、配置说明及历史文件归属。

M06 · ecb566f / ea4b9c7 已核对远端。[配置与协作](evidence/config-guides/README.md)。接续核对 49115776454，随后清理文档、构建边界，并重新冻结验证。

M07 · DevKit 4f8b22f / DevKit-Plugins 70e366e 两远端 main 已核实。主程序 ecb566f 的构建、边界和跨仓回归通过，插件 [49115776454](https://github.com/suyh1/DevKit-Plugins/actions/runs/49115776454) 四平台通过。文档迁移后原始扫描剩 211 个候选行，仍需逐处确认。

M07 · 主程序 69b0218b3c807fbc48d52f98350fb49fa1441691 已推送并核实。独立构建、检查结果和失败重试见 [构建记录](evidence/core-build.md)。接续迁移集成场景。

M07 · 读屏、工具和布局分批关联提交 fccd37e / 797739c、db7eb1d / e669085、2fbf584 / 2c4f714、ab28a03 / 842a56f + a58e136 均已推送核实。c6cfb01 增加 38 项矩阵，预检首次直接调用冻结入口因缺少构建文件参数被拒绝，单独调用矩阵脚本在源码环境 38/38 通过。接续在 ab28a03 的隔离冻结构建使用 --matrix。不得以预检替代冻结实测。

M07 · ab28a03 / 1a409d8 两仓无变更窗口内，38 个逻辑包均完成双端六步和摘要比较。[实测记录](evidence/frozen-d36/README.md)。快速切换触发四次后台启动错误；主程序正在修改 server/official-plugins.mjs、server/plugin-services.mjs 和相应回归。需重新冻结复验。

M06 · 93b41b8 在激活锁内核对后台任务原定的摘要并取消过期启动，额外覆盖锁等待中卸载、真实启动错误仍传播及普通未授权调用。Windows 26 通过、1 个非 Windows 文件权限用例跳过。开发检查 25、打包 16、文档 8、跨仓服务 74 通过，Linux 两项跳过。跟踪 DEP0137 已定位到网页主题测试未关闭临时项目存储。接续在同一新版冻结环境复核。

M06/M07 · 93b41b8 / 8d57b10、b4657b1 已推送核实。重新打包后 38 个业务包、19 个外观包、144 组网页、分类和权限复验通过，双端 stderr 为空，四文件前后哈希一致。见 [冻结复测](evidence/frozen-d37/README.md)。下一步核对目录语言和拆分条件。

2026-12-13 D38 · 主程序 017661b，插件 2e26d8a。见[冻结记录](evidence/frozen-d38/README.md)。单独导出主程序构建、299 项测试、25 项开发、16 项发行、8 项文档和 25 包联调通过。无相邻仓库时 posttest 未联调，分别计数。插件与宿主工作区原始快照在运行前后相同。[首次四平台联调](https://github.com/suyh1/DevKit-Plugins/actions/runs/49121281166) 三个平台通过，macOS 毛玻璃读到 none。5f7aee7 添加实际系统偏好及两种模拟偏好断言，Windows 三种明暗复验通过，[四平台复跑](https://github.com/suyh1/DevKit-Plugins/actions/runs/49121993137)。未提交的门户、日志、恢复和搜索样例迁移继续用 node scripts/dev-regression.mjs 对应模式验证。

2026-12-13 D38 至 D40 · 1e84718 测试中出现三处专属套件引用，febb8e2 / ea274d9 改为插件仓库注册。严格扫描 183 行仍非零，新增 0，未调整基线。D38 提示、组合、检索、AVIF 与终端图表证据见各行。D40 主程序 3b99405、插件 ea274d9 双端 38 项通过。限制见 D40 说明。首次门户旧文案、缺少协议绑定和 Windows 剪贴板失败，复跑 portal39d 通过。最初配置测试预装了插件且缺模拟目录，修正后自动重启保留备份。知识库网页缺测试主题授权，补授权后 24 组通过。Git 合成配色缺少 tint、目录切换焦点尚未稳定，修正后 git40c、manual40b 通过。[四平台重试](https://github.com/suyh1/DevKit-Plugins/actions/runs/49121993137) 全部通过。Windows 139 + 103，跳过两项 Linux；483 + 15 联调通过。主程序 407df71 已推送，301 + 25 + 16 + 8 通过。测试环境未启用的跨仓用例首次跳过后已启用重测。D41 继续同一冻结验证。

## D42 恢复点 · 2026-12-13

主程序 [407df71](https://github.com/suyh1/DevKit/commit/407df71a154557d26d0c92aaa6338604a9d09f99)，插件业务构建输入 [1bb74fc](https://github.com/suyh1/DevKit-Plugins/commit/1bb74fc5e5684b7a962fd87d0f8130766305a876)，D41 证据 8868ae3，原生探针 813804c，三端主题测试 2c8d1d7，[D42 证据 4be528b](https://github.com/suyh1/DevKit-Plugins/commit/4be528b1638dbc49331fabe04c9ca6640b765585)。已推送 main 并逐次对照远端，此次记录前两仓干净。剩余变更仅此台账。未升版、写入正式锁、打标签或发布。两轮测试公钥不同，分别比较同轮产物，严禁跨轮混用。

- M00～M06、P01～P38、T01～T11、C01～C10、V01～V10 均有实测。共 77 行，76 项已通过，M07 待验收。P37 以 Linux 双架构原生伪终端收发加 Windows 枚举为依据，P38 以三目标原生运行和真实 SSH 回环为依据。物理串口、外部 SSH 上传和系统 RDP 客户端未测。V08 使用模拟中断记录，未使真实用户进程崩溃。
- [D42](evidence/frozen-d42/README.md) 同一组 3.7.0 四个文件前后 SHA-256 相同。十组 10 通过、0 失败、0 跳过。图表终端组退出时另有一次未知页面 IPC 拒绝。两端 38 个业务包及各自临时更新摘要逐个相同。11 主题与 8 UI、分类 10/10、工作区和搜索、权限与草稿见各项。Windows 仅加载打包后 ASAR，未实际运行安装器。[四平台 CI](https://github.com/suyh1/DevKit-Plugins/actions/runs/49126134242) 4/4，Electron 联调逐平台 25 包，未将其扩大为全量业务实机结果。
- npm run build、npm test、npm run test:dev-plugins、npm run test:release、npm run test:host、npm run verify -- --development、两仓文档检查及隔离联调分轮统计。主程序 301 + 25 + 16，插件 139 + 103，Windows 跳过两项 Linux 专用用例，联调 483 + 15，两仓文档 8 + 4。独立构建 posttest 因没有相邻仓库跳过，显式跨仓命令及 CI 单独执行。早期失败和复跑详见 [D41](evidence/frozen-d41/README.md)、[服务](evidence/service-tests.md)、[布局](evidence/desktop-34.md)。
- 两项命令仍失败。npm run audit:host -- --strict 报 45 文件 183 处原始命中，逐文件复核后常规门禁新增 0，未修改基线。npm run verify 在 Excel 1.2.0 与正式锁核对时拒绝，未将开发校验当作正式通过。另有线上 V2 目录查询 HTTP 404。未以发布方式补验。构建及备份根目录 D:/myself-project/devkit-v31-backup-20261213。
- 恢复时先比较两仓 HEAD、远端与工作区，再核对正式锁 SHA-256 d78f3e4b5e5e2c80f138b49523896cd3a453282fed6ca8b62decc7f3a2c57e35。下一步在插件仓设置 DEVKIT_HOST_REPO 后，按[逐文件清单](evidence/boundary-review.md)复核严格报告，任何真实专属绑定必须迁出。已发布 V2 测试源可用后再复测在线安装与升级。未经新的发布授权不更改正式锁或运行发布流程。当前不宣告第九章完全交付。

## D42 后复核 · 2026-12-13

复核宿主 407df71、插件 a236b93，接续方案见 [V3.1 附录 D](architecture-v3.1.md)。本次只改文档，原试验和 SHA 保留。旧版统计 76 项通过，专项检查后将 M01～M06 重开为待验收，M07 进行中。M00、38 个业务插件、11 个主题、10 项分类、10 项功能测试共 70 项保留已有范围内的通过记录。M02、M05、M06 因前置项需复验，不记为业务回归失败。

Windows x64、Node 24。最小注册探针使用相同局部名，调换顺序后短键归属改变。旧签名清单 43 条，四个平台参数均有 40 条被判支持。Windows 隔离存储使用旧目录和旁置目录分别导入真实 code-format 1.2.0，均成功注册并已卸载。未执行业务。该结果与第四章 M07 退出要求冲突。SDK 类型、明暗分别选主题、多区域组合、局部恢复见 D.2～D.4。62 个开发包对照正式锁为 43 个原版本摘要不同、19 个未登记。未重新执行全量构建、线上查询或发布。

下一步先按 D.1 核对两个 main，从 D.2 写同名入口失败回归，同时为 D.3 添加旧包拒绝回归，按七章顺序执行到 M07。正式锁、备份和发布禁令不变。宿主如有修改，不能继承 D42 冻结结论。

### D43 · D42 后实施中，2026-12-13

两仓 main 起点与远端核对一致，宿主 407df71a154557d26d0c92aaa6338604a9d09f99，插件 76d2b9bc4f4b87a03ec8c7d7151ccf421e8cd583。起点工作区干净，已核对两份 bundle、D42 的四个摘要与原正式锁。隔离记录保存在 D:/myself-project/devkit-v31-post42。以下是过程记录，不能据此继承 D42 结论。

- M01 同名签名包用例先在 tools.show-sample 重复时失败，再改为完整入口键与短名持有者约束。route-c4 的桌面路由 10 项通过。SDK、平台服务与权限按新边界复测中。
- M07 旧包回归先失败 3 项。legacy/original-v1.log 记录原签名 43 条零可执行，原件 code-format 在两种导入方式均被拒绝。legacy/host-v2b.log 共 93 项，91 通过，Windows chmod、真实在线库 2 跳过。旧版正向用例已迁至 V2。首轮插件服务归档出现 500，跟踪到 Windows 锁竞争，待复测。
- M07 矩阵诊断前两次测试控制台中断，产生 EPIPE 弹窗，已停止相关诊断进程。改用文件直写及异常退出。d42-trace3 复现退出后 terminal-read 被来源校验拒绝。修正矩阵先断开并等待请求及会话结束后，trace4 在原 D42 上通过 72 组，读取 152 次、关闭 1 次、在途 0、存活 0、拒绝 0，stderr 为空。新构建须重跑。
- M03/M04 多区域、明暗主题与预览并行实施。首轮扫描 184 处，新增为旧包测试的适配器标识，已改用公共常量。模拟交付已初测，需在最终隔离副本重跑。尚未提交、冻结或重新验收全部 C/V。下一步完成同名桌面及模拟下载、全量复测、分阶段提交和新构建，逐项补证。

### D43 · 第一阶段代码，2026-12-14

已由 main 推送并用 git ls-remote 核对[宿主 6936363](https://github.com/suyh1/DevKit/commit/6936363bbe0378d97f56038069fb8f821e56e23a) 与[插件 c32ea82](https://github.com/suyh1/DevKit-Plugins/commit/c32ea82feac35bbedead8b28c162ba7126a1d1a7)。两仓没有更改版本、标签或正式锁。实际运行目录沿用 D:/myself-project/devkit-v31-post42，stage-a/h 和 stage-a/p 是分别解出的两棵源码树，未相互引用。

- M01 至 M06 的入口、SDK、双配色、布局、服务和旧包限制已进入两仓。两边分别 npm ci --ignore-scripts、build 和 npm test。宿主 ah-test2 为 313 通过，ah-docs 8、ah-release 16 通过，单独的 ah-dev 有 30 通过、缺少另一仓库时跳过 1。插件 ap-test2 为 144 + 103 通过、2 个 Linux 组网用例跳过，ap-docs 4 通过，ap-verify2 开发校验 62 包通过。隔离副本的两个 posttest 如实跳过。显式跨仓与 UI 开关全部开启后 a-joint 31/31。主仓类型检查命令为 npx tsc --noEmit，曾误用不存在的 typecheck，已修正。
- 两仓实际 npm test 的 posttest 选取了 24 个有源码变更的目录，安装联调通过。插件 test:host 为 483 + 17 通过，test:services 74 通过、2 Linux 跳过，test:integration 12 通过。首轮服务归档异常已修复 Windows 锁竞争。构建中摘要切换和一次定时任务超时在稳定目录重跑通过。test:live 本机无隔离数据库，2 跳过。首次全量 Electron 在布局撤销选择器失败，修正后 19 个外观包通过。第二次发现 SDK 缺 React.lazy/Suspense，已补接口与测试，a-todo-smoke 390/1360 均通过。全量复跑 a-smoke-full 进行中。
- M03/M04 预检覆盖局部恢复和多槽布局、独立主题与二次启动、商店、访客授权、同名风格和 41 个独立提示。M01 双包 pre-names4 通过，开发探针曾因旧 SDK 名、重签材料未同步失败。third-online 通过，third-portal 使用预检服务副本通过 38 个业务与 19 个外观生命周期、22 个访客步骤和 144 个配色场景。演进测试迁到预签名材料后首次因旧变量失败，fourth-evo 通过。均不是本次交付冻结证据。
- M07 [首轮边界门禁](https://github.com/suyh1/DevKit/actions/runs/49132626106) 报 4 处固定权限。四平台[联调](https://github.com/suyh1/DevKit-Plugins/actions/runs/49132671088)与[共享实测](https://github.com/suyh1/DevKit-Plugins/actions/runs/49132667255)已启动。正式目录只读 GET 于 00:00:32 +08 返回 HTTP 404，正式锁校验在 Excel 1.2.0 首个摘要失败。发布模拟 plugins-sim-3 7/7，仍须最终隔离复验。
- 后续代码仍在工作区。正文复查发现部分业务操作只在包内鉴权，18 个服务包须逐项声明签名策略。下一步完成宿主统一拦截、动作与权限边界、业务专属测试及许可证迁移，复跑并提交，最终冻结后重验 77 项及六条判据。

### D43 · M07 代码预检，2026-12-14

在上节两个 SHA 上继续，未进入交付冻结。原 77 行按最后复核保留，表内结论将按新冻结核对。

- a-smoke-full 已通过，显式指定全部 57 个目录，临时宿主登记 62 包，Windows 实际导入 59，另 3 个驱动属于其他平台。26 个工具示例、18 个工作区及 47 组双宽度检查。之后 b-changed-smoke 又对涉及的 19 个目录、24 个平台包通过。第一阶段[工作区与隔离服务](https://github.com/suyh1/DevKit-Plugins/actions/runs/49132667255)四系统及连接作业全部通过。[主构建](https://github.com/suyh1/DevKit/actions/runs/49132626136)与[插件开发构建](https://github.com/suyh1/DevKit-Plugins/actions/runs/49132633980)通过。[四平台宿主集成](https://github.com/suyh1/DevKit/actions/runs/49132626112)的 Windows 运行时解包遇到 Git Bash tar 将盘符识别为远端，改用系统 tar.exe。[四平台兼容](https://github.com/suyh1/DevKit-Plugins/actions/runs/49132671088)受首轮边界错误阻断，须重跑。
- 宿主已从签名后的 18 个包读取 211 个服务动作，在调用前后检查来源、方法、限额、会话、完整入口、资源归属和撤权，审计不记录请求正文。修复了未声明操作审计名称遮蔽。sdk/dispatch-4 为 54/54，policy-tests-2 为 26/26，sdk/portal-v02 归档增加第 212 项后真实回环 HTTP 验证本人、跨账户、撤权与回退。缺少新增权限字段和显式 false 都要拒绝。移交私有远程采集模块、业务测试、文档及授权文件。保留原有扫描规则和基线。
- b-joint 和 h-joint5 各 35/35，b-desktop 23/23，projects2 38/38。旧版主题授权断言首轮失败，修正后 broad2 71 通过、2 跳过（Windows 无 chmod 语义，未启用真实线上包）。两仓生成与文档检测通过，宿主 8、插件 4、宿主发行检查 16。h-all5 为 314 通过。preF-inventory 预检核对签名候选及分类映射，独立目录比对仍待最终冻结。C10 测试已实际修改标签、分类和展示名，同时断言权限及操作不变。
- 窄屏撤销栏遮挡已修复，preD-theme1 通过。同 ID 同明暗主题热更新时已打开终端可能沿用旧色，已监听样式表替换。preE-matrix1 72 组及 8 组变色、切回和回滚通过，268 次读取、1 次关闭、零在途、拒绝及残留。four-srv 首次归档写入参数错误，改用实际服务的 atomicFile 后 four-srv2 及 preE-srv 通过。
- 下一步为批量授权风险分级与真重启预检，核对工作区后双仓提交，重跑边界、四平台及无相邻源码构建。只有新冻结前后逐文件一致且全部所需验收有据才更新最终状态。

### D43 · M07 提交前补充

- preE-layout1-0 与 preE-layout1-1 实际两个进程先后启动，局部停用、其余区域和主题均保留，快捷恢复及重新安装授权通过。P06 的旧访客现在省略新增权限字段，登录默认拒绝已预检。授权预设改为读取签名字段，拒绝未指定、重复、未知及破坏性操作。p-grant6 7/7，sharing6 4/4。虚构用例中预设字符串与权限名同一行曾导致增量失败，改为用同一组模式构造、执行和断言，保留高风险重名与缺省权限测试。
- h-bld6、ts6、p-bld6 与 p-verify6 均通过。h-all6 316 通过，h-broad5 91 通过、2 跳过。p-all5 为 158 + 104 通过、2 跳过，p-host5 为 483 + 17 通过，p-it5 为 12 通过，p-services5 为 77 通过、2 跳过。两项 Linux 专用用例交托管运行器执行。重跑中含更改后的 19 目录 Electron 检查及跨仓套件。
- [边界报告](evidence/boundary-d43.md)保留原基线和每条判断，两条严格命令均退出 1，42 文件 180 条。补查 757 个文本文件。增量新增 0，退出 0。两仓只有本阶段 M07 相关变更，没有改正式版本和锁。下一步按下节记录的最终代码 SHA 运行干净构建与全部联调。

### D43 · M07 主程序冻结，2026-12-14

两仓 main 已推送并以 git ls-remote 核对[宿主 e676e57](https://github.com/suyh1/DevKit/commit/e676e578b8a65b25419e8f7a24c1a8d5684f7d56)与[插件 0fd8039](https://github.com/suyh1/DevKit-Plugins/commit/0fd8039344fc8781b4067265c34f3b0ed80e1889)。两边工作区均干净。D:/myself-project/devkit-v31-post42/freeze-d43 与 standalone-d43 由上述两个提交分别 git archive 解出，无相邻仓库。构建和签名材料仅供隔离验收。

- 新版 smoke6 中 19 个目录登记 24 个平台包，在 Windows 导入 21 个，另 3 个驱动由各自平台测试。实测 18 个工作区、1 个工具及 19 组双宽度验证。p-host6 为 483 + 17，p-it6 为 12，p-services6 为 77 通过、2 项 Linux 专用跳过。提交后再次扫描，757 份文本与边界报告逐文件摘要相同。两条严格命令退出 1，增量 0。
- 两仓分别 npm ci --ignore-scripts。宿主 ind-h-tests 316 通过，文档 8、发行检查 16、插件平台 34 通过，缺另一仓时跳过 1。插件 ind-p-tests 159 + 104 通过、2 项 Linux 路由和转发跳过，文档 4 通过。双方 posttest 因隔离跳过，与显式联调分列。无相邻宿主时插件独立构建和开发校验通过 62 包，ind-p-sim 模拟签名与发布 7/7。正式锁未改，正式校验因 Excel 1.2.0 摘要拒绝。live-catalog1 读到 404 后抛错并触发 Windows 进程退出异常，改为捕获并保留失败码。00:31:01 +08 使用生产地址及生产校验路径再次只读 GET 返回 HTTP 404。
- 隔离副本生成测试材料与临时公钥，在宿主隔离源码仅替换目录信任根。npm run build、独立服务 ZIP、Windows NSIS、独立服务自检及解包通过。运行程序使用固定 Electron 加载此 ASAR，另对 DevKit.exe 和安装包计算摘要，未执行安装。
- 首次 freeze-start 在首份清单写入前发现打包器实际生成小写 devkit.exe，与脚本字面大小写不符。四组验证均由前置检查拦停，未开始任何用例。插件侧核对程序改为按实际目录验证唯一运行文件并保留原始文件名，ASAR 也按精确路径核对。不重建、不修改宿主，保留首次失败记录。后续以首次成功写入的 before.json 为本轮唯一初始清单。

### D43 · 同轮实测与回读，2026-12-14

[插件侧清单核对 4b6caff](https://github.com/suyh1/DevKit-Plugins/commit/4b6caffbf3ed98c5d017431699ea41d4e7ee7fc6) 已推送并以 ls-remote 核实，较 0fd8039 仅检查器及台账不同。冻结前后宿主 e676e57、插件 4b6caff，两个工作树均干净。冻结期间测试文件的改动在外部目录完成，哈希复查后才写回插件仓库。

- 00:34 至 00:39 同份隔离构建共 1151 个文件前后无增删改，两份清单 SHA-256 均为 14ded37212052a1f1f2a47b9c7f79e53d5cccdb1687e2d028fd9ef737a9f410b。38 个业务双端生命周期、19 个外观包、144 组网页配色、41 个独立提示、26 步访客、72 组绘制和 8 组热更新均已实测。终端 267 读取、1 关闭、0 拒绝、0 在途、0 连接。未知复写包、Mock 10 到 7、WebP 到 PNG 和不支持的 AVIF、归档删除的缺省授权及显式撤权均通过。10 个分类测试、冻结演进和草稿、同名冲突、两个真实进程重启场景均通过。
- search 首次仍要求无目录时显示特定搜索包名，已保留有提供方时的原断言，新增空目录及彻底卸载后无提供方的通用提示断言。search2 在 1360 和 390 像素通过。scale1 截图发现前一帧，scale2 隐藏窗口调试器截图超时。scale3 使用稳定帧并对输入和实际输出双重断言，140 字符路径、57 项、首末键盘选择、1 与 1000 条结果通过。首次失败记录仍在本轮隔离目录。最终测试脚本回写后 final-changed 和 final-test 的 posttest 均启用 task-search，包摘要与冻结时相同。
- [平台集成](https://github.com/suyh1/DevKit/actions/runs/49134353145)与[工作区及外部服务](https://github.com/suyh1/DevKit-Plugins/actions/runs/49134386305)已成功。最后核对[四平台全部插件桌面](https://github.com/suyh1/DevKit-Plugins/actions/runs/49134391163)，逐项入表及发布证据索引。
