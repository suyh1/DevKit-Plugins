# D43 · 主程序边界复核

两条 npm 命令均以 **1** 退出，严格审计仍有命中。[原始输出](boundary-d43.txt)包括修复前后两轮和针对性测试。[复核明细](boundary-d43.json)保存逐行代码、哈希、旧位置、判断及补充扫描位置。本记录覆盖附录 D.6 的代码边界，独立构建、冻结后生命周期和各平台运行结果另行验收。

| 命令 | 修复前 | 修复后 | 说明 |
| --- | --- | --- | --- |
| `npm run audit:host` | 45 文件 183 处，退出 1 | 42 文件 180 处，退出 1 | package.json 已自带严格参数 |
| `npm run audit:host -- --strict` | 45 文件 183 处，退出 1 | 42 文件 180 处，退出 1 | 两次严格参数均保留 |
| `node scripts/check-host-coupling.mjs` | 新增 0，退出 0 | 新增 0，退出 0 | 只代表增量门禁 |

与[上轮逐文件清单](boundary-review.md)中宿主 `407df71a154557d26d0c92aaa6338604a9d09f99` 的 183 个匹配逐行比较。原始基线仍为 `887d50709b819dfda657c7c3218b58685c410fc2`。用文件路径、行首尾去空白后的源码及规则编码计算摘要并按出现次数配对，同一原文多次出现分别保留。原有 3 行已迁出或替换，其余 180 行中 25 行位置发生变化。保留 99 条历史设计和过程记录、4 条公共适配器声明和 77 条现行文档、测试及代码命中。四个声明在本轮两仓契约副本字节一致时才被原检查器标为公共声明。未改历史清单、增量基线和扫描规则。

## 复现与范围

在插件仓库设置 `DEVKIT_HOST_REPO` 为本轮主程序路径，执行上表三条命令，再运行 `node scripts/review-host-boundary.mjs`。补充脚本需要宿主保留上轮提交，用于还原原始行。两仓以当时工作区为准，JSON 中 hostHead 是扫描时 HEAD，包含尚未提交的改动时应比对 files 中的摘要。每份文本按 UTF-8 读取，CRLF 归一为 LF 后计算 SHA-256。补扫遍历 Git 已跟踪和非忽略新增文件，共 757 份文本。37 个带空字节的二进制文件仅列名，不参与文本查找。补扫包含 125 个标识、149 个双语名称、13 个权限名，以及复合拼写、操作名、反向导入、选择器与工作流变量，记录 1568 条行级上下文。补扫是人工复核索引，未参与任何门禁判定。

## 按第三章核查

| 类别 | 发现、修复与复查方法 |
| --- | --- |
| ① 注册 | 核查目录、激活注册、完整入口、类型、图标、导航及跨仓依赖。主程序的工具、栏目与协议映射来自已启用清单。商店按图标标记查找图形，例如 mock 表示大括号，未知标记使用通用图标。未用图标选择执行逻辑。主程序对另一仓的导入限开发联调与测试，生产模块无相邻仓源码依赖。 |
| ② 权限 | 故障、基线、代理、协议四个包的 41 个动作在包内声明。共享授权按实际会话和目标入口重新检查，排队写入与异步处理期间撤权有反例。移除原有统一 edit 断言和固定 sync 投影。审计动作翻译随提供方发布。协作、编辑预设只纳入签名 presets 声明且风险为 write 的插件权限，字段同名不自动授权。高风险权限不会随预设开启，风险缺失时批量授权和手动勾选均关闭。 |
| ③ 参数与界面 | 栏目组件接受当前入口授权映射，业务组件处理同步及业务参数。卡片的 recent 类同时用于收藏与最近记录，亮暗模式的 glass、soft 等字样分别检查为 CSS 变量、效果和通用样式。图像操作缺失时不提示固定工具名。 |
| ④ 结果 | 状态机工具可输出 Mermaid 文本，实际绘制由插件负责。Nginx 的 documents 是配置文件，颜色工具的 gradient 是色标，通用界面不加载同名业务模块。插件结果及示例检查入口移到插件的 desktop 目录。 |
| ⑤ 搜索 | 总览从实际目录读取搜索提供方名称，缺少提供方时仍可用文字或命令。工作流中的 evaluate-task-search 使用公共注册和外部测试用例，独立模式检查内置名称及无语义提供方的降级。catalog 中 excel、mock 等是内置 CSV、类型样例转换的搜索词。 |
| ⑥ 帮助 | HTTP 和监控手册移除对可选栏目的一键跳转承诺。待办语法与数据生成说明移入插件指南。现行双语 README 通过模板重新生成。旧设计和历史验收保留当时标识。noVNC、Guacamole、地理和示例数据组件的许可转到插件仓，原文件摘要在 licenses 字段，独立包再核对许可文本。 |
| ⑦ 服务与协议 | 原宿主固定采集指标和 SSH 侧脚本只供一个业务。现由该包内同一份源码构建本地采集器和私有远端成员，签名声明含成员摘要。宿主通用部署先核对提供方、版本、成员名、内容、会话和目标摘要。zipBindings 同时被两类独立服务调用。远程会话依照注册的协议能力展示，运行时按平台选择。 |
| 测试与工作流 | 业务专用测试模式和素材回归由插件 scripts/desktop 选择，主仓保留通用会话与测试桥。完整迁移原有断言，包括数据生成、知识库资源、格式化、待办与 Git 侧栏。release-integrity 的插件文件样本用于拒绝打包污染。协议端口、FTP、VNC、白板等剩余测试样本用于验证输入、权限和无提供方时的行为。无正式发布写操作。 |

