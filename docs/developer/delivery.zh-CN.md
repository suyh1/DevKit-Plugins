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
- 无参数的 [完整构建](../../scripts/build.mjs) 写入 `dist/<包ID>-<版本>.devkit-plugin` 和未签名的 `dist/official-plugins.json`，并更新两份 README 和两份 `docs/plugins*.md`。只需重新生成说明时用 `npm run docs:update`，提交前检查差异。带插件名的局部构建不会重写完整清单。
- [开发校验](../../scripts/catalog.mjs) 检查搜索索引、版本、包大小、SHA-256、ZIP 完整性、入口、资源、服务策略及包内清单。新包可尚未登记，已登记包仍须匹配锁定版本。同版本改动允许与旧摘要不同，显示 `Development only`。正式校验要求完整发布锁与本次构建逐包吻合。
- [打包器](../../sdk/package.mjs) 保持 ZIP 条目顺序与时间戳稳定。自定义构建器也要固定依赖和换行。每包最多 150 个条目，解压后合计不超过 160 MiB，压缩包不超过 80 MiB。含签名的目录上限为 256 KiB。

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
2. 运行 `npm run release:prepare`。该命令完整构建并写入 [registry/versions.json](../../registry/versions.json)，不上传。核对每个物理包的 `version`、`sha256`、`release`，并复核生成的双语文件。
3. 按顺序运行 `npm test`、`npm run build`、`npm run verify`、`npm run test:docs`，补齐受影响的联调。正式校验不能带 `--development`。若准备后又修改了包内容，先重新核对版本和候选变更，不能手填摘要绕过校验。
4. 使用 `git diff -- registry/versions.json` 和 `git diff --cached` 核对提交范围。一起提交源码、用例、生成说明和发布锁。记录发布提交 SHA、权限变化、数据兼容性和回退方案。若经 PR 提交，PR 检查通过后仍需核对合入 `main` 的工作流。

[批次规则](../../scripts/release-plan.mjs) 按准备机器的本地日期和本批次新增包的文件名、SHA-256 生成 `plugins-YYYYMMDD-12位摘要`。同一插件的各平台分包共用一个批次。相同版本、相同内容沿用已有下载地址。同版不同内容和降级都会失败。

## 5. 签名、发布和回读

**手动运行官方仓库 main 上的[插件工作流](../../.github/workflows/plugins.yml)可能直接对外发布。** 仅做测试时使用上面的兼容性工作流。

| 触发方式 | 实际行为 |
| --- | --- |
| PR | 测试、构建、开发校验和文档检查 |
| 推送至 `main`，发布锁无差异 | 运行相同检查，不创建发布批次 |
| 推送至 `main`，可读取推送前提交且前后发布锁有差异 | 执行正式校验并上传 `official-plugins` 构建产物 |
| 手动触发 | 同样执行正式校验并上传构建产物，只有官方仓库 `main` 满足对外发布条件 |

发布任务只接受 `suyh1/DevKit-Plugins` 的 `main`，在写入前核对该提交仍为分支最新提交。

1. [签名脚本](../../scripts/sign-catalog.mjs) 使用 Ed25519 签署 `JSON.stringify({ schema, plugins })` 的 UTF-8 字节，按[仓库公钥](../../registry/catalog-key.json)验签后写入 Base64 `signature`。生产私钥仅存放于 Actions 的 `DEVKIT_CATALOG_SIGNING_KEY`。更换公钥需先协调客户端信任配置。
2. 工作流生成 GitHub 构建来源证明。[发布脚本](../../scripts/publish.mjs) 先校验候选及上一版签名目录、发布锁、本地包和历史资产摘要，再上传新批次中缺失的包并复查。已发布文件不可同名替换。
3. 批次校验通过后更新[分类下载目录](https://github.com/suyh1/DevKit-Plugins/releases/tag/plugin-catalog-v2)和[签名清单](https://github.com/suyh1/DevKit-Plugins/releases/download/plugin-catalog-v2/official-plugins.json)，核对线上清单摘要。工作流最后在必要时同步生成的双语说明。
4. 回读线上清单与批次，检查分类、平台、版本、文件名、大小、SHA-256 和链接。在本地新目录下载匹配的清单与包，使用 DevKit 验证在线安装、离线安装和升级。离线分发时保留签名清单与对应包。任何仍被目录引用的批次都须保持可下载。

在下载目录中可额外用 GitHub CLI 核对包的构建来源，将文件名换成实际下载的版本。来源证明与 DevKit 的目录验签分别检查。

```sh
gh attestation verify mermaid-1.3.0.devkit-plugin --repo suyh1/DevKit-Plugins
```

## 6. 故障与回退

| 现象 | 处理 |
| --- | --- |
| `Development only` | 比对包内容是否符合预期。开发态可继续联调，发布前须完成版本准备 |
| `Bump the plugin version` 或 `Review the version and SHA-256` | 核对版本、包内元数据、依赖、换行和构建稳定性。确认是否提前升版或漏升了关联插件 |
| `Incomplete catalog` | 检查是否只做了局部构建，核对源目录、目标平台及锁内的包 ID。重新完整构建，不随意删除旧记录 |
| `A newer commit is on main` 或发布期间目录改变 | 先核对最新提交和远端目录，确认发布范围后再决定是否重试。禁止覆盖未知变更 |
| 历史包缺失或摘要不符 | 停止发布并保留证据。核实既有资产及可信备份，禁止用不完整的包集合重建历史批次 |
| 替换签名清单时中断 | 脚本会尝试恢复原先已验签的完整字节并核对摘要。回读线上文件确认恢复结果，若恢复也失败或发现未知资产，停止重试并保留两个错误 |
| 已发布功能需撤回 | 保留原批次和数据备份。在隔离环境恢复已验证的功能实现，使用更高版本重新验证和发布。禁止降版或覆盖已发布的同名包 |
