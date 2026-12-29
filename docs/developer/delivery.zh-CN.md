# 插件测试、联调与发布

[返回插件开发手册](../development.zh-CN.md) · [English](delivery.md)

插件的源码、测试、构建和发布记录由 DevKit-Plugins 维护。以下命令默认在插件仓库根目录运行。标为 **DevKit** 的命令在主程序仓库运行，使用隔离配置，无需修改主程序源码。

## 1. 按变更选择流程

| 本次要做什么 | 如何处理版本与文件 | 验收结果 |
| --- | --- | --- |
| 试做新插件 | 在 `plugins/<id>/` 中声明初始版本，如 `1.0.0`。无需先写发布锁 | 隔离构建成功，宿主能安装、启用、运行新入口 |
| 修改已发布插件 | 日常开发保留原版本与发布锁。同步双语介绍、帮助、示例、匹配清单和相关用例 | 开发校验列出发生变化的包，旧数据和用户授权按预期处理 |
| 只改手册或下载页排版 | 保持包内容、版本和发布锁不变。修改生成逻辑后同步生成文件 | 文档检查通过。普通推送不会刷新现有 GitHub Release 正文 |
| 已明确要求正式发布 | 先验证候选内容，再为受影响的插件升版并准备发布锁。新插件使用初始版本 | 正式校验、发布工作流、线上回读和实际安装都有记录 |

**先判断内容是否进入插件包。** 包内 `plugin.json` 包含分类、平台、双语说明等信息。即使只改这些字段，也可能产生新摘要。调整共享 SDK、依赖或分类词表后检查完整构建的所有变化，不能只凭修改的文件名确定升版范围。

## 2. 在插件仓库构建和检查

使用 Node.js 24，首次在插件仓库执行 `npm ci --ignore-scripts`。构建脚本、工具和后台服务可执行本机代码，仅运行可信源码。先用空目录检查所选插件，再检查完整目录。

**PowerShell**

```powershell
$out = Join-Path $env:TEMP ("devkit-" + [guid]::NewGuid())
npm run build:dev -- "$out" cron-jobs protobuf
```

**Linux / macOS**

```sh
out=$(mktemp -d)
npm run build:dev -- "$out" cron-jobs protobuf
```

使用 `plugins/` 下的目录名，至少一个，不可重复。目标必须是仓库外的全新或空目录，使用绝对路径，不能指向链接。示例输出两个 `.devkit-plugin` 文件及未签名的 `dev-plugins.json`。检查终端中的路径和 SHA-256。该命令不写 `dist/`、正式发布锁或指南。清单中的 URL 不能证明文件已经上线。

完整检查按以下顺序执行。任何一步失败，先排除故障再继续。

```sh
npm test
npm run build
npm run verify -- --development
npm run test:docs
git status --short
```

- `npm test` 执行 TypeScript 检查、Node 测试和插件 Vitest 用例。核对最后的自动联调输出，见下一节。
- 无参数的 [完整构建](../../scripts/build.mjs) 写入 `dist/<包ID>-<版本>.devkit-plugin` 和未签名的 `dist/catalog-candidate.json`，并更新两份 README 和两份 `docs/plugins*.md`。只需重新生成说明时用 `npm run docs:update`，提交前检查差异。带插件名的局部构建不会重写完整清单。
- [开发校验](../../scripts/catalog.mjs) 检查搜索索引、版本、包大小、SHA-256、ZIP 完整性、入口、资源、服务策略及包内清单。新包可尚未登记，已登记包仍须匹配锁定版本。同版本改动允许与旧摘要不同，显示 `Development only`。正式校验要求完整发布锁与本次构建逐包吻合。
- [打包器](../../sdk/package.mjs) 保持 ZIP 条目顺序与时间戳稳定。自定义构建器也要固定依赖和换行。每包最多 150 个条目，解压后合计不超过 160 MiB，压缩包不超过 80 MiB。V3 按逻辑插件分别签名，同一插件的所有平台包共用一份凭证。

