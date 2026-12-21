# 插件界面与动效改动明细

本页覆盖 45 个提供桌面入口的插件，共 44 项工具、20 个工作区。团队文档提供两个工作区，接口模拟和改名插件各有两种入口。另列出 8 个依附已有页面的扩展。主题与桌面布局由宿主应用的总报告单列。

## 组件接入与边界

- 主程序在构建期接入上游组件。源码、许可和六个来源的实际挂载点见主程序总报告。插件通过现有公开接口复用宿主的交互控件，插件包没有额外打包 React 或独立的六套动效运行时。下表列出的局部排版、选中底色和聚焦描边均为插件自身实现。
- [Review](../tool-ui/Review.tsx) 和 [LocalFiles](../tool-ui/LocalFiles.tsx) 通过 `devkit:Motion` 的 `MotionButton` 提供运行、停止、另存等操作。复制完整结果使用 `variant="copy"` 配合 `devkit:motion-primitives` 的 `copyText`。终端另存通过 `devkit:v1/Motion` 读取真实保存状态。知识库、数据库、协议调试、路由和归档设置继续复用宿主 `SegmentedControl`。
- [TaskSurface](../tool-ui/TaskSurface.tsx) 将操作栏和滚动正文分成两行。状态可折行，过长时在栏内滚动。筛选与分页保留原数据范围。11 个文本审阅工具、2 个本地文件工具在编译时引入共享实现。GraphQL、IPv6、OpenAPI、XML 与 JSON、XSD 由共用代码覆盖。批量 Mock 数据另外复用表头样式。
- [Operations.css](../tool-ui/Operations.css) 随 10 个运维类插件打包，限定在带 `data-plugin-panel` 的工作区内。搜索焦点、状态提示、长名称折行、选中背景和表头滚动余量共用。禁用插件时不会给宿主同名控件附加此样式。
- 局部过渡只在系统允许动效且宿主未启用性能模式时执行。日志、监控流、秘密值和画布本身不做逐项动画。保留旧的草稿、工作线程、文件访问、授权和通信接口。

### 主程序内可核对的上游实现

| 来源 | 组件和代码入口 | 实际使用范围 |
| --- | --- | --- |
| React Bits | `SpotlightCard`，宿主 `src/SurfaceEffects.tsx` 的 `SurfaceLight` | 在允许动效的页面按需载入指针高光。 |
| Aceternity UI | `BentoGrid` 和 `BentoGridItem`，宿主 `src/Overview.tsx`、`src/ProjectOverview.tsx` | 总览与项目总览的网格。 |
| Motion Primitives | `AnimatedBackground`，宿主 `src/DetailMotion.tsx` 的 `TabMarker` | API 视图的标签选中背景，不替换原按钮。 |
| Cult UI | `Expandable` 和 `ExpandableContent`，宿主 `src/DetailMotion.tsx` 的 `Expand` | 插件管理里的短详情展开与收起。 |
| Animate UI | `@animate-ui/react/primitives/texts/sliding-number` | 项目中心和文件校验的摘要数字。 |
| Libraries.dev 收录的组件 | `border-beam`，宿主 `src/SurfaceEffects.tsx` 的 `TaskBeam` | 宿主任务的进行中提示，直接加载对应 npm 包。 |

以上由主程序统一加载。插件侧仍通过公开绑定工作。插件的局部样式、文档正文、日志和终端没有逐项引入这些包。

## 44 项工具