## 可查证的修复回归

- 宿主 `node --test --test-name-pattern="SSH service modules|SSH discovers" server/lan-workspaces.check.mjs` 通过 2 项。虚构提供方在模拟 SSH 通道验证成员替换、越权、停用、撤权及篡改。仅为本地替身，未测试真实远程机器。
- 插件 `node --test tests/plugin-ownership.test.mjs` 通过 3 项。实际构建包成员，并在独立 Node 进程验证输出、摘要及敏感值遮蔽。联调 `node --test tests/services/creative-workspaces.check.mjs` 通过 9 项。
- 宿主 `node node_modules/vitest/vitest.mjs run src/Sharing.test.ts src/workspace-bindings.test.ts src/audit-labels.test.ts` 在预设名单移入签名前通过 8 项，`tsc -b` 退出 0。新增预设用例由完整宿主测试另计。开发过程中两条测试断言的属性链触发新增门禁，改为同时验证栏目启用状态和相同权限值的对象断言，保留同名高风险覆盖。
- `npm run docs:update` 与 `npm run docs:check` 均退出 0。首次文档测试没有找到 Python，跳过一项。设置可用的 `DEVKIT_PYTHON` 后 `npm run test:docs` 通过 8 项，无跳过。Electron 脚本迁移已通过语法检查，本表不将语法检查计为界面运行证据。

## 逐条理由

编号只用于对照上轮词法结果。文件按路径、行号排序。新旧行都列出，删去或替换的三条保留旧源码和理由。

