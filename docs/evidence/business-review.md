# M07 · 38 个业务插件逐项核验

**[D41 复核](frozen-d41/README.md)**　D41 重新核对 38 个插件双端生命周期。Git 首次配色失败、手册焦点失败修正后分别在 git40c.log 与 manual40b.log 复跑通过。Windows AVIF 提示已实测。驱动和运行时补测见[串口](serial-loopback.md)和[SSH](runtime-probe.md)。下文保留原轮次结论。

2026-12-13，Windows x64、Node 24.14.1。以 [V3.1 附录 A](../architecture-v3.1.md) 为索引，核对[冻结主程序及哈希](frozen-d38/README.md)、[桌面记录](frozen-d38/desktop.json)、[独立服务记录](frozen-d38/service.json)与[分类映射](frozen-d38/catalog.json)。D38 采用主程序 017661b 和插件 2e26d8a。后续联调脚本额外覆盖权限与布局，不能计作冻结测试。

## 逐项判定方法

- **包与帮助**　[业务回归](../../tests/business-review-host.test.tsx) 38 项通过，43 个业务包分别读取实际文件核对 SHA-256 和权限声明，按逻辑插件检查名称、简介、入口、输入、输出的中英文 10 个字段。链接指向对应清单。字段齐全不能证明所有端的帮助内容完整。
- **搜索**　30 个插件共 44 个工具或栏目入口。每个插件单独注册、移除、重新注册，未载入智能搜索，分别检查名称查找及入口是否存在。表内“项名称”均实测通过。额外 8 项列出所依赖的入口、能力或[匹配用例](../../tests/active-catalog-host.test.tsx)。SSH 运行时按目标机选择，不提供本机搜索菜单。另见[典型输入](../overview-matching.md)。
- **双端生命周期**　38 行逐项核对成功。桌面与独立服务矩阵相同，各行安装原包、升级临时包、停用、重启用、回滚并卸载，当前构建对应的 38 个原包摘要与 D38 实测相同。P37 实测 Windows 宿主包，P38 实测 Windows 目标包，另外 5 包做构建与契约核对。批量升级只变更临时包内版本，功能变更验证单列。
- **业务和授权**　表中按原始清单列出声明或继承的授权，18 个包声明私有服务。记录的是本轮及先前通过的具体验证，不能据此推断所有权限组合均已验证。共享读写实测见[访客回归](portal-routes.md)，每份清单的操作授权名称、风险与适用范围以原文为准。下表的原始测试源可复跑，执行批次见表后记录。
- **状态建议**　38 项的包、双语字段及双端生命周期均通过。逐项业务总状态仍建议待验收，待按各行覆盖和第九章核对专属代码归属、异常路径与多端差异。额外设备或环境限制单独列明。