| 入口 | 插件代码目录 | 调整范围 |
| --- | --- | --- |
| Excel 工作簿检查 `excel-inspect` | [excel](../plugins/excel/client/) | 工作表标签增加选中底线、切换过渡和滚动余量。工作表说明独立显示。 |
| Excel 双簿逐格对比 `excel-compare` | [excel](../plugins/excel/client/) | 指定工作表输入框使用整行可用宽度，长表名保留输入和候选选择。 |
| 字体文件检查器 `font-inspect` | [font-inspector](../plugins/font-inspector/client/) | 字号、字重滑杆跟随主题色。对照区将字号与样字分列。 |
| JSON 条件查询与投影 `json-query` | [json-query](../plugins/json-query/client/) | 常用表达式滚动区标出当前表达式，保留 JSON 输入。 |
| Parquet 数据查看 `parquet-view` | [parquet](../plugins/parquet/client/) | 列选择摘要与展开内容分层，选择器随面板收窄。 |
| SQLite 数据库离线查看器 `sqlite-inspect` | [sqlite-viewer](../plugins/sqlite-viewer/client/) | 筛选和表选择可收窄，批次导航标出当前起始行。 |
| Mermaid 离线绘图 `mermaid-diagram` | [mermaid](../plugins/mermaid/client/) | 源码和图表状态强化文字与底色，缩放数字等宽，图表滚动区显示键盘焦点。 |
| 批量 Mock 数据 `mock-data` | [mock-data](../plugins/mock-data/client/) | 样例编号、当前行和字段表头对齐，固定表头随表格内部滚动。 |
| 前端代码格式化 `code-format` | [code-format](../plugins/code-format/client/) | 整理前后按原行号对齐，保留长行展开，窄屏自动换成上下对照。 |
| 图片压缩对照 `image-compress` | [image-tools](../plugins/image-tools/client/) | 压缩版本选择区和对照图例分隔，数字对齐。图像裁切与缩放沿用原实现。 |
| 截图像素对比 `pixel-diff` | [image-tools](../plugins/image-tools/client/) | 变化热图和第二张截图的图例强化对比，保留原图分界操作。 |
| 站点图标包 `favicon-kit` | [image-tools](../plugins/image-tools/client/) | 图标尺寸区和生成包详情分隔，强调展开入口。 |
| JPEG 隐私清理 `jpeg-privacy` | [image-tools](../plugins/image-tools/client/) | 隐私检查结果使用独立状态区域，长提示自动换行。 |
| PDF 页面整理 `pdf-pages` | [pdf-pages](../plugins/pdf-pages/client/) | 文件选择区并排或上下排列，目标页以描边和页号标出当前选择。沿用每批六页缩略图。 |
| 截图离线文字识别 `screenshot-ocr` | [screenshot-ocr](../plugins/screenshot-ocr/client/) | 输入区键盘焦点、确认提示、低置信度信息和进度读数分层。保留截图、粘贴与导入。 |
| SVG 图像优化 `svg-optimize` | [svg-optimizer](../plugins/svg-optimizer/client/) | 前后对照图注可换行，模式选择高亮，细节展开标记更清晰。 |
| 表格近似值归并 `table-cluster` | [table-cluster](../plugins/table-cluster/client/) | 候选组间加分隔，展开的明细独立滚动并保留核对上下文。 |
| XML 与 JSON 互转 `xml-json` | [xml-json](../plugins/xml-json/client/) | 共用文本导入区、模式表单、运行与停止栏和完整结果操作。 |
| CSV 与 Parquet 联接查询 `file-join` | [file-join](../plugins/file-join/client/) | 左右表独立选择，联接结果表头固定，保留规模确认和完整下载。 |
| Source Map 堆栈定位 `source-map` | [frontend-performance](../plugins/frontend-performance/client/) | 定位结果按堆栈帧分隔，展开行高亮，源码长行可换行。 |
| CPU 采样火焰图 `cpu-profile` | [frontend-performance](../plugins/frontend-performance/client/) | 当前采样帧读数集中展示，保留调用栈的原位展开。 |
| 构建体积归因 `bundle-size` | [frontend-performance](../plugins/frontend-performance/client/) | 体积归因摘要与变动明细区分，展开条目单独标记。 |
| Lighthouse 报告对比 `lighthouse-compare` | [frontend-performance](../plugins/frontend-performance/client/) | 四类预算折叠显示，已设置预算带标记，绝对预算和允许增加分别输入。 |
| 经纬度工具 `geo-coordinates` | [geography](../plugins/geography/client/) | 坐标数量与结果标题可换行，窄栏解除操作区吸顶，避免遮挡输入。 |
| 多坐标系离线转换 `coord-convert` | [geography](../plugins/geography/client/) | 转换变动说明带侧边标记，坐标数值等宽显示。 |
| GeoJSON 离线地图 `geojson-map` | [geography](../plugins/geography/client/) | 导航与要素选择列表分层，当前要素带选中标记，不改地图绘制。 |
| IPv6 地址与网段计算 `ipv6-range` | [ipv6-range](../plugins/ipv6-range/client/) | 共用网段输入卡、参数栏、预览分页与完整结果操作。 |
| Java 线程栈分析 `thread-dump` | [java-diagnostics](../plugins/java-diagnostics/client/) | 线程状态数量和筛选焦点更清晰，窄栏单列。 |
| GC 停顿时间线 `gc-pauses` | [java-diagnostics](../plugins/java-diagnostics/client/) | 峰值定位按钮加强边界和数字对齐，图表刻度保持静态。 |
| JAR 内容检查 `jar-inspect` | [java-diagnostics](../plugins/java-diagnostics/client/) | 清单表格增加表头滚动余量，数值等宽显示。 |
| Maven 依赖来源 `maven-path` | [java-diagnostics](../plugins/java-diagnostics/client/) | 依赖路径按候选项分隔，展开项目标题强调。 |
| 错误日志模式对比 `log-patterns` | [log-patterns](../plugins/log-patterns/client/) | 变化筛选显示选中状态与数量，列表限制高度、独立滚动。 |
| Quartz 日程预演 `quartz-preview` | [quartz-preview](../plugins/quartz-preview/client/) | 按日期展开触发明细，突出 UTC 偏移，日期列表独立滚动。 |
| MyBatis 日志还原 SQL `mybatis-sql` | [sql-analysis](../plugins/sql-analysis/client/) | 日志与还原语句对照的展开标题和分隔线统一。 |
| PostgreSQL 执行计划 `pg-plan` | [sql-analysis](../plugins/sql-analysis/client/) | 当前节点与读数相互对应，限制读数高度，保留路径和分页定位。 |
| 多数据库 SQL 方言转换 `sql-dialect` | [sql-analysis](../plugins/sql-analysis/client/) | 原始 SQL 与转换结果切换有明确选中态。 |
| DDL 变更风险与锁表评估 `ddl-impact` | [sql-analysis](../plugins/sql-analysis/client/) | 风险与锁表明细按项分隔，展开摘要高亮。 |
| MySQL 执行计划 `mysql-plan` | [sql-analysis](../plugins/sql-analysis/client/) | 树节点有单独的展开状态和长标题换行，原文继续按需查看。 |
| Jaeger 调用链查看 `trace-view` | [trace-view](../plugins/trace-view/client/) | 时间轴使用等宽数字与行分隔，保留原有缩放、分组和滚动恢复。 |
| GraphQL 查询离线校验 `graphql-check` | [graphql-check](../plugins/graphql-check/client/) | 查询文档与 SDL 在宽屏并排、窄屏上下排列，结果行定位和分页保留。 |
| OpenAPI 规范检查 `openapi-check` | [openapi-check](../plugins/openapi-check/client/) | 共用规范文档导入、状态与错误反馈、诊断表头和分页。 |
| Protobuf 字段兼容性 `proto-diff` | [protobuf](../plugins/protobuf/client/) | 有变化的消息和字段号突出显示，原定义与新定义使用不同底色。 |
| XML 与本地 XSD 校验 `xsd-check` | [xsd-check](../plugins/xsd-check/client/) | XML 与 XSD 使用独立输入区，读取期间禁用执行，保留双侧最新文件优先策略。 |
| 文件批量改名预演 `rename-preview` | [rename-preview](../plugins/rename-preview/client/) | 本地文件名导入区可折行、限高，恢复清单操作留在导入区。 |