| 序号 | 主程序文件 | 旧行 | 本轮行 | 触发项 | 判断依据 |
| --- | --- | --- | --- | --- | --- |
| 1 | `.planning/2026-12-07-audit-and-expansion/design-spec.md` | 24 | 24 | permission | 历史审查对定时任务修改启停状态提出的权限要求。 |
| 2 | `.planning/2026-12-07-audit-and-expansion/design-spec.md` | 67 | 67 | binding:ddl-impact | 旧扩展设计记录中的候选功能、术语或规划示例。 |
| 3 | `.planning/2026-12-07-audit-and-expansion/design-spec.md` | 101 | 101 | binding:traffic-proxy | 旧扩展设计记录中的候选功能、术语或规划示例。 |
| 4 | `.planning/2026-12-07-audit-and-expansion/design-spec.md` | 110 | 110 | binding:incident-blackbox | 旧扩展设计记录中的候选功能、术语或规划示例。 |
| 5 | `.planning/2026-12-07-audit-and-expansion/design-spec.md` | 119 | 119 | binding:protocol-lab | 旧扩展设计记录中的候选功能、术语或规划示例。 |
| 6 | `.planning/2026-12-07-audit-and-expansion/design-spec.md` | 129 | 129 | binding:fleet-radar | 旧扩展设计记录中的候选功能、术语或规划示例。 |
| 7 | `.planning/2026-12-07-audit-and-expansion/design-spec.md` | 151 | 151 | binding:traffic-proxy | 旧扩展设计记录中的候选功能、术语或规划示例。 |
| 8 | `.planning/2026-12-07-audit-and-expansion/design-spec.md` | 152 | 152 | binding:incident-blackbox | 旧扩展设计记录中的候选功能、术语或规划示例。 |
| 9 | `.planning/2026-12-07-audit-and-expansion/design-spec.md` | 153 | 153 | binding:protocol-lab | 旧扩展设计记录中的候选功能、术语或规划示例。 |
| 10 | `.planning/2026-12-07-audit-and-expansion/design-spec.md` | 154 | 154 | binding:fleet-radar | 旧扩展设计记录中的候选功能、术语或规划示例。 |
| 11 | `.planning/2026-12-07-audit-and-expansion/design-spec.md` | 166 | 166 | binding:sql-dialect | 旧扩展设计记录中的候选功能、术语或规划示例。 |
| 12 | `.planning/2026-12-07-audit-and-expansion/design-spec.md` | 178 | 178 | binding:traffic-proxy | 旧扩展设计记录中的候选功能、术语或规划示例。 |
| 13 | `.planning/2026-12-07-audit-and-expansion/progress.md` | 29 | 29 | binding:ddl-impact | 历史进度说明当时的 DDL 调整位置。 |
| 14 | `.planning/2026-12-07-audit-and-expansion/task_plan.md` | 40 | 40 | binding:ddl-impact | 旧开发任务及验收勾选记录，保留当时的名称。 |
| 15 | `.planning/2026-12-07-audit-and-expansion/task_plan.md` | 52 | 52 | binding:traffic-proxy | 旧开发任务及验收勾选记录，保留当时的名称。 |
| 16 | `.planning/2026-12-07-audit-and-expansion/task_plan.md` | 53 | 53 | binding:incident-blackbox | 旧开发任务及验收勾选记录，保留当时的名称。 |
| 17 | `.planning/2026-12-07-audit-and-expansion/task_plan.md` | 54 | 54 | binding:protocol-lab | 旧开发任务及验收勾选记录，保留当时的名称。 |
| 18 | `.planning/2026-12-07-audit-and-expansion/task_plan.md` | 55 | 55 | binding:fleet-radar | 旧开发任务及验收勾选记录，保留当时的名称。 |
| 19 | `.planning/2026-12-07-audit-and-expansion/task_plan.md` | 73 | 73 | binding:fleet-radar, binding:incident-blackbox, binding:protocol-lab, binding:traffic-proxy | 旧开发任务及验收勾选记录，保留当时的名称。 |
| 20 | `.planning/2026-12-07-audit-and-expansion/task_plan.md` | 76 | 76 | binding:sql-dialect | 旧开发任务及验收勾选记录，保留当时的名称。 |
| 21 | `docs/design/apple-design/tools.md` | 53 | 53 | binding:excel-inspect | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 22 | `docs/design/apple-design/tools.md` | 59 | 59 | binding:parquet-view | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 23 | `docs/design/apple-design/tools.md` | 71 | 71 | binding:sqlite-inspect | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 24 | `docs/design/apple-design/tools.md` | 119 | 119 | binding:mock-data | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 25 | `docs/design/apple-design/tools.md` | 151 | 151 | binding:mybatis-sql | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 26 | `docs/design/apple-design/tools.md` | 157 | 157 | binding:pg-plan | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 27 | `docs/design/apple-design/tools.md` | 163 | 163 | binding:maven-path | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 28 | `docs/design/apple-design/tools.md` | 193 | 193 | binding:proto-diff | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 29 | `docs/design/apple-design/tools.md` | 205 | 205 | binding:thread-dump | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 30 | `docs/design/apple-design/tools.md` | 211 | 211 | binding:gc-pauses | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 31 | `docs/design/apple-design/tools.md` | 217 | 217 | binding:source-map | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 32 | `docs/design/apple-design/tools.md` | 235 | 235 | binding:cpu-profile | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 33 | `docs/design/apple-design/tools.md` | 241 | 241 | binding:bundle-size | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 34 | `docs/design/apple-design/tools.md` | 259 | 259 | binding:jar-inspect | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 35 | `docs/design/apple-design/tools.md` | 265 | 265 | binding:sql-dialect | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 36 | `docs/design/apple-design/tools.md` | 289 | 289 | binding:code-format | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 37 | `docs/design/apple-design/tools.md` | 457 | 457 | binding:geojson-map | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 38 | `docs/design/apple-design/tools.md` | 463 | 463 | binding:coord-convert | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 39 | `docs/design/apple-design/tools.md` | 493 | 493 | binding:geo-coordinates | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 40 | `docs/design/apple-design/tools.md` | 575 | 575 | binding:svg-optimize | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 41 | `docs/design/apple-design/tools.md` | 587 | 587 | binding:mermaid-diagram | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 42 | `docs/design/apple-design/tools.md` | 593 | 593 | binding:pixel-diff | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 43 | `docs/design/apple-design/tools.md` | 599 | 599 | binding:image-compress | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 44 | `docs/design/apple-design/tools.md` | 605 | 605 | binding:favicon-kit | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 45 | `docs/design/apple-design/tools.md` | 611 | 611 | binding:font-inspect | 旧设计稿的独立工具章节标题，只作版本追溯。 |
| 46 | `docs/design/apple-design/verification.md` | 20 | 20 | binding:excel-inspect | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 47 | `docs/design/apple-design/verification.md` | 21 | 21 | binding:parquet-view | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 48 | `docs/design/apple-design/verification.md` | 23 | 23 | binding:sqlite-inspect | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 49 | `docs/design/apple-design/verification.md` | 31 | 31 | binding:mock-data | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 50 | `docs/design/apple-design/verification.md` | 36 | 36 | binding:mybatis-sql | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 51 | `docs/design/apple-design/verification.md` | 37 | 37 | binding:pg-plan | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 52 | `docs/design/apple-design/verification.md` | 38 | 38 | binding:maven-path | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 53 | `docs/design/apple-design/verification.md` | 43 | 43 | binding:proto-diff | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 54 | `docs/design/apple-design/verification.md` | 45 | 45 | binding:thread-dump | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 55 | `docs/design/apple-design/verification.md` | 46 | 46 | binding:gc-pauses | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 56 | `docs/design/apple-design/verification.md` | 47 | 47 | binding:source-map | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 57 | `docs/design/apple-design/verification.md` | 50 | 50 | binding:cpu-profile | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 58 | `docs/design/apple-design/verification.md` | 51 | 51 | binding:bundle-size | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 59 | `docs/design/apple-design/verification.md` | 54 | 54 | binding:jar-inspect | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 60 | `docs/design/apple-design/verification.md` | 55 | 55 | binding:sql-dialect | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 61 | `docs/design/apple-design/verification.md` | 59 | 59 | binding:code-format | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 62 | `docs/design/apple-design/verification.md` | 86 | 86 | binding:geojson-map | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 63 | `docs/design/apple-design/verification.md` | 87 | 87 | binding:coord-convert | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 64 | `docs/design/apple-design/verification.md` | 92 | 92 | binding:geo-coordinates | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 65 | `docs/design/apple-design/verification.md` | 105 | 105 | binding:svg-optimize | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 66 | `docs/design/apple-design/verification.md` | 107 | 107 | binding:mermaid-diagram | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 67 | `docs/design/apple-design/verification.md` | 108 | 108 | binding:pixel-diff | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 68 | `docs/design/apple-design/verification.md` | 109 | 109 | binding:image-compress | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 69 | `docs/design/apple-design/verification.md` | 110 | 110 | binding:favicon-kit | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 70 | `docs/design/apple-design/verification.md` | 111 | 111 | binding:font-inspect | 旧设计验证清单的检查对象和方法，未用于运行分派。 |
| 71 | `docs/design/apple-design/workspaces.md` | 30 | 30 | binding:env-vault | 旧设计稿的工作区章节标题，未用于栏目注册。 |
| 72 | `docs/design/apple-design/workspaces.md` | 37 | 37 | binding:project-todos | 旧设计稿的工作区章节标题，未用于栏目注册。 |
| 73 | `docs/design/apple-design/workspaces.md` | 44 | 44 | binding:audit-release | 旧设计稿的工作区章节标题，未用于栏目注册。 |
| 74 | `docs/design/apple-design/workspaces.md` | 76 | 76 | binding:db-workbench | 旧设计稿的工作区章节标题，未用于栏目注册。 |
| 75 | `docs/design/apple-design/workspaces.md` | 111 | 111 | binding:cron-jobs | 旧设计稿的工作区章节标题，未用于栏目注册。 |
| 76 | `docs/design/apple-design/workspaces.md` | 159 | 159 | binding:dev-docs | 旧设计稿的工作区章节标题，未用于栏目注册。 |
| 77 | `docs/design/workbench/page-index.md` | 18 | 18 | binding:excel-inspect | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 78 | `docs/design/workbench/page-index.md` | 19 | 19 | binding:parquet-view | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 79 | `docs/design/workbench/page-index.md` | 28 | 28 | binding:mock-data | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 80 | `docs/design/workbench/page-index.md` | 38 | 38 | binding:mybatis-sql | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 81 | `docs/design/workbench/page-index.md` | 39 | 39 | binding:pg-plan | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 82 | `docs/design/workbench/page-index.md` | 40 | 40 | binding:maven-path | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 83 | `docs/design/workbench/page-index.md` | 45 | 45 | binding:proto-diff | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 84 | `docs/design/workbench/page-index.md` | 47 | 47 | binding:thread-dump | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 85 | `docs/design/workbench/page-index.md` | 48 | 48 | binding:gc-pauses | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 86 | `docs/design/workbench/page-index.md` | 49 | 49 | binding:source-map | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 87 | `docs/design/workbench/page-index.md` | 52 | 52 | binding:cpu-profile | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 88 | `docs/design/workbench/page-index.md` | 53 | 53 | binding:bundle-size | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 89 | `docs/design/workbench/page-index.md` | 56 | 56 | binding:jar-inspect | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 90 | `docs/design/workbench/page-index.md` | 60 | 60 | binding:code-format | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 91 | `docs/design/workbench/page-index.md` | 97 | 97 | binding:geojson-map | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 92 | `docs/design/workbench/page-index.md` | 102 | 102 | binding:geo-coordinates | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 93 | `docs/design/workbench/page-index.md` | 122 | 122 | binding:svg-optimize | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 94 | `docs/design/workbench/page-index.md` | 124 | 124 | binding:mermaid-diagram | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 95 | `docs/design/workbench/page-index.md` | 125 | 125 | binding:pixel-diff | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 96 | `docs/design/workbench/page-index.md` | 126 | 126 | binding:image-compress | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 97 | `docs/design/workbench/page-index.md` | 127 | 127 | binding:favicon-kit | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 98 | `docs/design/workbench/page-index.md` | 149 | 149 | binding:project-todos | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 99 | `docs/design/workbench/page-index.md` | 202 | 202 | binding:remote-desktop | 旧工作台 PDF 页码索引，保留图稿与页面标识的对应关系。 |
| 100 | `docs/plugin-boundaries.md` | 14 | 14 | binding:tool-worker-v1, binding:workspace-ui-v1 | 正文列出可独立实现的文本工具和面板接口，只说明通用注册条件。 |
| 101 | `docs/plugin-development.md` | 57 | 59 | binding:tool-worker-v1, binding:workspace-ui-v1 | 联调说明用两个公开适配器讲解同一套注册机制和示例输入。 |
| 102 | `electron/inventory-navigation-smoke.cjs` | 186 | 186 | binding:documents | 大清单导航测试的 documents 是内置 Nginx 配置文件列表模拟响应。 |
| 103 | `electron/jar-sharing-smoke.cjs` | 67 | 67 | permission | 共享控制台冒烟测试启用的是内置应用服务运行管理权限。 |
| 104 | `electron/sharing-smoke.cjs` | 486 | 486 | permission | 项目共享冒烟测试撤销项目编辑，核对只读状态。 |
| 105 | `server/fleet-baseline.mjs` | 87 | 移出 | binding:git | 已迁出。原 Git 版本字段属于一整组固定软件清单。采集逻辑和对应远端程序现在一起随插件打包。 |
| 106 | `server/jar-console.check.mjs` | 39 | 39 | permission | 内置应用服务控制台单测显式开放输入和启停权限。 |
| 107 | `server/jar-sharing.check.mjs` | 56 | 56 | permission | 内置应用服务共享测试切换实例与配置编辑权限。 |
| 108 | `server/jar-sharing.check.mjs` | 72 | 72 | permission | 内置应用服务共享测试给两个访客建立运行控制场景。 |
| 109 | `server/lan-transports.mjs` | 70 | 70 | permission | 内置远程管理转发上游授予的编辑、运行和后端范围。 |
| 110 | `server/lan-transports.mjs` | 89 | 89 | permission | 远程共享连接读取当前内置模块的上游权限边界。 |
| 111 | `server/lan-workspaces.check.mjs` | 167 | 217 | permission | 远程应用服务单测配置内置运行权限。 |
| 112 | `server/lan-workspaces.mjs` | 23 | 24 | permission | 应用服务只读投影剥离环境变量及启动参数。 |
| 113 | `server/lan-workspaces.mjs` | 141 | 145 | permission | 局部代理请求取原权限与委托范围的交集。 |
| 114 | `server/lan-workspaces.mjs` | 146 | 150 | permission | 内置远程管理缓存键包含身份和权限，防止跨权限复用。 |
| 115 | `server/lan-workspaces.mjs` | 149 | 153 | permission | 本机实例组向前端返回本机的编辑与控制范围。 |
| 116 | `server/lan-workspaces.mjs` | 163 | 167 | permission | 远程实例组仅暴露两端均允许的编辑和控制。 |
| 117 | `server/lan-workspaces.mjs` | 489 | 482 | permission | 主机指纹显示由内置主机诊断、终端或档案管理权限决定。 |
| 118 | `server/managed-workspace.mjs` | 21 | 21 | permission | 内置管理器对已拥有编辑和运行权限的调用执行权限判断。 |
| 119 | `server/managed-workspace.mjs` | 25 | 25 | permission | 服务管理和 Nginx 的固定操作表按只读、编辑、运行分组。 |
| 120 | `server/managed-workspace.mjs` | 53 | 53 | permission | 将托管请求的运行和编辑权限收窄到远端限制。 |
| 121 | `server/managed-workspace.mjs` | 58 | 58 | permission | 将前一步已收窄的权限传给内置管理器。 |
| 122 | `server/monitor.check.mjs` | 178 | 178 | permission | 监控单测构造能编辑暂停中监控项的访问状态。 |
| 123 | `server/monitor.check.mjs` | 182 | 182 | permission | 监控单测授予启停权限后启用检测。 |
| 124 | `server/monitor.check.mjs` | 183 | 183 | permission | 监控单测撤销编辑，验证仍能检测且不能移除。 |
| 125 | `server/monitor.check.mjs` | 184 | 184 | permission | 监控单测保留编辑同时撤销运行控制以验证权限分离。 |
| 126 | `server/nginx-inspection.mjs` | 66 | 66 | binding:documents | Nginx 检查返回的 documents 是配置及 include 文件集合。 |
| 127 | `server/nginx-manager.mjs` | 422 | 422 | binding:documents | Nginx 内置动作 documents 获取所选实例配置。 |
| 128 | `server/ops-hub.mjs` | 158 | 158 | permission | 系统 Hosts 方案保存要求内置网络诊断的编辑权限。 |
| 129 | `server/ops-hub.mjs` | 176 | 176 | permission | 系统 Hosts 方案删除另行检查相同的编辑权限。 |
| 130 | `server/ops-hub.mjs` | 182 | 182 | permission | 应用系统 Hosts 变更要求内置运行控制权限。 |
| 131 | `server/ops-hub.mjs` | 206 | 206 | permission | 终止占用端口的进程要求内置运行控制权限。 |
| 132 | `server/plugin-services.mjs` | 233 | 移出 | permission | 已移除。跨入口写操作根据完整目标入口与声明的具体权限重新授权，已取消统一假定 edit 的逻辑。 |
| 133 | `server/project-host.mjs` | 365 | 372 | permission | collaboration 路由正则只接受内置 transfer，非只读操作校验快传编辑。 |
| 134 | `server/project-host.mjs` | 474 | 481 | permission | 项目中心共享判断当前操作者能否编辑项目。 |
| 135 | `server/shared-workspaces.mjs` | 70 | 70 | permission | 内置主机管理重置信任和确认新指纹前校验编辑。 |
| 136 | `server/shared-workspaces.mjs` | 108 | 108 | permission | 内置监控保存和删除校验编辑权限。 |
| 137 | `server/shared-workspaces.mjs` | 109 | 109 | permission | 内置监控立即检测、启停和写入已启用配置校验运行控制。 |
| 138 | `server/shared-workspaces.mjs` | 110 | 110 | permission | 删除已启用的监控项额外校验运行权限。 |
| 139 | `server/shared-workspaces.mjs` | 111 | 111 | permission | 监控请求携带项目、服务及关联目标的实际授权。 |
| 140 | `server/shared-workspaces.mjs` | 151 | 151 | permission | 内置 HTTP 接口库的保存和恢复要求编辑权限。 |
| 141 | `server/shared-workspaces.mjs` | 158 | 158 | permission | 内置 HTTP 接口库对只读查看者过滤敏感字段。 |
| 142 | `server/sharing-policy.check.mjs` | 203 | 203 | permission | 共享策略用例枚举内置 HTTP 的编辑和发送权限。 |
| 143 | `server/sharing-policy.check.mjs` | 204 | 204 | permission | 共享策略用例分别授予 HTTP 编辑或发送以测试隔离。 |
| 144 | `server/sharing-policy.check.mjs` | 302 | 302 | permission | 项目共享单测核对登录会话未得到编辑权限。 |
| 145 | `server/sharing-policy.check.mjs` | 463 | 463 | permission | 项目共享单测另行核对主机状态未授予项目编辑。 |
| 146 | `server/ssh-workspace-agent.mjs` | 45 | 45 | permission | 托管代理写入配置前检查编辑权、绝对路径与路径长度。 |
| 147 | `shared/plugin-contract-v2.mjs` | 5 | 5 | binding:tool-worker-v1 | worker 是公开文本工具适配器版本标识，多个提供方共用同一契约。 |
| 148 | `shared/plugin-contract-v2.mjs` | 6 | 6 | binding:workspace-ui-v1 | panel 是公开工作区组件适配器版本标识，注册取决于清单中的完整入口。 |
| 149 | `shared/plugin-contract-v2.mjs` | 7 | 7 | binding:task-search-v1 | search 是搜索能力的接口版本，由活跃提供方注册，不指定提供方 ID。 |
| 150 | `shared/plugin-contract-v2.mjs` | 8 | 8 | binding:ssh-node-v1 | nodeRuntime 是运行时接口版本，资源按目标平台及签名提供方选择。 |
| 151 | `shared/sharing.mjs` | 157 | 158 | permission | 共享视图把内置项目中心的编辑状态投影到会话。 |
| 152 | `shared/sharing.mjs` | 161 | 162 | permission | 共享视图把内置 Nginx 的运行控制状态投影到会话。 |
| 153 | `src/App.tsx` | 320 | 348 | binding:recent | 工作台切换首页、收藏与最近使用三种内置筛选模式。 |
| 154 | `src/App.tsx` | 487 | 525 | binding:recent | 侧栏展示内置浏览模式和对应可见数量。 |
| 155 | `src/App.tsx` | 495 | 533 | binding:recent | 面包屑根据用户当前浏览模式显示所在位置。 |
| 156 | `src/Overview.tsx` | 28 | 28 | binding:recent | 总览接收最近使用的工具 ID 数组。 |
| 157 | `src/Overview.tsx` | 54 | 54 | binding:recent | 总览按收藏或最近记录过滤已注册的工具。 |
| 158 | `src/PluginWorkspaces.tsx` | 78 | 79 | permission | 栏目透传当前入口的 edit 授权及动态权限映射，用于通用协作组件和编辑状态，访客缺权时关闭。 |
| 159 | `src/ProjectCenter.tsx` | 183 | 183 | permission | 项目中心按所有者和项目编辑权限控制修改入口。 |
| 160 | `src/ServiceProjects.tsx` | 13 | 13 | permission | 应用服务与项目关联的改动要求可编辑目标项目。 |
| 161 | `src/SharedPortal.tsx` | 516 | 517 | permission | 共享页面展示当前 Nginx 运行权限提示。 |
| 162 | `src/SharedPortal.tsx` | 517 | 518 | permission | 共享页面按服务运行与日志权限展示控制台可用性。 |
| 163 | `src/SharedPortal.tsx` | 518 | 519 | permission | 共享页面展示当前监控启停与立即检测授权。 |
| 164 | `src/SharedPortal.tsx` | 519 | 520 | permission | 共享页面展示系统 Hosts 与进程管理授权。 |
| 165 | `src/SharedPortal.tsx` | 709 | 710 | permission | 内置快传面板接收该栏目的发送与移除权限。 |
| 166 | `src/SharedPortal.tsx` | 726 | 727 | permission | 内置网络诊断面板接收该栏目的编辑与控制权限。 |
| 167 | `src/SharedPortal.tsx` | 766 | 767 | binding:recent | 共享侧栏的 recent 是用户访问过的页面列表类型。 |
| 168 | `src/Sharing.test.ts` | 13 | 13 | permission | 虚构手册插件用 edit 作为普通权限样本，并有同名高风险反例。 |
| 169 | `src/Sharing.tsx` | 51 | 51 | permission | 内置快传编辑项描述发送与移除的操作范围。 |
| 170 | `src/Sharing.tsx` | 135 | 142 | permission | 批量授权模式名。审查后已加签名风险约束，同名高风险和缺失风险项不能通过编辑预设获得授权。 |
| 171 | `src/Sharing.tsx` | 610 | 618 | permission | 编辑预设按钮调用风险受限的通用批量生成器，实际栏目来自当前注册表。 |
| 172 | `src/ToolWorkspace.tsx` | 82 | 82 | binding:mermaid | 内置状态机验证工具选择 Mermaid 文本文件的扩展名，无图表渲染器依赖。 |
| 173 | `src/WorkspacePlugin.tsx` | 59 | 移出 | permission | 已移除。跨栏目授权改为按完整入口与操作权限查询，不预生成固定 edit 布尔表。 |
| 174 | `src/analysis/creative-tools.ts` | 260 | 260 | binding:mermaid | 状态机工具生成 Mermaid 源文本，无渲染插件也能导出。 |
| 175 | `src/design.css` | 257 | 257 | selector | 总览用同一布局容器展示普通只读卡片，最近使用和收藏卡片共用此类。 |
| 176 | `src/design.css` | 258 | 258 | selector | 同一容器内的所有按钮共用长标题换行与最小高度规则。 |
| 177 | `src/discovery.ts` | 243 | 243 | binding:recent | 工具搜索接收用户最近打开的条目作为排序依据。 |
| 178 | `src/discovery.ts` | 255 | 255 | binding:recent | 工具搜索简化入口同样透传最近打开的条目。 |
| 179 | `src/workspace-remote.ts` | 14 | 14 | permission | 远程模式下只校验 Nginx、HTTP、应用服务和监控四项核心栏目编辑范围。 |
| 180 | `src/workspace-remote.ts` | 15 | 15 | permission | 远程模式下判断当前监控运行权限。 |
| 181 | `src/workspace-remote.ts` | 16 | 16 | permission | 远程模式下判断当前应用服务运行权限。 |
| 182 | `src/workspace-remote.ts` | 18 | 18 | permission | 远程模式下判断当前 Nginx 运行权限。 |
| 183 | `src/workspace-surfaces.css` | 282 | 282 | selector | 内置颜色工具的 CSS 渐变色标预览，窄屏专用样式。 |