| 编号 | 清单 | 入口 | 检索与选择 | 执行与权限 | 已验证业务及用例 | 范围和限制 |
| --- | --- | --- | --- | --- | --- | --- |
| P01 | [task-search](../../plugins/task-search/plugin.json) | task-search-v1 | 搜索提供者 | 客户端 · 无独立授权 | [智能搜索 62 个问题，命中 50、正确放弃 12。另测禁用和恢复](desktop-34.md) | 不适用独立业务页，检索模型与输入集见搜索测试 |
| P02 | [code-format](../../plugins/code-format/plugin.json) | code-format | 1 项名称 | 客户端 · 无独立授权 | [五种格式化模式、撤销、复制、导出、转发](client-registration.txt) | 跨工具转发依赖目标启用 |
| P03 | [frontend-performance](../../plugins/frontend-performance/plugin.json) | source-map、cpu-profile、bundle-size | 3 项名称 | 客户端 · 无独立授权 | [Source Map、CPU 火焰图、体积报告示例及两档宽度](reports.txt) | 未测大型真实构建的性能上限 |
| P04 | [git](../../plugins/git/plugin.json) | git | 1 项名称 | 服务 · edit、sync | [真实本地仓库的部分暂存、提交、分支和上游，另验布局](../../tests/services/git-workflows.check.mjs) | 未连接公网代码托管服务 |
| P05 | [java-diagnostics](../../plugins/java-diagnostics/plugin.json) | thread-dump、gc-pauses、jar-inspect、maven-path | 4 项名称 | 客户端 · 无独立授权 | [线程栈、GC 停顿、JAR、Maven 四项示例](reports.txt) | 未测多 GB 堆栈 |
| P06 | [project-archive](../../plugins/project-archive/plugin.json) | project-archive | 1 项名称 | 服务 · create、download | [实际项目压缩与下载，拒绝越权及跨用户删除，撤权与再授权](frozen-d38/README.md) | 删除权限使用 9.0.0 隔离包 |
| P07 | [protobuf](../../plugins/protobuf/plugin.json) | proto-diff | 1 项名称 | 客户端 · 无独立授权 | [Protobuf 字段差异与兼容性报告、布局](reports.txt) | 见示例范围 |
| P08 | [excel](../../plugins/excel/plugin.json) | excel-inspect | 1 项名称 | 客户端 · 无独立授权 | [Excel 文件、工作表切换和结果](client-registration.txt) | 未测 Office 原生应用 |
| P09 | [geography](../../plugins/geography/plugin.json) | geo-coordinates、coord-convert、geojson-map | 3 项名称 | 客户端 · 无独立授权 | [离线坐标分析、转换与地图渲染](reports.txt) | 未使用在线地图 |
| P10 | [mock-data](../../plugins/mock-data/plugin.json) | mock-data、mock | 2 项名称 | 服务 · edit | [桌面 10→7 条、独立服务输出与工作区读写授权](frozen-d38/README.md) | 条数变更使用 9.0.0 隔离包 |
| P11 | [parquet](../../plugins/parquet/plugin.json) | parquet-view | 1 项名称 | 客户端 · 无独立授权 | [Parquet 文件、列筛选及窄屏](client-registration.txt) | 未测超大文件 |
| P12 | [db-workbench](../../plugins/db-workbench/plugin.json) | db-workbench | 1 项名称 | 服务 · edit、query、write | [SQLite 只读、Redis 首末项、服务集成和读屏](desktop-34.md) | 真实 PostgreSQL、MySQL、Redis 见 CI |
| P13 | [sql-analysis](../../plugins/sql-analysis/plugin.json) | mybatis-sql、pg-plan、sql-dialect、ddl-impact | 4 项名称 | 客户端 · 无独立授权 | [日志转 SQL、执行计划、方言转换、DDL 分析](reports.txt) | 未在生产库执行 |
| P14 | [sqlite-viewer](../../plugins/sqlite-viewer/plugin.json) | sqlite-inspect | 1 项名称 | 客户端 · 无独立授权 | [SQLite 只读离线查看、虚拟列、CSV](client-registration.txt) | 未写入源库 |
| P15 | [font-inspector](../../plugins/font-inspector/plugin.json) | font-inspect | 1 项名称 | 客户端 · 无独立授权 | [Arial 文件解析及样字渲染](client-registration.txt) | 其他操作系统的本机字体未逐个核验 |
| P16 | [image-tools](../../plugins/image-tools/plugin.json) | image-compress、pixel-diff、favicon-kit | 3 项名称 | 客户端 · 无独立授权 | [WebP→PNG 实际导出，另测像素差异和站点图标](frozen-d38/README.md) | 格式变更使用 9.0.0 隔离包，部分平台不支持格式的提示仍待复核 |
| P17 | [mermaid](../../plugins/mermaid/plugin.json) | mermaid-diagram | 1 项名称 | 客户端 · 无独立授权 | [离线绘图、缩放、资源加载和禁用后恢复](desktop-34.md) | 仅验证允许的本地资源 |
| P18 | [svg-optimizer](../../plugins/svg-optimizer/plugin.json) | svg-optimize | 1 项名称 | 客户端 · 无独立授权 | [SVG 优化示例及两档宽度](reports.txt) | 未测大型素材库 |
| P19 | [documents](../../plugins/documents/plugin.json) | knowledge、dev-docs | 2 项名称 | 服务 · edit | [知识库双端编辑、版本冲突保留副本、只读、24 种焦点配色](../../scripts/desktop/knowledge-smoke.cjs) | 网页为本机隔离访客 |
| P20 | [linux-manual](../../plugins/linux-manual/plugin.json) | linux-manual | df -h | 资源 · 继承文档访问 | [23 章手册、目录及全文查找、停用后保留个人文档、恢复和只读](../../scripts/desktop/development-docs-smoke.cjs) | 依赖文档入口，单装手册不提供编辑器 |
| P21 | [project-todos](../../plugins/project-todos/plugin.json) | project-todos | 1 项名称 | 服务 · edit | [待办迁移后重新打开、双端授权与布局](service-tests.md) | 未测多人同时编辑上限 |
| P22 | [whiteboard](../../plugins/whiteboard/plugin.json) | whiteboard | 1 项名称 | 服务 · edit | [80 张画板末项可见、双会话批注与授权](desktop-34.md) | 未测大规模并发 |
| P23 | [file-transfer](../../plugins/file-transfer/plugin.json) | ftp | FTP 文件传输 | 客户端 · terminal、files | [FTP 列表、上传下载、重名拒绝及连接租约](driver-verification.md) | 本地测试服务 |
| P24 | [protocol-lab](../../plugins/protocol-lab/plugin.json) | protocol-lab | 1 项名称 | 服务 · edit、connect | [TCP 应答、Modbus 解码、断连释放与重连](../../tests/services/creative-workspaces.check.mjs) | 未接真实串口 |
| P25 | [relay](../../plugins/relay/plugin.json) | relay | 1 项名称 | 服务 · edit、control | [隧道状态、路由恢复与回滚。Windows 及 Linux 路由 CI](service-tests.md) | Windows 本机跳过两项 Linux 专用用例，macOS 网络部分为模拟 |
| P26 | [remote-desktop](../../plugins/remote-desktop/plugin.json) | vnc、rdp | VNC 远程桌面 | 服务 · rdp | [VNC 登录、重连、只读，网页网关剪贴板与文件往返](driver-verification.md) | 模拟网关，未用系统 RDP 客户端 |
| P27 | [telnet](../../plugins/telnet/plugin.json) | telnet | Telnet 终端 | 客户端 · terminal | [Telnet 协商与换行、会话占用、停用与切换](driver-verification.md) | 本地测试服务 |
| P28 | [traffic-proxy](../../plugins/traffic-proxy/plugin.json) | traffic-proxy | 1 项名称 | 服务 · edit、control | [真实本机 HTTP 转发、故障模拟、HAR、长连接与释放](../../tests/services/creative-workspaces.check.mjs) | 未向外部系统发流量 |
| P29 | [audit-release](../../plugins/audit-release/plugin.json) | audit-release | 1 项名称 | 服务 · edit | [发布单登记与审计回归，访客权限](../../tests/services/ops-workspaces.check.mjs) | 未执行正式发布 |
| P30 | [containers](../../plugins/containers/plugin.json) | containers | 1 项名称 | 服务 · edit、control | [Compose 注册、备份、表单错误读屏、容器 CI](service-tests.md) | 本机未操作用户容器 |
| P31 | [cron-jobs](../../plugins/cron-jobs/plugin.json) | cron-jobs | 1 项名称 | 服务 · edit、control | [Cron 预览、命令执行、任务租约、重试与访客撤权](../../tests/services/workspace-lease.check.mjs) | 本地隔离任务 |
| P32 | [incident-blackbox](../../plugins/incident-blackbox/plugin.json) | incident-blackbox | 1 项名称 | 服务 · capture、edit | [脱敏快照、时间线、Markdown 导出及草稿恢复](../../tests/services/creative-workspaces.check.mjs) | 使用隔离输入 |
| P33 | [runbooks](../../plugins/runbooks/plugin.json) | runbooks | 1 项名称 | 服务 · edit、run | [脚本执行、权限边界与表单失败读屏](../../tests/services/ops-workspaces.check.mjs) | 未操作生产主机 |
| P34 | [terminal-tools](../../plugins/terminal-tools/plugin.json) | terminal-tools | 高级终端 | 界面扩展 · terminal | [Telnet 查找，停用保留会话与输出，重新挂载](../../scripts/session-smoke.cjs) | 依赖现有终端 |
| P35 | [env-vault](../../plugins/env-vault/plugin.json) | env-vault | 1 项名称 | 服务 · edit、reveal | [脱敏、显示、撤权清空、写入故障与版本检查](portal-routes.md) | 仅使用测试凭据 |
| P36 | [fleet-radar](../../plugins/fleet-radar/plugin.json) | fleet-radar | 1 项名称 | 服务 · edit、scan | [本机采样、离线导入、差异、历史快照和导出](../../tests/services/fleet-radar.check.mjs) | 未连接真实多机环境 |
| P37 | [serial-driver](../../plugins/serial-driver/plugin.json) | serial | 串口驱动 | 驱动 · 本机设备 | [驱动按宿主平台映射，设备不可用提示，停用后的路由](driver-verification.md) | 未接物理串口 |
| P38 | [ssh-node](../../plugins/ssh-node/plugin.json) | ssh-node-v1 | 目标机选择 | 运行时 · 目标机环境 | [目标平台选择、运行时归档和本机 SSH 恢复](lan-delivery.md) | 三种目标运行时未逐一远程部署 |