选择 `serial-driver` 或 `ssh-node` 会构建该插件全部目标。串口驱动覆盖四种主机平台。[SSH Node](../../plugins/ssh-node/runtimes.mjs) 打包 Windows x64、Linux amd64 和 Linux ARM64 三种远端运行时，macOS 也能管理这些目标。首次构建需要取得并校验 Node.js 归档、二进制与许可证。离线构建可将 `DEVKIT_SSH_NODE_DIST_DIR` 指向存放这三个原始归档的目录。

## 3. 用 DevKit 验证实际行为

首次也在 **DevKit** 执行 `npm ci --ignore-scripts`。插件仓库的 [posttest](../../scripts/test-devkit.mjs) 默认按顺序查找来源为 `suyh1/DevKit` 的 `../DevKit`、`../toolkit`，无窗口检查 `plugins/` 下未提交的新增、暂存和未暂存文件。联调失败会使测试失败。缺少宿主、依赖或相关改动时可能跳过，禁用 npm 生命周期脚本也会漏掉这一步。请核对实际输出的插件 ID、版本、摘要和启用结果。

显式执行 `npm run test:host` 默认查找 `../DevKit`。若主程序目录叫 `toolkit` 或仓库不相邻，用可信绝对路径指定两仓。例如在同一 PowerShell 会话中设置以下变量。

```powershell
$env:DEVKIT_HOST_REPO = 'D:\code\toolkit'
$env:DEVKIT_PLUGINS_REPO = 'D:\code\DevKit-Plugins'
```

**在 DevKit 运行**，每次按当前源码重新构建。用逻辑插件目录名选择插件，多平台包省略平台后缀。按场景选择一行执行。

| 场景 | 命令 |
| --- | --- |
| 自动联调漏检未提交的改动 | `npm run dev:plugins -- --changed` |
| 已提交改动或修改 SDK、构建器 | `npm run dev:plugins -- cron-jobs protobuf`，替换为受影响的插件 |
| 已将 [示例](../../examples/demo-upper) 放入 `plugins/`，检查输出 `HELLO` | `npm run dev:plugins -- demo-upper --run demo-upper hello` |
| 首次准备 Electron | `npm rebuild electron` |
| 运行本地工具并打开同包工作区 | `npm run dev:plugins -- --smoke mock-data` |
| 交互检查搜索与目标插件 | `npm run dev:plugins -- --desktop task-search mock-data` |