## 20 个工作区

| 入口 | 插件代码目录 | 调整范围 |
| --- | --- | --- |
| 团队知识库 `knowledge` | [documents](../plugins/documents/src/) | 目录标明当前文档，章节和搜索命中仅作一次底色提示，编辑器与阅读位置保持。 |
| 开发文档管理 `dev-docs` | [documents](../plugins/documents/src/) | 自建文档和只读手册显示独立来源提示，章节定位复用知识库样式。 |
| 待办清单 `project-todos` | [project-todos](../plugins/project-todos/src/) | 大纲按钮强化键盘焦点，阅读模式仅给当前勾选按钮短按反馈，编辑器正文无入场动画。 |
| 截图协作白板 `whiteboard` | [whiteboard](../plugins/whiteboard/src/) | 当前笔具与画板有选中标记，原图分界滑杆强调键盘焦点，原始画布没有附加图层。 |
| Git 仓库管理 `git` | [git](../plugins/git/src/) | 仓库详情、可复制路径与提交操作栏分层，工作区文件和提交历史切换背景，不复制差异区。 |
| Git 远端仓库统一修改 `git-remote-batch` | [git-remote-batch](../plugins/git-remote-batch/src/) | 扫描、规则、预览等步骤用底线标明当前位置，执行栏和计数便于核对。 |
| 发布单与操作审计中心 `audit-release` | [audit-release](../plugins/audit-release/src/) | 上次和本次提交的差异分栏显示，修订历史使用专用滚动样式，凭据输入保持即时。 |
| 代码项目打包 `project-archive` | [project-archive](../plugins/project-archive/src/) | 配置面板当前项、打包范围与实际进度分层，成品名称可选取，短屏解除底部吸附。 |
| 本机文件批量改名 `batch-rename` | [rename-preview](../plugins/rename-preview/src/) | 新旧文件名按基线对齐，勾选与未核实、跳过状态分开标记，展开路径可复制。 |
| 接口模拟服务 `mock` | [mock-data](../plugins/mock-data/src/) | 未保存、草稿和已发布沿用原判断，以不同文字颜色和边线区分。调用记录展开时保留标题。 |
| HTTP 代理与故障注入 `traffic-proxy` | [traffic-proxy](../plugins/traffic-proxy/src/) | 当前代理操作区与记录分隔，强调并排查看状态，展开请求路径后按字换行。 |
| 数据库与缓存工作台 `db-workbench` | [db-workbench](../plugins/db-workbench/src/) | 连接操作区明确区分只读与可读写，Redis 展开的键值高亮，结果分页数字对齐。 |
| 网络与串口协议调试 `protocol-lab` | [protocol-lab](../plugins/protocol-lab/src/) | 当前连接、发送区和收发明细分层。MQTT 当前会话加底线，消息列表无逐行过渡。 |
| 跨网路由与隧道 `relay` | [relay](../plugins/relay/src/) | 互联端点分隔，窄栏上下排列。部署状态与检测结论区分显示。 |
| 容器与 Compose 管理 `containers` | [containers](../plugins/containers/src/) | 展开项目可完整查看长路径，整栈操作和执行结果带标记，日志保持独立静态滚动。 |
| 定时任务调度中心 `cron-jobs` | [cron-jobs](../plugins/cron-jobs/src/) | 触发预览使用独立区域，任务标题折行，运行记录展开提示，停止操作保留在任务栏。 |
| 运维脚本库与参数化手册 `runbooks` | [runbooks](../plugins/runbooks/src/) | 核对阶段把现有风险等级带到执行按钮旁，窄屏按参数名和值上下排列，输出独立滚动。 |
| 团队环境配置与密钥中心 `env-vault` | [env-vault](../plugins/env-vault/src/) | 保存栏同步显示当前环境、未保存或需核对状态。生产环境加强提示，敏感值无动画。 |
| 多机环境基线比对 `fleet-radar` | [fleet-radar](../plugins/fleet-radar/src/) | 矩阵标出基准列、悬停行和单元格，窄屏在维度摘要中标出展开项。 |
| 故障快照与复盘 `incident-blackbox` | [incident-blackbox](../plugins/incident-blackbox/src/) | 快照时间线的时间数字对齐，事件明细展开时标记所在行，保持原有顺序。 |