## 执行记录与复跑

在插件仓库中将 DEVKIT_HOST_REPO 指向宿主绝对路径。使用已有开发构建执行下列命令，专测无智能搜索的名称回归。

```sh
npx --no-install vitest run --config tests/host.vitest.mjs tests/business-review-host.test.tsx
```

- 本轮 business40.log 为 38/38，未跳过。先前 p39.log 的 Node 139 通过、2 项 Linux 专用例跳过，Vitest 103 通过，跨仓 445 + 15 项通过。新增 38 项不计入该批次。独立插件构建、SDK、签名验证及 Linux 专项 CI 另见[服务回归](service-tests.md)。
- suite29b.log 对应 npm run test:services 的 74 通过、2 项仅 Linux。包含 P04、P06、P12、P20、P24～P26、P28～P33、P35、P36 等服务场景。flow30.log 在 390 及 1340 像素检查 28 个栏目和 56 项既有记录读写及权限。记录仅说明当时的回归结果。
- Windows Electron 执行主程序的 node scripts/dev-regression.mjs。logs39b.log 的 logs 模式通过 1440 像素桌面与 390 像素网页焦点和并发草稿。manual39.log 验证 23 章手册与个人文档，按现行通用入口使用 suite development-docs-smoke 复跑。portal39d.log 的 portal 模式通过本机回环浏览器、隔离网关、文件收发、只读及断连检查，未跨外网或使用真实远端桌面。
- 新通用入口复验首轮 git40.log 的 Git 配色仅 2 组，预期 4 组。manual40.log 的手册阅读区焦点未到达标题。保留首次失败，两项后续复跑以台账为准。Windows 初次知识库网页仅有两种焦点配色，测试主题授权后复测 24 种。门户原文案和协议绑定不匹配、文件剪贴板写入失败，随后修复并通过。早期 macOS 连接时序和窄屏溢出记录见[服务](service-tests.md)及[驱动验证](driver-verification.md)。[四平台检查](https://github.com/suyh1/DevKit-Plugins/actions/runs/49121993137) 在 Windows x64、Linux x64、Linux ARM64、macOS ARM64 的托管运行器完成，业务 Electron 仅覆盖 P01、P02、P06、P10、P16、P17 六个代表插件。其他业务的四平台实测范围以[布局](desktop-34.md)、[共享及服务](service-tests.md)等专项记录为准。
- 本地日志位于 D:/myself-project/devkit-v31-backup-20261213。正式目录未发布。本次未验证线上 V2 更新。未在用户配置内安装程序，没有连接真实串口，未逐一部署三种 SSH 目标运行时。未据此认定所有 P 项或第九章通过。
