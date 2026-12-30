# DevKit 官方插件

[English](README.md) · [开发手册](docs/development.zh-CN.md) · [下载插件](https://github.com/suyh1/DevKit-Plugins/releases/tag/plugin-catalog-v3)

只需克隆本仓库即可构建插件。这里包含官方插件源码、打包 SDK、示例和独立的 GitHub Actions 工作流。首批 5 个包与 [DevKit 4cac55e](https://github.com/suyh1/DevKit/commit/4cac55e) 收录的 SHA-256 一致。

<!-- downloads -->
[查看每个插件的功能、输入输出与安装命令](docs/plugins.zh-CN.md)

## 按分类下载插件

- **用户任务**  [查找与查阅](#category-task.lookup) · [创作与生成](#category-task.create) · [转换与加工](#category-task.transform) · [计算与诊断](#category-task.analyze) · [测试与验证](#category-task.verify) · [连接与传输](#category-task.connect) · [组织与协作](#category-task.manage) · [执行与自动化](#category-task.run) · [保护与恢复](#category-task.protect)
- **界面与体验**  [外观主题](#category-experience.theme) · [界面与布局](#category-experience.layout) · [交互与辅助](#category-experience.interaction)
- **基础支持**  [运行时与驱动](#category-support.runtime)

- **请使用 DevKit 4.0 或更高版本**。在「官方插件」检查更新。若显示不兼容，请从已验证的来源重新安装相应插件。
- 在共享网页直接选择主机目录，需要主机使用 DevKit 4.2.0 或更高版本并更新对应插件。使用者须同时具备完整远程管理权限和对应栏目操作权限。使用通用口令时，请将主机升级到 DevKit 4.2.1 或更高版本，在「局域网共享 → 共享设置」开启「通用口令完整远程管理」。独立访客仍按各自授权访问。
- **手动下载**时，按分类选择插件包，将它们和配套的 [plugin-catalog-v3.json](https://github.com/suyh1/DevKit-Plugins/releases/download/catalog-v3-snapshot-6/plugin-catalog-v3.json) 放在同一文件夹。该文件包含离线签名凭证，请保留原文件名。
- **下载整库**时，在 DevKit 中打开 **官方插件 → 在线安装 → 下载全部插件**，选择保存位置。复制整个 `DevKit-Plugins` 文件夹，其中包含按分类存放的全平台插件包和离线签名文件。
- **离线安装**时，打开 **官方插件 → 离线安装 → 选择文件夹**。安装并启用插件后显示相关入口。

远程托管按 SSH 目标机选择。搜索需要接口 2，工具需要接口 3，工作区扩展和驱动需要接口 4。串口驱动按运行主机选择。

### 用户任务

<a name="category-task.lookup"></a>

#### 查找与查阅

- **Excel 工作簿检查** · [excel-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/excel-1.6.0.devkit-plugin)<br>
  切换工作表，查看隐藏表、合并区域、公式和上次保存的计算结果。不会重新计算公式。可逐格比较两份工作簿。
- **字体检查** · [font-inspector-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/font-inspector-1.5.1.devkit-plugin)<br>
  预览字体，核对字重和字符覆盖。WOFF2 提供容器信息与预览，完整覆盖统计请用 TTF、OTF 或 WOFF。
- **JSON 条件查询与投影** · [json-query-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/json-query-1.1.1.devkit-plugin)<br>
  用 JMESPath 查询 JSON。支持筛选、投影和排序。不会执行脚本，超精度数字请改为字符串。
- **Linux 命令手册** · [linux-manual-1.3.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261215-25f175f641a2/linux-manual-1.3.1.devkit-plugin)<br>
  请先安装或更新并启用「团队知识库与开发文档」。在「共享栏目 → 开发文档管理 → Linux 命令手册」离线查阅 23 篇分类文档，可另存副本。
- **Parquet 数据查看** · [parquet-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/parquet-1.7.0.devkit-plugin)<br>
  先看字段和类型，再选择列、起始行和行数，检查缺失值。
- **SQLite 离线查看器** · [sqlite-viewer-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/sqlite-viewer-1.6.0.devkit-plugin)<br>
  只读查看本地数据库的表、索引和建表语句，按关键字筛选记录。无需配置数据库连接。

<a name="category-task.create"></a>

#### 创作与生成

- **Mermaid 绘图** · [mermaid-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/mermaid-1.5.1.devkit-plugin)<br>
  把流程、时序、状态和实体关系图的定义渲染为可导出的图形。
- **Mock 数据与接口** · [mock-data-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/mock-data-1.5.1.devkit-plugin)<br>
  按样本或 Schema 批量生成测试数据，在共享工作台模拟 HTTP 接口、设置响应场景和维护数据集。

<a name="category-task.transform"></a>

#### 转换与加工

- **前端代码格式化** · [code-format-1.6.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/code-format-1.6.1.devkit-plugin)<br>
  使用本地 Prettier 整理 JavaScript、JSX、TypeScript、TSX、CSS、SCSS 和 HTML，不执行代码。
- **图片处理工具箱** · [image-tools-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/image-tools-1.6.0.devkit-plugin)<br>
  比较不同压缩质量，找出两张截图的像素差异，或生成网站和 PWA 所需的图标。可另存清理元数据的 JPEG 副本。
- **PDF 页面整理** · [pdf-pages-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/pdf-pages-1.2.0.devkit-plugin)<br>
  选一至两份普通 PDF，输入 A:3-1,B:2@90 形式的页码与旋转角，检查顺序后另存。省略页码时取 A 全部。加密、签名、表单和活动内容会拦截。
- **代码项目打包** · [project-archive-1.9.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-247727b77a0b/project-archive-1.9.1.devkit-plugin)<br>
  预览授权目录内的项目文件，按排除规则将多个项目合并或分别打包。
- **截图离线文字识别** · [screenshot-ocr-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/screenshot-ocr-1.7.0.devkit-plugin)<br>
  使用 DevKit 3.11.0 或更高版本框选屏幕，松开自动离线识别中英文。3.12.0 起可从截图编辑区发送图片识别。也可粘贴或导入图片，校对后复制或另存文字和截图。
- **SVG 图像优化** · [svg-optimizer-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/svg-optimizer-1.5.1.devkit-plugin)<br>
  清理注释和冗余属性，精简路径与颜色，保留标题、ID 和视口。
- **表格近似值归并** · [table-cluster-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/table-cluster-1.2.0.devkit-plugin)<br>
  为 CSV 或 TSV 的单列生成归并建议，逐组确认后另存清洗副本及替换表。编号、空值和未确认分组保留原样。
- **XML 与 JSON 互转** · [xml-json-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/xml-json-1.1.1.devkit-plugin)<br>
  结构模式保留元素、文本、属性、命名空间、CDATA 与注释顺序。简化模式按名称分组会丢失混排顺序、注释与 CDATA 类型。禁止 DTD。

<a name="category-task.analyze"></a>

#### 计算与诊断

- **CSV 与 Parquet 联接查询** · [file-join-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/file-join-1.2.0.devkit-plugin)<br>
  在本机按列联接两份 CSV 或 Parquet。先核对字段、重复键与行数，再筛选、计数、求和或取极值并另存 CSV。
- **前端性能分析** · [frontend-performance-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/frontend-performance-1.5.1.devkit-plugin)<br>
  通过 Source Map 定位异常，分析 V8 CPU 采样，比较两次前端构建的体积变化。比较 Lighthouse 报告。
- **地理与坐标** · [geography-1.7.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/geography-1.7.1.devkit-plugin)<br>
  提取含特殊符号的度分秒坐标，标出待核对项，转换坐标系，计算圆周点、距离和方位，离线查看 GeoJSON。
- **故障复盘** · [incident-blackbox-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/incident-blackbox-1.7.0.devkit-plugin)<br>
  整理事件、日志和快照，导出故障复盘记录。团队知识库可编辑时，可直接写入复盘报告。
- **IPv6 地址与网段计算** · [ipv6-range-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/ipv6-range-1.1.1.devkit-plugin)<br>
  每行输入一个 IPv6 地址，可附前缀或范围标识。精确计算地址数量和首末地址，无网络探测。
- **Java 与 JVM 诊断** · [java-diagnostics-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/java-diagnostics-1.7.0.devkit-plugin)<br>
  检查 Java 线程等待与 GC 停顿，定位 Maven 依赖并查看 JAR、WAR 的清单文件和资源。
- **错误日志模式对比** · [log-patterns-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/log-patterns-1.2.0.devkit-plugin)<br>
  对照两份日志的错误模式与行号，折叠堆栈并遮盖常见凭据。仅按所选项归一化，不推断单位时间变化。
- **Quartz 日程预演** · [quartz-preview-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/quartz-preview-1.1.1.devkit-plugin)<br>
  按 Quartz Java 2.x 的六段或七段语法预演未来时间，支持问号、L、W 与 #。仅计算，不创建任务。
- **专业 SQL 分析** · [sql-analysis-1.6.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/sql-analysis-1.6.1.devkit-plugin)<br>
  还原 MyBatis 查询、分析 PostgreSQL 和 MySQL 计划、转换 SQL 方言并评估 DDL 风险。全程离线，不连接数据库。
- **Jaeger 调用链查看** · [trace-view-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/trace-view-1.2.0.devkit-plugin)<br>
  读取 Jaeger JSON，以微秒还原服务与 Span。自身耗时扣除子区间并集。缺失父节点或时钟异常会单列提示。

<a name="category-task.verify"></a>

#### 测试与验证

- **多机基线** · [fleet-radar-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/fleet-radar-1.6.0.devkit-plugin)<br>
  比较已授权主机的配置快照和基线变化。
- **GraphQL 查询离线校验** · [graphql-check-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/graphql-check-1.1.1.devkit-plugin)<br>
  本地检查 GraphQL 语法、SDL、字段、变量和片段。未提供 SDL 时只检查语法。不会发送请求或执行查询。
- **OpenAPI 规范检查** · [openapi-check-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/openapi-check-1.1.1.devkit-plugin)<br>
  检查单份 OpenAPI 3.0 或 3.1 JSON / YAML 的路径参数、重复操作 ID、响应说明和本地引用。只读且不下载外部引用。
- **Protobuf** · [protobuf-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/protobuf-1.7.0.devkit-plugin)<br>
  比较两版 Protobuf 消息字段的兼容性，按本地消息定义在 JSON 与 Base64 之间编解码。
- **网络协议调试** · [protocol-lab-1.8.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/protocol-lab-1.8.0.devkit-plugin)<br>
  在授权的会话中调试网络协议和本机串口。桌面 MQTT 3.1.1 支持 TLS、指定主题和手动发布。
- **HTTP 代理与故障注入** · [traffic-proxy-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/traffic-proxy-1.6.0.devkit-plugin)<br>
  管理已授权的本地调试代理，查看请求记录和模拟规则。接口模拟服务可编辑时，可将响应转存为 Mock。
- **XML 与本地 XSD 校验** · [xsd-check-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/xsd-check-1.2.0.devkit-plugin)<br>
  用自包含 XSD 1.0 校验 XML。禁用 DTD、外部引用与 XInclude，报告保留前 80 项诊断。

<a name="category-task.connect"></a>

#### 连接与传输

- **FTP 与 FTPS** · [file-transfer-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/file-transfer-1.6.0.devkit-plugin)<br>
  使用文件面板管理 FTP 和 FTPS 传输，保留独立的 SFTP 入口。
- **跨网隧道** · [relay-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/relay-1.6.0.devkit-plugin)<br>
  查看和管理已授权的转发任务与网关状态。
- **VNC 与 RDP 远程桌面** · [remote-desktop-1.7.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-53f6ae99e815/remote-desktop-1.7.1.devkit-plugin)<br>
  在独立会话中使用 VNC 或网页 RDP。网页支持手动传递文本和下载画面 PNG，桌面 RDP 使用系统客户端。
- **Telnet 终端** · [telnet-1.4.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/telnet-1.4.2.devkit-plugin)<br>
  Telnet 使用明文传输。仅在可信网络中打开独立终端，断开后释放会话。

<a name="category-task.manage"></a>

#### 组织与协作

- **发布单** · [audit-release-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/audit-release-1.6.0.devkit-plugin)<br>
  按版本提交发布单，由另一人独立核准或退回，保留修订、发布与回退记录。
- **数据库与缓存** · [db-workbench-1.9.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-a0eefd8e6f83/db-workbench-1.9.0.devkit-plugin)<br>
  浏览表结构、查询数据或查看缓存，写入需单独授权和确认。
- **团队知识库与开发文档** · [documents-1.8.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/documents-1.8.0.devkit-plugin)<br>
  在独立的两个栏目中编写、搜索和恢复文档，可选挂载 Linux 命令手册。
- **Git 仓库管理** · [git-1.7.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-247727b77a0b/git-1.7.1.devkit-plugin)<br>
  查看分支历史与差异，按授权管理仓库和评审变更。
- **Git 远端仓库统一修改** · [git-remote-batch-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-247727b77a0b/git-remote-batch-1.5.1.devkit-plugin)<br>
  扫描授权目录内的 Git 仓库，预览并修改远端名称和地址，支持保存规则和按批撤销。
- **待办清单** · [project-todos-1.5.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/project-todos-1.5.0.devkit-plugin)<br>
  记录任务、子任务和重复事项，按权限与浏览器访客共同维护清单。
- **文件批量改名** · [rename-preview-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-247727b77a0b/rename-preview-1.4.1.devkit-plugin)<br>
  可粘贴文件名预演替换与编号。桌面端或具备改名权限的完整远程管理员可选择主机目录，预演后逐项改名并按回执撤回。
- **白板** · [whiteboard-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/whiteboard-1.5.1.devkit-plugin)<br>
  在截图上共同标注、保存和导出画布。

<a name="category-task.run"></a>

#### 执行与自动化

- **容器与 Compose** · [containers-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-a0eefd8e6f83/containers-1.6.0.devkit-plugin)<br>
  查看授权主机的容器状态、日志和 Compose 项目。
- **定时任务** · [cron-jobs-1.9.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-a0eefd8e6f83/cron-jobs-1.9.0.devkit-plugin)<br>
  管理计划和执行记录。停用插件会暂停调度，重新启用后从下个计划时间继续。
- **运维脚本库** · [runbooks-1.6.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-53f6ae99e815/runbooks-1.6.2.devkit-plugin)<br>
  维护脚本和运行参数，按主机授权执行并查看审计结果。

<a name="category-task.protect"></a>

#### 保护与恢复

- **环境密钥** · [env-vault-1.6.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/env-vault-1.6.1.devkit-plugin)<br>
  按授权管理环境变量及版本，主机保留密钥保护和查看权限检查。

### 界面与体验

<a name="category-experience.theme"></a>

#### 外观主题

- **新野兽派** · [theme-brutalist-1.1.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-brutalist-1.1.2.devkit-plugin)<br>
  粗墨边框、实色位移阴影与明快撞色
- **赛博终端** · [theme-cyber-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-cyber-1.1.3.devkit-plugin)<br>
  细网格底纹、青碧荧光与利落工程边角
- **编辑杂志** · [theme-editorial-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-editorial-1.1.3.devkit-plugin)<br>
  温润书纸、酒红点缀与衬线排版
- **macOS 毛玻璃** · [theme-glass-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-glass-1.1.3.devkit-plugin)<br>
  冰川冷灰、通透毛玻璃与高光折边
- **现代渐变** · [theme-gradient-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-gradient-1.1.3.devkit-plugin)<br>
  紫青弥散画布、通透面板与流光按钮
- **极简扁平** · [theme-minimal-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-minimal-1.1.3.devkit-plugin)<br>
  纯粹黑白灰、零阴影与利落边线
- **北欧极光** · [theme-nord-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-nord-1.1.3.devkit-plugin)<br>
  极地雪灰与峡湾青蓝，冷静护眼层次
- **自然有机** · [theme-organic-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-organic-1.1.3.devkit-plugin)<br>
  暖米林纸、森林青绿与舒缓大圆角
- **复古怀旧** · [theme-retro-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-retro-1.1.3.devkit-plugin)<br>
  奶油纸纹、铜橙浮雕影与经典衬线
- **柔和界面** · [theme-soft-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-soft-1.1.3.devkit-plugin)<br>
  低饱和藕紫、圆润浮岛与柔弹光影
- **落日余晖** · [theme-sunset-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-sunset-1.1.3.devkit-plugin)<br>
  暖杏暮色底、珊瑚橙红与柔和晚霞光晕

<a name="category-experience.layout"></a>

#### 界面与布局

- **强调色卡片** · [ui-accent-card-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-accent-card-1.0.2.devkit-plugin)<br>
  用起始侧色条标出当前工具。卡片和列表独立显示键盘焦点。
- **收藏快捷入口** · [ui-favorites-widget-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-favorites-widget-1.0.2.devkit-plugin)<br>
  授权后显示最多六个可用收藏。停用工具会保留收藏，关闭组件撤销授权。
- **最近使用** · [ui-recent-widget-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-recent-widget-1.0.2.devkit-plugin)<br>
  授权后仅显示最近打开或恢复的四个工具入口，不读取输入。
- **右侧工作台** · [ui-right-frame-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-right-frame-1.0.2.devkit-plugin)<br>
  导航和窄窗抽屉靠右。可用键盘在导航与正文间跳转。
- **宽松导航** · [ui-roomy-navigation-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-roomy-navigation-1.0.2.devkit-plugin)<br>
  加大分类和工具行距，侧栏宽度与位置保持不变。
- **紧凑导航** · [ui-side-navigation-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-side-navigation-1.0.2.devkit-plugin)<br>
  收紧分类和工具行距，左右位置由主框架决定。
- **纵向总览** · [ui-stack-overview-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-stack-overview-1.0.2.devkit-plugin)<br>
  常用工具与共享栏目上下排列，可用键盘在两组间跳转。
- **标签计数** · [ui-tab-counter-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-tab-counter-1.0.2.devkit-plugin)<br>
  底栏分列工具任务和共享栏目总数。点按计数可定位当前标签。

<a name="category-experience.interaction"></a>

#### 交互与辅助

- **离线智能搜索** · [task-search-1.9.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-247727b77a0b/task-search-1.9.1.devkit-plugin)<br>
  在设备上理解中文问句，补充关键词未匹配到的操作。普通搜索无需安装。
- **高级终端** · [terminal-tools-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/terminal-tools-1.7.0.devkit-plugin)<br>
  按 Enter 或 Shift+Enter 在当前会话的匹配行之间移动，按 Esc 关闭查找。可单独另存当前缓冲区。

### 基础支持

<a name="category-support.runtime"></a>

#### 运行时与驱动

- **串口驱动（Windows x64）** · [serial-driver-win32-x64-1.5.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/serial-driver-win32-x64-1.5.0.devkit-plugin)<br>
  为终端和协议调试启用串口，按主机平台安装。
- **串口驱动（Linux x64）** · [serial-driver-linux-x64-1.5.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/serial-driver-linux-x64-1.5.0.devkit-plugin)<br>
  为终端和协议调试启用串口，按主机平台安装。
- **串口驱动（Linux ARM64）** · [serial-driver-linux-arm64-1.5.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/serial-driver-linux-arm64-1.5.0.devkit-plugin)<br>
  为终端和协议调试启用串口，按主机平台安装。
- **串口驱动（macOS Apple Silicon）** · [serial-driver-darwin-arm64-1.5.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/serial-driver-darwin-arm64-1.5.0.devkit-plugin)<br>
  为终端和协议调试启用串口，按主机平台安装。
- **远程托管运行时（Windows x64）** · [ssh-node-win32-x64-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ssh-node-win32-x64-1.4.1.devkit-plugin)<br>
  首次托管优先复用目标机已部署的便携版本或现有 Node.js 24+，仅缺少时部署匹配的 Windows x64、Linux x64 或 Linux ARM64 运行时。macOS 目标机需自备 Node.js 24+。
- **远程托管运行时（Linux x64）** · [ssh-node-linux-x64-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ssh-node-linux-x64-1.4.1.devkit-plugin)<br>
  首次托管优先复用目标机已部署的便携版本或现有 Node.js 24+，仅缺少时部署匹配的 Windows x64、Linux x64 或 Linux ARM64 运行时。macOS 目标机需自备 Node.js 24+。
- **远程托管运行时（Linux ARM64）** · [ssh-node-linux-arm64-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ssh-node-linux-arm64-1.4.1.devkit-plugin)<br>
  首次托管优先复用目标机已部署的便携版本或现有 Node.js 24+，仅缺少时部署匹配的 Windows x64、Linux x64 或 Linux ARM64 运行时。macOS 目标机需自备 Node.js 24+。
<!-- end downloads -->

## 构建官方插件

使用 Node.js 24 和 npm。完整打包还需要 tar，Linux 和 macOS 另需 unzip。

```sh
git clone https://github.com/suyh1/DevKit-Plugins.git
cd DevKit-Plugins
npm ci --ignore-scripts
npm test
npm run build
npm run verify
```

完整构建在 `dist/` 生成插件包和未签名的构建清单 `catalog-candidate.json`。请勿将构建清单用于离线安装。单独构建可运行 `npm run build -- mermaid`，只更新选中的包，保留原目录清单。

## 开发插件

第一次开发请从[运行本地工具和工作区示例](docs/development.zh-CN.md#第一次运行)开始。已有插件可直接查阅[分类与导航](docs/developer/classification.zh-CN.md)、[统一接口](docs/developer/interfaces.zh-CN.md)、[实现示例](docs/developer/recipes.zh-CN.md)和[验收与交付](docs/developer/delivery.zh-CN.md)。

日常开发用 `npm run verify -- --development` 校验完整构建。上面的 `npm run verify` 要求产物与正式发布锁一致。桌面版只接受签名目录中的兼容包。离线安装时用 `devkit plugin list --json` 核对文件名，再到下载目录执行 `devkit plugin import "./<filename>.devkit-plugin"`，将占位符换成实际文件名。

## 许可证

沿用 [DevKit 许可证和历史声明](LICENSE)，第三方组件保留各自的许可条款。