## 8 个扩展的可见位置

| 扩展 | 挂载位置与本轮范围 |
| --- | --- |
| VNC 与 RDP 远程桌面 `remote-desktop` | [插件工具栏](../plugins/remote-desktop/src/display.css) 增加本地输入、原始大小等模式的选中和焦点提示。未改远程画面的缩放和鼠标映射。 |
| 高级终端 `terminal-tools` | [查找与另存](../plugins/terminal-tools/src/TerminalTools.tsx) 强化查找计数和焦点，查找区展开时一次淡入。保存终端缓冲区时禁用重复提交并展示忙碌状态。 |
| Linux 命令手册 `linux-manual` | 开发文档中的只读来源和章节定位跟随 `documents` 升级。手册内容与自建副本未改。 |
| 离线智能搜索 `task-search` | 入口是宿主候选列表。候选排序、词表和语义模型未改。 |
| FTP 与 FTPS `file-transfer` | 入口是宿主的主机和文件传输队列。协议模块未改。 |
| 远程托管运行时 `ssh-node` | 远程托管中的运行环境准备状态由宿主显示，便携运行时包未改。 |
| 串口驱动 `serial-driver` | 入口在协议调试的串口会话和宿主连接工具。驱动未改。 |
| Telnet 终端 `telnet` | 复用主机连接与会话控件。协议模块未改。 |