桌面交互变更须运行 `--smoke`。无显示器的 Linux 在命令前加 `xvfb-run -a`。一起传入有依赖关系的插件。检查 390 和 1360 像素下的控件、长内容、真实输入输出和失败重试。确认新增入口能被总览匹配，帮助和命令指向正确模式。检查[主程序联调说明](https://github.com/suyh1/DevKit/blob/main/docs/plugin-development.md)了解更多场景。

**回到插件仓库**，完成全量构建后按变更追加验证。

| 变更范围 | 命令和重点 |
| --- | --- |
| 入口、SDK、分类、打包或权限 | `npm run test:host` 检查 SDK 快照、宿主目录兼容性、严格耦合扫描、安装、共享和协议契约 |
| 后台、持久化或共享 | `npm run test:services` 和 `npm run test:integration`。验证未授权拒绝、授权后成功、撤权立即生效、不同访客隔离和故障恢复 |
| 版本规划和目录发布 | `node --test tests/release-plan.test.mjs` 使用模拟仓库检查重复发布、摘要冲突和目录恢复 |
| 多平台兼容 | 手动运行[兼容性工作流](../../.github/workflows/compatibility.yml)，将 `host_ref` 固定到主程序提交。逐项查看 Windows x64、Linux amd64、Linux ARM64 和 macOS Apple Silicon 的结果 |
| 真实服务与双端流程 | 手动运行[共享服务工作流](../../.github/workflows/shared-services.yml)，输入主程序 40 位提交 SHA。Linux 隔离容器测试 Redis、MySQL、PostgreSQL 和 Nginx，四平台检查桌面与共享网页。仅在隔离环境设置 `DEVKIT_LIVE_SERVICES=1` |

针对升级，保留旧版包、配套签名清单和隔离数据副本。测试全新安装、从上版升级、停用、重新启用、卸载、失败后恢复并重试。确认已有数据可读，未授权入口不可见，撤权后服务拒绝继续写入。记录两仓提交、平台、命令、实际启用的插件、结果和跳过原因。缺少可信主程序时先完成独立构建与测试，明确列出待补的联调。模拟发布、平台注册和真实服务调用需分别记录。

## 4. 准备正式版本

仅在已明确要求发布时执行本节。使用仅含本次交付内容的源码，确保试验插件和其他未完成改动不会进入完整构建。插件按自身版本独立发布，无需给主程序升版或创建主程序标签。

1. 核对受影响的 `plugins/<id>/plugin.json`。版本使用三段数字，如 `1.0.0`。修复增加修订号，兼容功能增加次版本，破坏性变更先协调接口与数据迁移，再增加主版本。核实所有目标平台使用同一版本。
2. 运行第一条命令时联网核验当前已发布的签名快照，按该基线重新分配所有未发布包，生成两份锁及指南。下一条命令可单独重新核对草稿。重复准备不会占用新序号。完成第 3 节的宿主检查。

```sh
npm run release:prepare
node scripts/catalog-release.mjs --prepare
npm test
npm run build
npm run verify
npm run test:docs
node scripts/catalog-release.mjs --check
node --test tests/rehearse-release.mjs
git diff -- registry/versions.json registry/catalog-release.json registry/catalog-predecessor.json registry/catalog-history.json
git diff --cached
```

3. 核对包版本锁、目录锁、双语指南和源码差异，记录兼容性、授权变化和恢复方案。两份锁的变更须随同一次推送进入 `main`。不要手填摘要。若包内容改变，推送前重新构建并核对计划。

[批次规划器](../../scripts/release-plan.mjs)在 [registry/versions.json](../../registry/versions.json) 记录包版本、摘要和批次。每批至多 800 个文件，同一插件的各平台包放在同一批次。批次标签取自准备机器的本地日期、变更包文件名及其摘要。已发布的下载地址保持不变。只调整目录元数据时，无需给插件包升版。

[目录规划器](../../scripts/catalog-release.mjs)在 `registry/catalog-release.json` 记录序号、前一份锁的摘要，以及规范化后的包版本锁和完整候选摘要。对同一候选重复准备不会提高序号。首次建立序号 1 时，必须使用已核准的 77 个包版本锁。仅这次可在完整构建后直接准备目录锁，保留原包版本锁。

### 普通下架和重新上架

先从候选中移除整个逻辑插件及其所有平台变体，迁移、升级或一起下架仍然依赖它的插件。仅修改下载说明不会改变签名目录。重新上架时恢复原发布者、逻辑 ID、全部物理 ID 与平台范围，为所有变体设置同一个更高版本。

准备发布前，在本机新建 `registry/catalog-changes.json`。以下虚构示例假定当前公开序号为 2。使用实际下一序号和明确的原因，重新上架时将动作改为 `relist`。每次变更都要交代必需依赖如何处理。

```json
{"sequence":3,"actions":[{"action":"withdraw","publisher":"suyh1","logicalId":"demo-upper","reason":"Maintenance paused / 暂停维护","dependencies":"All consumers migrated / 已迁移全部使用方"}]}
```

执行上方的准备、检查和演练命令。声明文件仅作本地输入，完成后移走，下次操作使用新声明。首次变更后将生成的 `registry/catalog-history.json` 与两份锁、前序锁、源码和指南一起审阅、提交。清单逐项列出历史版本、摘要、原地址和目标平台。必须保留已发布的全部历史，目录锁会绑定其摘要。草稿可在推送前按公开前序重新生成。无声明删除、缺少变体、仍有必需依赖、复用身份或降版都会被拒绝。

普通下架保留现有安装和工作数据。刷新后的在线库和受管离线库停止提供该项。旧 V3 介质仍可明确导入，离线机器可能尚未见到最新状态。若要恢复历史实现，使用新包版本和更高目录序号。不得覆盖旧包、降低序号或删除仍被引用的历史批次。

### 跨仓演练插件生命周期

两仓安装好依赖后，在插件仓库运行 `npm run build` 和 `npm run verify`，确认候选与发布锁一致，再运行 `npm run test:lifecycle`。主程序默认位于同级 `DevKit`，也可以通过 `DEVKIT_HOST_REPO` 指定受信任的绝对路径。演练使用当前开发宿主、临时密钥、临时配置、模拟发布仓和回环局域网服务。线上签名门禁仍使用固定的正式宿主。

演练从锁定的包清单出发，依次新增、升版、下架和重新上架虚构插件，随后断网回退、重开配置并检查批量更新是否跳过问题版本。最后把已验证的实现打为更高版本，复核禁用偏好、旧包字节、四平台选择及重复发布零写入。无需真实签名密钥，不修改线上目录。

## 5. 签名、发布和回读

从序号 2 起一并提交 `registry/catalog-predecessor.json`，保留已发布的前序锁。只有向官方 main 推送经过核对的下一序号才启动新的[正式发布](../../.github/workflows/plugins.yml)。普通手动运行只检查。

1. 正式校验核对完整候选和发布锁。[隔离演练](../../tests/rehearse-release.mjs)使用临时密钥和模拟仓库验证重试及更高序号修复。 签名前，发布构建使用固定版本的 DevKit 执行 `node scripts/validate-host-candidate.mjs`。临时签名的完整候选需要通过在线及离线读取，并核对每个声明的平台。缺少主程序、包不兼容或依赖有歧义时停止发布。签名任务再次核对候选文件原始字节和发布锁。
2. Actions 中仅[签名步骤](../../scripts/sign-catalog.mjs)读取 `DEVKIT_CATALOG_SIGNING_KEY`。每个逻辑插件的所有平台包及当前入口分别使用 Ed25519 签名，再以[仓库公钥](../../registry/catalog-key.json)验证。[V3 协议](../../sdk/plugin-catalog-v3.mjs)签署格式版本、对象类型和完整正文的 UTF-8 JSON 字节。父节点绑定子对象的摘要、字节数、位置、类型和条目数。未变化对象复用原地址。
3. GitHub 每组最多为 400 个新增文件生成来源证明。[发布脚本](../../scripts/publish.mjs)核对历史资产和本地包摘要，上传缺少的新资产并核对不可变快照，再切换[签名入口](https://github.com/suyh1/DevKit-Plugins/releases/download/plugin-catalog-v3/catalog-head.json)。切换后重新读取公开入口及其引用的完整目录树。
4. 从[分类下载页](https://github.com/suyh1/DevKit-Plugins/releases/tag/plugin-catalog-v3)下载需要的包和对应的 `plugin-catalog-v3.json`，放在同一新文件夹中。该文件包含独立签名凭证，请保留原文件名。逐项核对分类、版本、平台、字节数、摘要与下载地址。用 DevKit 4.0 或更高版本验证在线安装、离线安装和升级。保留在用快照引用的所有批次。

### 目录容量

运行 `npm run build` 或 `npm run verify`，使用临时密钥预估 V3 目录容量。正式签名时按实际序号和全部引用对象重新测量，包括复用的历史页面。两处日志都列出用量和上限，任一指标达到其上限的 **70%** 即预警。大小按紧凑 UTF-8 JSON 计算，序号及复用对象的引用不同可能使预估值略有差异。

| 日志字段 | 上限和含义 |
| --- | --- |
| `count`、`objects` | 最多 10,000 个物理包，各平台变体分别计数。索引与数据页合计最多 4,096 个对象 |
| `offline`、`total` | 离线库与完整在线快照各自最多 64 MiB。完整快照包含签名入口、索引和对象键名 |
| `head`、`page`、`index` | 入口最多 16 KiB，最大数据页 256 KiB，最大索引节点 64 KiB。数据页以 128 KiB 为拆分目标 |
| `depth`、`children` | 索引最多 4 层，每个节点最多 128 个子引用。只有一个根数据页时深度为零 |
| `receipt` | 每个逻辑插件的签名凭证最多 192 KiB，包含它的所有平台变体 |
| `batch` | 每个发布批次最多 800 个包。按当前目录对各批次的引用计数，待分批的包单列。历史批次实际保留的文件可能更多 |

凭证过大时，查看日志标出的逻辑插件、它在离线库中的占比、各变体合计最大的字段和最大的 `contributes` 声明。精简源声明中的重复元数据，保留完整平台组再构建。达到第 10,001 个包时，先暂缓新增或按流程审查下架。增加批次无法减少在架包数量。提高上限前先验证受支持的读取端兼容性，保留历史批次。单个插件压缩包的 80 MiB 限制独立生效。

### 归档维护与回退窗口

[双仓资产设计及操作手册](release-lifecycle.zh-CN.md)列出保护范围、回收条件及中断恢复。使用 `npm run release:inventory` 只读检查当前快照和历史引用。最近 30 个序号、90 天内及固定的快照、上一个可回退版本所在的快照和下架保护期内的最后在架快照一同保留。历史链接可能过期，请同时保存需要的插件包及匹配的离线签名文件。常规发布只查询在用历史文件。构建和签名交接产物各保留 30 天。

## 6. 故障与回退

| 现象 | 处理 |
| --- | --- |
| `Development only` 或包校验失败 | 核对版本、包内容、元数据、依赖、换行和构建一致性。发布前给发生变化的包升版 |
| 目录不完整或计划过期 | 重新完整构建。对照源码 ID、平台变体与两份锁，确认差异后再准备 |
| 切换入口前上传中断 | 核对不可变文件及摘要。若提交仍是分支最新提交，重试同一次运行的失败任务。已匹配的文件会复用 |
| 切换入口时响应丢失 | 回读当前序号和摘要。重试时会识别已成功发布的相同内容。若入口缺失，须用已完整上传的同序号快照恢复 |
| 入口未知、出现新提交或缺失历史包 | 停止写入，保留现场，对照前一份签名快照及可信备份。不可覆盖未知变更或用部分文件重建历史批次 |
| 已发布结果需要修正 | 保留已有快照。已核验发布成功后仅需修复目录时，运行一次 `node scripts/catalog-release.mjs --prepare --advance`，再做完整的正式检查。插件本身有变动时以更高包版本恢复预期功能。不得降低序号或包版本 |

### 恢复已中断的官方发布

先核实公开目录头、原运行和前序快照。同一个提交可直接重试失败任务。若 main 已前进但本次候选、版本锁、公钥和前序仍一致，在官方 main 手动运行，填写原工作流运行 ID `recover_run_id` 及对应序号 `recover_sequence`。优先复用原签名产物，重新核对必要的证明。仅在未完成签名、未写入增量资产且构建输入可核对时才选择 `restart_unsigned`。已出现不明变更时停止写入。切换目录前后均核对新包实际下载内容，发布页链接指向原发布提交。

若首次正式推送在核对前序时失败，签名步骤尚未执行且没有新增发布资产，可以在紧接原发布提交的修复提交中用 Git 尾注 `Retry-Unsigned-Catalog: <序号> <原运行 ID>` 明确申请重试。仅用于修复前序读取和发布入口，须保留原始构建。推送前逐项复核修复差异、原运行和锁。工作流会核对原运行的失败步骤、已发布前序和固定入口，重建并逐字节比对候选及全部包，再执行正式签名、来源证明和发布。已开始签名、原始产物过期、输入变化或已有增量资产时禁止使用此路径。
