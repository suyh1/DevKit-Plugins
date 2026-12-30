# 官方插件功能与使用指南

请使用 DevKit 4.0 或更高版本。在提供功能的主机上，从桌面端侧栏打开 **官方插件**。在同一页切换插件库。**在线安装** 显示官方在线库，**离线安装** 只显示指定文件夹中通过校验的插件。两种模式共用插件卡片、分类筛选和启用、停用操作。

安装并启用插件后显示对应工具、共享栏目或扩展功能。停用或卸载插件时隐藏相关入口。共享访客还需要对应栏目的访问权限。桌面命令也支持停用、启用、更新和卸载。

在共享网页直接选择主机目录，需要主机使用 DevKit 4.2.0 或更高版本并更新对应插件。使用者须同时具备完整远程管理权限和对应栏目操作权限。使用通用口令时，请将主机升级到 DevKit 4.2.1 或更高版本，在「局域网共享 → 共享设置」开启「通用口令完整远程管理」。独立访客仍按各自授权访问。

[下载与兼容性](../README.zh-CN.md) · [English](plugins.md)

## 按分类查看插件

- **用户任务**  [查找与查阅](#category-task.lookup) · [创作与生成](#category-task.create) · [转换与加工](#category-task.transform) · [计算与诊断](#category-task.analyze) · [测试与验证](#category-task.verify) · [连接与传输](#category-task.connect) · [组织与协作](#category-task.manage) · [执行与自动化](#category-task.run) · [保护与恢复](#category-task.protect)
- **界面与体验**  [外观主题](#category-experience.theme) · [界面与布局](#category-experience.layout) · [交互与辅助](#category-experience.interaction)
- **基础支持**  [运行时与驱动](#category-support.runtime)

## 从文件夹离线安装

1. 在 **在线安装 → 下载全部插件** 中选择保存位置。复制整个 `DevKit-Plugins` 文件夹，保留按分类存放的全平台插件包和离线签名文件。也可以从[下载目录](https://github.com/suyh1/DevKit-Plugins/releases/tag/plugin-catalog-v3)手动下载所需插件和配套的 [plugin-catalog-v3.json](https://github.com/suyh1/DevKit-Plugins/releases/download/catalog-v3-snapshot-6/plugin-catalog-v3.json)。
2. 在离线电脑上打开 **官方插件 → 离线安装 → 选择文件夹**。DevKit 会扫描任意层级的子文件夹，按官方元数据归类，每个插件只显示最高可用版本。可以混放文件或重命名文件夹。新版包内的 `plugin.json` 含双语介绍、分类和平台信息。
3. 可以单独安装，也可以勾选多个插件一起安装。安装过程无需联网，原文件保持不变。添加新包后点击 **重新扫描**。

### 离线管理命令

| 操作 | 命令 |
| --- | --- |
| 将当前目录下的 plugins 文件夹设为离线来源 | `devkit plugin folder "./plugins"` |
| 查看离线插件库和校验结果 | `devkit plugin offline` |
| 以 JSON 输出扫描结果 | `devkit plugin offline --json` |
| 只从该文件夹安装或更新 Excel 插件 | `devkit plugin install excel --offline` |
| 忘记文件夹，保留原文件和已安装的插件 | `devkit plugin folder --clear` |

## 用户任务

<a name="category-task.lookup"></a>

### 查找与查阅

#### Excel 工作簿检查 · v1.6.0

切换工作表，查看隐藏表、合并区域、公式和上次保存的计算结果。不会重新计算公式。可逐格比较两份工作簿。

- **入口** Excel 工作簿检查
- **输入** XLSX 工作簿
- **结果** 公式清单、当前表的 CSV 数据
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install excel` · [excel-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/excel-1.6.0.devkit-plugin)

#### 字体检查 · v1.5.1

预览字体，核对字重和字符覆盖。WOFF2 提供容器信息与预览，完整覆盖统计请用 TTF、OTF 或 WOFF。

- **入口** 字体文件检查器
- **输入** TTF、OTF、TTC、WOFF 或 WOFF2
- **结果** 多字号预览和元数据表
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install font-inspector` · [font-inspector-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/font-inspector-1.5.1.devkit-plugin)

#### JSON 条件查询与投影 · v1.1.1

用 JMESPath 查询 JSON。支持筛选、投影和排序。不会执行脚本，超精度数字请改为字符串。

- **入口** JSON 条件查询与投影
- **输入** JSON 数据
- **结果** 匹配结果 JSON
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install json-query` · [json-query-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/json-query-1.1.1.devkit-plugin)

#### Linux 命令手册 · v1.3.1

请先安装或更新并启用「团队知识库与开发文档」。在「共享栏目 → 开发文档管理 → Linux 命令手册」离线查阅 23 篇分类文档，可另存副本。

- **入口** 在文档主机先启用「团队知识库与开发文档」，再启用手册。打开共享栏目 → 开发文档管理 → Linux 命令手册
- **输入** 命令名、用法片段或中文关键词
- **结果** 定位到匹配段落的只读手册，停用后仍保留自建文档和副本
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install linux-manual` · [linux-manual-1.3.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261215-25f175f641a2/linux-manual-1.3.1.devkit-plugin)

#### Parquet 数据查看 · v1.7.0

先看字段和类型，再选择列、起始行和行数，检查缺失值。

- **入口** Parquet 数据查看
- **输入** Parquet 或 PQ 文件
- **结果** 字段统计、所选行列的 CSV
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install parquet` · [parquet-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/parquet-1.7.0.devkit-plugin)

#### SQLite 离线查看器 · v1.6.0

只读查看本地数据库的表、索引和建表语句，按关键字筛选记录。无需配置数据库连接。

- **入口** SQLite 数据库离线查看器
- **输入** SQLite 3 数据库文件
- **结果** 结构清单、分页记录和 CSV
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install sqlite-viewer` · [sqlite-viewer-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/sqlite-viewer-1.6.0.devkit-plugin)

<a name="category-task.create"></a>

### 创作与生成

#### Mermaid 绘图 · v1.5.1

把流程、时序、状态和实体关系图的定义渲染为可导出的图形。

- **入口** Mermaid 离线绘图
- **输入** Mermaid 源码或 .mmd 文件
- **结果** 图形预览和 SVG
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install mermaid` · [mermaid-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/mermaid-1.5.1.devkit-plugin)

#### Mock 数据与接口 · v1.5.1

按样本或 Schema 批量生成测试数据，在共享工作台模拟 HTTP 接口、设置响应场景和维护数据集。

- **入口** 结构化数据 → 批量 Mock 数据，或共享工作台 → 接口模拟服务。共享使用时由主机安装。
- **输入** JSON 示例或 Schema、字段规则、种子和数量（1–1,000 条）。接口可配置路径、请求条件、延迟、响应模板或数据集。
- **结果** 可复现的中文 JSON 或 CSV 数据。接口沿用主机共享端口与权限，按场景响应并记录调用。停用会暂停已发布的地址，保留接口与数据集。
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install mock-data` · [mock-data-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/mock-data-1.5.1.devkit-plugin)

<a name="category-task.transform"></a>

### 转换与加工

#### 前端代码格式化 · v1.6.1

使用本地 Prettier 整理 JavaScript、JSX、TypeScript、TSX、CSS、SCSS 和 HTML，不执行代码。

- **入口** 代码与查询 → 前端代码格式化
- **输入** 最多 200,000 字符的源码。选择语言、2 或 4 空格缩进和 JS 引号偏好。
- **结果** 可复制或导出的格式化源码。HTML 内嵌脚本和样式不单独格式化。
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install code-format` · [code-format-1.6.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/code-format-1.6.1.devkit-plugin)

#### 图片处理工具箱 · v1.6.0

比较不同压缩质量，找出两张截图的像素差异，或生成网站和 PWA 所需的图标。可另存清理元数据的 JPEG 副本。

- **入口** 图片压缩对照、截图像素对比、站点图标包
- **输入** 一张图片或两张同尺寸截图
- **结果** 压缩图片、差异热图或包含 PNG、ICO、清单和链接示例的 ZIP
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install image-tools` · [image-tools-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/image-tools-1.6.0.devkit-plugin)

#### PDF 页面整理 · v1.2.0

选一至两份普通 PDF，输入 A:3-1,B:2@90 形式的页码与旋转角，检查顺序后另存。省略页码时取 A 全部。加密、签名、表单和活动内容会拦截。

- **入口** PDF 页面整理
- **输入** PDF A
- **结果** 新 PDF 与页码清单
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install pdf-pages` · [pdf-pages-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/pdf-pages-1.2.0.devkit-plugin)

#### 代码项目打包 · v1.9.1

预览授权目录内的项目文件，按排除规则将多个项目合并或分别打包。

- **入口** 代码项目打包，在提供共享服务的主机上安装
- **输入** 本机或远程已授权目录、项目选择、排除规则、压缩格式和保存位置
- **结果** 文件清单与体积预览，可保存或按权限下载的 ZIP 或 tar.gz 压缩包
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install project-archive` · [project-archive-1.9.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-247727b77a0b/project-archive-1.9.1.devkit-plugin)

#### 截图离线文字识别 · v1.7.0

使用 DevKit 3.11.0 或更高版本框选屏幕，松开自动离线识别中英文。3.12.0 起可从截图编辑区发送图片识别。也可粘贴或导入图片，校对后复制或另存文字和截图。

- **入口** 截图离线文字识别
- **输入** 截图
- **结果** 可校对文本与低置信片段
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install screenshot-ocr` · [screenshot-ocr-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/screenshot-ocr-1.7.0.devkit-plugin)

#### SVG 图像优化 · v1.5.1

清理注释和冗余属性，精简路径与颜色，保留标题、ID 和视口。

- **入口** SVG 图像优化
- **输入** SVG 源码
- **结果** 优化前后预览和 SVG 源码
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install svg-optimizer` · [svg-optimizer-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/svg-optimizer-1.5.1.devkit-plugin)

#### 表格近似值归并 · v1.2.0

为 CSV 或 TSV 的单列生成归并建议，逐组确认后另存清洗副本及替换表。编号、空值和未确认分组保留原样。

- **入口** 表格近似值归并
- **输入** CSV / TSV 数据
- **结果** 候选分组、清洗副本和替换映射
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install table-cluster` · [table-cluster-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/table-cluster-1.2.0.devkit-plugin)

#### XML 与 JSON 互转 · v1.1.1

结构模式保留元素、文本、属性、命名空间、CDATA 与注释顺序。简化模式按名称分组会丢失混排顺序、注释与 CDATA 类型。禁止 DTD。

- **入口** XML 与 JSON 互转
- **输入** XML 或 JSON
- **结果** 转换预览与新文件
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install xml-json` · [xml-json-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/xml-json-1.1.1.devkit-plugin)

<a name="category-task.analyze"></a>

### 计算与诊断

#### CSV 与 Parquet 联接查询 · v1.2.0

在本机按列联接两份 CSV 或 Parquet。先核对字段、重复键与行数，再筛选、计数、求和或取极值并另存 CSV。

- **入口** CSV 与 Parquet 联接查询
- **输入** 左表 CSV 或 Parquet
- **结果** 联接规模与另存 CSV
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install file-join` · [file-join-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/file-join-1.2.0.devkit-plugin)

#### 前端性能分析 · v1.5.1

通过 Source Map 定位异常，分析 V8 CPU 采样，比较两次前端构建的体积变化。比较 Lighthouse 报告。

- **入口** 代码与查询 → Source Map 堆栈定位、CPU 采样火焰图、构建体积归因
- **输入** 本地 Source Map 与异常堆栈、V8 CPU 采样文件，或两份 webpack / esbuild 构建统计。大文件入口支持每个文件最多 128 MiB。
- **结果** 定位结果和源码片段、调用栈与耗时、按依赖或产物汇总的字节差异。大文件预览前 500 条，导出完整 CSV。
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install frontend-performance` · [frontend-performance-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/frontend-performance-1.5.1.devkit-plugin)

#### 地理与坐标 · v1.7.1

提取含特殊符号的度分秒坐标，标出待核对项，转换坐标系，计算圆周点、距离和方位，离线查看 GeoJSON。

- **入口** 经纬度工具、多坐标系离线转换、GeoJSON 离线地图
- **输入** 坐标文本、WKT、Polyline 或 GeoJSON
- **结果** 坐标表、转换后的几何数据、地图和测量报告
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install geography` · [geography-1.7.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/geography-1.7.1.devkit-plugin)

#### 故障复盘 · v1.7.0

整理事件、日志和快照，导出故障复盘记录。团队知识库可编辑时，可直接写入复盘报告。

- **入口** 故障复盘
- **输入** 事件时间和关联日志
- **结果** 事件时间线与复盘报告
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install incident-blackbox` · [incident-blackbox-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/incident-blackbox-1.7.0.devkit-plugin)

#### IPv6 地址与网段计算 · v1.1.1

每行输入一个 IPv6 地址，可附前缀或范围标识。精确计算地址数量和首末地址，无网络探测。

- **入口** IPv6 地址与网段计算
- **输入** IPv6 地址与前缀
- **结果** 展开、压缩、范围和包含关系
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install ipv6-range` · [ipv6-range-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/ipv6-range-1.1.1.devkit-plugin)

#### Java 与 JVM 诊断 · v1.7.0

检查 Java 线程等待与 GC 停顿，定位 Maven 依赖并查看 JAR、WAR 的清单文件和资源。

- **入口** 代码与查询 → Java 线程栈分析、GC 停顿时间线、JAR 内容检查、Maven 依赖来源
- **输入** 线程转储、GC 日志、Maven 依赖树文本，或一个不超过 128 MiB 的 JAR、WAR 或 ZIP 文件。
- **结果** 同栈线程和持锁关系、停顿分位数、依赖路径、清单与重名资源。可导出 CSV，不启动 JVM。
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install java-diagnostics` · [java-diagnostics-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/java-diagnostics-1.7.0.devkit-plugin)

#### 错误日志模式对比 · v1.2.0

对照两份日志的错误模式与行号，折叠堆栈并遮盖常见凭据。仅按所选项归一化，不推断单位时间变化。

- **入口** 错误日志模式对比
- **输入** 发布前日志
- **结果** 新增、消失、增减模式及脱敏样例
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install log-patterns` · [log-patterns-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/log-patterns-1.2.0.devkit-plugin)

#### Quartz 日程预演 · v1.1.1

按 Quartz Java 2.x 的六段或七段语法预演未来时间，支持问号、L、W 与 #。仅计算，不创建任务。

- **入口** Quartz 日程预演
- **输入** Quartz 表达式
- **结果** 时间、偏移与命中原因
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install quartz-preview` · [quartz-preview-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/quartz-preview-1.1.1.devkit-plugin)

#### 专业 SQL 分析 · v1.6.1

还原 MyBatis 查询、分析 PostgreSQL 和 MySQL 计划、转换 SQL 方言并评估 DDL 风险。全程离线，不连接数据库。

- **入口** 代码与查询 → MyBatis 日志还原 SQL、PostgreSQL 执行计划、多数据库 SQL 方言转换、DDL 变更风险与锁表评估
- **输入** MyBatis 预编译日志、EXPLAIN JSON 或 SQL 语句。评估 DDL 时可补充原表结构。
- **结果** 还原或转换后的 SQL、执行计划树、变更风险报告或回滚草案。生成的语句需人工复核。
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install sql-analysis` · [sql-analysis-1.6.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/sql-analysis-1.6.1.devkit-plugin)

#### Jaeger 调用链查看 · v1.2.0

读取 Jaeger JSON，以微秒还原服务与 Span。自身耗时扣除子区间并集。缺失父节点或时钟异常会单列提示。

- **入口** Jaeger 调用链查看
- **输入** Jaeger JSON 导出文件
- **结果** 服务时间轴与 Span 明细
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install trace-view` · [trace-view-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/trace-view-1.2.0.devkit-plugin)

<a name="category-task.verify"></a>

### 测试与验证

#### 多机基线 · v1.6.0

比较已授权主机的配置快照和基线变化。

- **入口** 多机基线
- **输入** 主机清单和基线快照
- **结果** 差异明细和导出报告
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install fleet-radar` · [fleet-radar-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/fleet-radar-1.6.0.devkit-plugin)

#### GraphQL 查询离线校验 · v1.1.1

本地检查 GraphQL 语法、SDL、字段、变量和片段。未提供 SDL 时只检查语法。不会发送请求或执行查询。

- **入口** GraphQL 查询离线校验
- **输入** GraphQL 操作文档
- **结果** 语法与类型诊断
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install graphql-check` · [graphql-check-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/graphql-check-1.1.1.devkit-plugin)

#### OpenAPI 规范检查 · v1.1.1

检查单份 OpenAPI 3.0 或 3.1 JSON / YAML 的路径参数、重复操作 ID、响应说明和本地引用。只读且不下载外部引用。

- **入口** OpenAPI 规范检查
- **输入** OpenAPI 文档
- **结果** 按规则、行号、JSON 指针列出的诊断
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install openapi-check` · [openapi-check-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/openapi-check-1.1.1.devkit-plugin)

#### Protobuf · v1.7.0

比较两版 Protobuf 消息字段的兼容性，按本地消息定义在 JSON 与 Base64 之间编解码。

- **入口** 代码与查询 → Protobuf 字段兼容性
- **输入** 比较时提供两版 .proto。编解码时提供自包含的 .proto 或含依赖的 Base64 FileDescriptorSet，填写消息全名与 JSON / Base64 数据。
- **结果** 查看字段编号、类型、保留区间的兼容性报告，或复制编码后的 Base64、解码后的 JSON。
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install protobuf` · [protobuf-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/protobuf-1.7.0.devkit-plugin)

#### 网络协议调试 · v1.8.0

在授权的会话中调试网络协议和本机串口。桌面 MQTT 3.1.1 支持 TLS、指定主题和手动发布。

- **入口** 网络协议调试
- **输入** 连接设置与测试消息
- **结果** 连接状态及收发记录
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install protocol-lab` · [protocol-lab-1.8.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/protocol-lab-1.8.0.devkit-plugin)

#### HTTP 代理与故障注入 · v1.6.0

管理已授权的本地调试代理，查看请求记录和模拟规则。接口模拟服务可编辑时，可将响应转存为 Mock。

- **入口** HTTP 代理与故障注入
- **输入** 代理配置与测试规则
- **结果** 会话记录、规则状态与 HAR 导出
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install traffic-proxy` · [traffic-proxy-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/traffic-proxy-1.6.0.devkit-plugin)

#### XML 与本地 XSD 校验 · v1.2.0

用自包含 XSD 1.0 校验 XML。禁用 DTD、外部引用与 XInclude，报告保留前 80 项诊断。

- **入口** XML 与本地 XSD 校验
- **输入** XML 文档
- **结果** Schema 编译错误或文档校验结果
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install xsd-check` · [xsd-check-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/xsd-check-1.2.0.devkit-plugin)

<a name="category-task.connect"></a>

### 连接与传输

#### FTP 与 FTPS · v1.6.0

使用文件面板管理 FTP 和 FTPS 传输，保留独立的 SFTP 入口。

- **入口** 主机清单 → FTP / FTPS
- **输入** 主机、证书设置与文件
- **结果** 目录与传输结果
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install file-transfer` · [file-transfer-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/file-transfer-1.6.0.devkit-plugin)

#### 跨网隧道 · v1.6.0

查看和管理已授权的转发任务与网关状态。

- **入口** 跨网隧道
- **输入** 已授权的主机和转发配置
- **结果** 任务状态、连接记录与停止结果
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install relay` · [relay-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/relay-1.6.0.devkit-plugin)

#### VNC 与 RDP 远程桌面 · v1.7.1

在独立会话中使用 VNC 或网页 RDP。网页支持手动传递文本和下载画面 PNG，桌面 RDP 使用系统客户端。

- **入口** 主机清单 → 远程桌面
- **输入** 主机清单中的 VNC 或 RDP 连接
- **结果** 独立会话和连接状态
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install remote-desktop` · [remote-desktop-1.7.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-53f6ae99e815/remote-desktop-1.7.1.devkit-plugin)

#### Telnet 终端 · v1.4.2

Telnet 使用明文传输。仅在可信网络中打开独立终端，断开后释放会话。

- **入口** 主机清单 → Telnet
- **输入** 已保存的 Telnet 连接
- **结果** 终端输出与连接状态
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install telnet` · [telnet-1.4.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/telnet-1.4.2.devkit-plugin)

<a name="category-task.manage"></a>

### 组织与协作

#### 发布单 · v1.6.0

按版本提交发布单，由另一人独立核准或退回，保留修订、发布与回退记录。

- **入口** 发布单
- **输入** 发布内容和回退方案
- **结果** 发布记录和审批轨迹
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install audit-release` · [audit-release-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/audit-release-1.6.0.devkit-plugin)

#### 数据库与缓存 · v1.9.0

浏览表结构、查询数据或查看缓存，写入需单独授权和确认。

- **入口** 数据库与缓存
- **输入** 连接设置、查询或缓存键
- **结果** 可分页查看与导出的查询结果
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install db-workbench` · [db-workbench-1.9.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-a0eefd8e6f83/db-workbench-1.9.0.devkit-plugin)

#### 团队知识库与开发文档 · v1.8.0

在独立的两个栏目中编写、搜索和恢复文档，可选挂载 Linux 命令手册。

- **入口** 团队知识库 / 开发文档
- **输入** Markdown、附件、项目引用或修订记录
- **结果** 可按权限共享的文章、目录与历史版本
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install documents` · [documents-1.8.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/documents-1.8.0.devkit-plugin)

#### Git 仓库管理 · v1.7.1

查看分支历史与差异，按授权管理仓库和评审变更。

- **入口** Git 仓库管理
- **输入** 授权仓库、分支与提交
- **结果** 提交图、差异预览和操作记录
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install git` · [git-1.7.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-247727b77a0b/git-1.7.1.devkit-plugin)

#### Git 远端仓库统一修改 · v1.5.1

扫描授权目录内的 Git 仓库，预览并修改远端名称和地址，支持保存规则和按批撤销。

- **入口** 共享栏目 → Git 远端仓库统一修改
- **输入** 项目目录、远端名称或地址替换规则
- **结果** 逐远端预览、修改结果和可撤销的历史记录
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install git-remote-batch` · [git-remote-batch-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-247727b77a0b/git-remote-batch-1.5.1.devkit-plugin)

#### 待办清单 · v1.5.0

记录任务、子任务和重复事项，按权限与浏览器访客共同维护清单。

- **入口** 待办清单，在提供共享服务的主机上安装
- **输入** 任务文本、清单文件、完成状态
- **结果** 可编辑、归档和导出的清单
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install project-todos` · [project-todos-1.5.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/project-todos-1.5.0.devkit-plugin)

#### 文件批量改名 · v1.4.1

可粘贴文件名预演替换与编号。桌面端或具备改名权限的完整远程管理员可选择主机目录，预演后逐项改名并按回执撤回。

- **入口** 文件批量改名预演、本机文件批量改名（桌面或完整远程管理）
- **输入** 每行一个文件名，或选择主机上的一个目录
- **结果** 改名预演、冲突提示和本机操作回执
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install rename-preview` · [rename-preview-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-247727b77a0b/rename-preview-1.4.1.devkit-plugin)

#### 白板 · v1.5.1

在截图上共同标注、保存和导出画布。

- **入口** 白板
- **输入** 截图、文字与标注
- **结果** 共享画布及导出图片
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install whiteboard` · [whiteboard-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/whiteboard-1.5.1.devkit-plugin)

<a name="category-task.run"></a>

### 执行与自动化

#### 容器与 Compose · v1.6.0

查看授权主机的容器状态、日志和 Compose 项目。

- **入口** 容器与 Compose
- **输入** 主机、容器或 Compose 文件
- **结果** 运行状态、日志和控制结果
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install containers` · [containers-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-a0eefd8e6f83/containers-1.6.0.devkit-plugin)

#### 定时任务 · v1.9.0

管理计划和执行记录。停用插件会暂停调度，重新启用后从下个计划时间继续。

- **入口** 定时任务
- **输入** 任务、时区和执行计划
- **结果** 下次执行时间及日志
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install cron-jobs` · [cron-jobs-1.9.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-a0eefd8e6f83/cron-jobs-1.9.0.devkit-plugin)

#### 运维脚本库 · v1.6.2

维护脚本和运行参数，按主机授权执行并查看审计结果。

- **入口** 运维脚本库
- **输入** 脚本、参数和目标主机
- **结果** 运行输出、取消状态和历史记录
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install runbooks` · [runbooks-1.6.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-53f6ae99e815/runbooks-1.6.2.devkit-plugin)

<a name="category-task.protect"></a>

### 保护与恢复

#### 环境密钥 · v1.6.1

按授权管理环境变量及版本，主机保留密钥保护和查看权限检查。

- **入口** 环境密钥
- **输入** 环境、变量和版本
- **结果** 脱敏列表和授权后的详情
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install env-vault` · [env-vault-1.6.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/env-vault-1.6.1.devkit-plugin)

## 界面与体验

<a name="category-experience.theme"></a>

### 外观主题

#### 新野兽派 · v1.1.2

粗墨边框、实色位移阴影与明快撞色

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「新野兽派」。
- **结果** 粗墨边框、实色位移阴影与明快撞色
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install theme-brutalist` · [theme-brutalist-1.1.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-brutalist-1.1.2.devkit-plugin)

#### 赛博终端 · v1.1.3

细网格底纹、青碧荧光与利落工程边角

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「赛博终端」。
- **结果** 细网格底纹、青碧荧光与利落工程边角
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install theme-cyber` · [theme-cyber-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-cyber-1.1.3.devkit-plugin)

#### 编辑杂志 · v1.1.3

温润书纸、酒红点缀与衬线排版

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「编辑杂志」。
- **结果** 温润书纸、酒红点缀与衬线排版
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install theme-editorial` · [theme-editorial-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-editorial-1.1.3.devkit-plugin)

#### macOS 毛玻璃 · v1.1.3

冰川冷灰、通透毛玻璃与高光折边

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「macOS 毛玻璃」。
- **结果** 冰川冷灰、通透毛玻璃与高光折边
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install theme-glass` · [theme-glass-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-glass-1.1.3.devkit-plugin)

#### 现代渐变 · v1.1.3

紫青弥散画布、通透面板与流光按钮

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「现代渐变」。
- **结果** 紫青弥散画布、通透面板与流光按钮
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install theme-gradient` · [theme-gradient-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-gradient-1.1.3.devkit-plugin)

#### 极简扁平 · v1.1.3

纯粹黑白灰、零阴影与利落边线

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「极简扁平」。
- **结果** 纯粹黑白灰、零阴影与利落边线
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install theme-minimal` · [theme-minimal-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-minimal-1.1.3.devkit-plugin)

#### 北欧极光 · v1.1.3

极地雪灰与峡湾青蓝，冷静护眼层次

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「北欧极光」。
- **结果** 极地雪灰与峡湾青蓝，冷静护眼层次
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install theme-nord` · [theme-nord-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-nord-1.1.3.devkit-plugin)

#### 自然有机 · v1.1.3

暖米林纸、森林青绿与舒缓大圆角

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「自然有机」。
- **结果** 暖米林纸、森林青绿与舒缓大圆角
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install theme-organic` · [theme-organic-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-organic-1.1.3.devkit-plugin)

#### 复古怀旧 · v1.1.3

奶油纸纹、铜橙浮雕影与经典衬线

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「复古怀旧」。
- **结果** 奶油纸纹、铜橙浮雕影与经典衬线
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install theme-retro` · [theme-retro-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-retro-1.1.3.devkit-plugin)

#### 柔和界面 · v1.1.3

低饱和藕紫、圆润浮岛与柔弹光影

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「柔和界面」。
- **结果** 低饱和藕紫、圆润浮岛与柔弹光影
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install theme-soft` · [theme-soft-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-soft-1.1.3.devkit-plugin)

#### 落日余晖 · v1.1.3

暖杏暮色底、珊瑚橙红与柔和晚霞光晕

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「落日余晖」。
- **结果** 暖杏暮色底、珊瑚橙红与柔和晚霞光晕
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install theme-sunset` · [theme-sunset-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-sunset-1.1.3.devkit-plugin)

<a name="category-experience.layout"></a>

### 界面与布局

#### 强调色卡片 · v1.0.2

用起始侧色条标出当前工具。卡片和列表独立显示键盘焦点。

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「强调色卡片」。
- **结果** 用起始侧色条标出当前工具。卡片和列表独立显示键盘焦点。
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install ui-accent-card` · [ui-accent-card-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-accent-card-1.0.2.devkit-plugin)

#### 收藏快捷入口 · v1.0.2

授权后显示最多六个可用收藏。停用工具会保留收藏，关闭组件撤销授权。

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「收藏快捷入口」。
- **结果** 授权后显示最多六个可用收藏。停用工具会保留收藏，关闭组件撤销授权。
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install ui-favorites-widget` · [ui-favorites-widget-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-favorites-widget-1.0.2.devkit-plugin)

#### 最近使用 · v1.0.2

授权后仅显示最近打开或恢复的四个工具入口，不读取输入。

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「最近使用」。
- **结果** 授权后仅显示最近打开或恢复的四个工具入口，不读取输入。
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install ui-recent-widget` · [ui-recent-widget-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-recent-widget-1.0.2.devkit-plugin)

#### 右侧工作台 · v1.0.2

导航和窄窗抽屉靠右。可用键盘在导航与正文间跳转。

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「右侧工作台」。
- **结果** 导航和窄窗抽屉靠右。可用键盘在导航与正文间跳转。
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install ui-right-frame` · [ui-right-frame-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-right-frame-1.0.2.devkit-plugin)

#### 宽松导航 · v1.0.2

加大分类和工具行距，侧栏宽度与位置保持不变。

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「宽松导航」。
- **结果** 加大分类和工具行距，侧栏宽度与位置保持不变。
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install ui-roomy-navigation` · [ui-roomy-navigation-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-roomy-navigation-1.0.2.devkit-plugin)

#### 紧凑导航 · v1.0.2

收紧分类和工具行距，左右位置由主框架决定。

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「紧凑导航」。
- **结果** 收紧分类和工具行距，左右位置由主框架决定。
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install ui-side-navigation` · [ui-side-navigation-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-side-navigation-1.0.2.devkit-plugin)

#### 纵向总览 · v1.0.2

常用工具与共享栏目上下排列，可用键盘在两组间跳转。

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「纵向总览」。
- **结果** 常用工具与共享栏目上下排列，可用键盘在两组间跳转。
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install ui-stack-overview` · [ui-stack-overview-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-stack-overview-1.0.2.devkit-plugin)

#### 标签计数 · v1.0.2

底栏分列工具任务和共享栏目总数。点按计数可定位当前标签。

- **入口** 偏好设置 → 外观
- **输入** 安装后在本机选择「标签计数」。
- **结果** 底栏分列工具任务和共享栏目总数。点按计数可定位当前标签。
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install ui-tab-counter` · [ui-tab-counter-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-tab-counter-1.0.2.devkit-plugin)

<a name="category-experience.interaction"></a>

### 交互与辅助

#### 离线智能搜索 · v1.9.1

在设备上理解中文问句，补充关键词未匹配到的操作。普通搜索无需安装。

- **入口** 总览、工具库、全局搜索
- **输入** 想做的事情，例如“想让手机收到电脑里的这份文件”
- **结果** 匹配的工具或共享操作
- **兼容性** 插件接口 2 · 通用包，适用于全部桌面平台
- `devkit plugin install task-search` · [task-search-1.9.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-247727b77a0b/task-search-1.9.1.devkit-plugin)

#### 高级终端 · v1.7.0

按 Enter 或 Shift+Enter 在当前会话的匹配行之间移动，按 Esc 关闭查找。可单独另存当前缓冲区。

- **入口** 主机清单 → 终端 → 高级终端
- **输入** 当前终端的滚动缓冲区及查找内容
- **结果** 匹配行及可另存为的文本
- **兼容性** 插件接口 4 · 通用包，适用于全部桌面平台
- `devkit plugin install terminal-tools` · [terminal-tools-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/terminal-tools-1.7.0.devkit-plugin)

## 基础支持

<a name="category-support.runtime"></a>

### 运行时与驱动

#### 串口驱动 · v1.5.0

为终端和协议调试启用串口，按主机平台安装。

- **入口** 主机清单 / 网络协议调试 → 串口
- **输入** 串口设备与通信参数
- **结果** 设备列表、串口会话及收发记录
- **兼容性** 插件接口 4 · 按运行主机选择
- Windows x64 · `devkit plugin install serial-driver-win32-x64` · [serial-driver-win32-x64-1.5.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/serial-driver-win32-x64-1.5.0.devkit-plugin)
- Linux x64 · `devkit plugin install serial-driver-linux-x64` · [serial-driver-linux-x64-1.5.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/serial-driver-linux-x64-1.5.0.devkit-plugin)
- Linux ARM64 · `devkit plugin install serial-driver-linux-arm64` · [serial-driver-linux-arm64-1.5.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/serial-driver-linux-arm64-1.5.0.devkit-plugin)
- macOS Apple Silicon · `devkit plugin install serial-driver-darwin-arm64` · [serial-driver-darwin-arm64-1.5.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/serial-driver-darwin-arm64-1.5.0.devkit-plugin)

#### 远程托管运行时 · v1.4.1

首次托管优先复用目标机已部署的便携版本或现有 Node.js 24+，仅缺少时部署匹配的 Windows x64、Linux x64 或 Linux ARM64 运行时。macOS 目标机需自备 Node.js 24+。

- **入口** 远程主机 → 远程托管
- **输入** SSH 目标机与托管配置
- **结果** 供远程托管服务使用的 Node.js 24 运行环境
- **兼容性** 插件接口 1 · 按远程目标机选择
- Windows x64 · `devkit plugin install ssh-node-win32-x64` · [ssh-node-win32-x64-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ssh-node-win32-x64-1.4.1.devkit-plugin)
- Linux x64 · `devkit plugin install ssh-node-linux-x64` · [ssh-node-linux-x64-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ssh-node-linux-x64-1.4.1.devkit-plugin)
- Linux ARM64 · `devkit plugin install ssh-node-linux-arm64` · [ssh-node-linux-arm64-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ssh-node-linux-arm64-1.4.1.devkit-plugin)