## 验证范围

- 全量 `npm test -- --maxWorkers=2` 退出成功。Node 测试 290 项通过，2 项仅在 Linux 执行的路由与转发回滚用例在 Windows 跳过。Vitest 59 个文件、217 项全部通过。首次高并发运行时归档压缩等级用例超时，复跑仅限制并行数，保留原有 5 秒超时与断言。自动联调实际启用 53 个按目录检测的变更插件，与预计清单一致。宿主另做全部 72 个目录的 Electron 联调，覆盖只修改了共享组件的插件。
- TypeScript 检查与 102 个工具、工作区和性能专项用例通过。跨仓库耦合检查没有发现新增绑定。
- 使用当前 72 个插件源码在隔离目录生成 77 个开发包。串口驱动包含四个平台包，远程托管运行时包含三个。Windows 运行 `node scripts/smoke-desktop.mjs --sharing-settings-only` 通过，共享设置、待办导入导出、跨网互通、Mock 接口、共享白板、PNG 导出和移动端快传均有实际交互覆盖。该场景按需加载组件。
- [工具布局回归](../tests/legacy-tool-layout.test.mjs) 增加运行时停止按钮、双文件选择禁用、3,000 行预览只渲染当前 30 行、错误替换旧结果、表头与操作区分离等检查。
- [工作流联调](../scripts/desktop/workflows-smoke.cjs) 分别检查摘要完全一致、长度不符和等长但不一致的结果。[文档性能用例](../tests/plugin-performance.test.mjs) 等待异步引用检查完成后再核对 12 篇计数。
- [共享场景联调](../scripts/desktop/collaboration-smoke.cjs) 更新两处过时测试约定。跨网互通模拟数据与真实列表返回结构保持一致，白板导出检查文件名和版本号。
- Windows Electron 隔离渲染检查覆盖 13 个使用共享操作区的工具，设置 1,200、600、320、280 四种目标窗口宽度。使用宿主主题和 MotionButton 的静态渲染，验证窄屏横向溢出与滚动后的主操作可达性。真实桌面、门户和共享白板交互由宿主联调另行验证。
- 本轮没有重新发布插件包、改写签名目录、更新版本或进行跨平台硬件实测。功能和性能的证据限于已执行的用例，未测得所有用户数据规模下的帧率或内存上限。
