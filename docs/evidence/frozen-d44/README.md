# D44 · 严格扫描与变更复验

2026-12-14 系统时间。对比 [D43 历史结论](../boundary-d43.md)，主程序从 **42 个文件、180 行命中**降至 **0 个文件、0 行**。两条 npm 命令和直接运行增量检查均退出 0。[部署到主仓的严格门禁](https://github.com/suyh1/DevKit/actions/runs/49191113562)按新提交检出两个仓库，[日志摘录](github-gate.txt)明确包含 `--strict`。插件仓库的 `test:host` 也执行严格扫描。旧报告与失败记录原样保留。

[主程序 8e254b6](https://github.com/suyh1/DevKit/commit/8e254b665484a4b96d6cf85d345cd9c1968a279d) · [插件 a8a37be](https://github.com/suyh1/DevKit-Plugins/commit/a8a37befe6f716d293af012fd02cb4f782852682) · [两仓文件差异](changes.json) · [命令结果及跳过项](tests.json) · [原 77 个编号的验证索引](coverage.json)

## 180 行分别如何处理

| 位置 | 行数 | 处理和复查 |
| --- | ---: | --- |
| 已过期的 5 份方案 | 73 | 移除 2026-12-07 扩展设计和任务计划、旧工具与工作区逐页设计、旧页面索引。历史提交保留，仍有读者的链接固定到对应提交。 |
| 实施进度与验收记录 | 26 | 两份文件都在原路径。历史工具标识改为可跳转到原始提交具体行的链接。114 个 ID 完整保留，去掉新链接标记后逐行还原并核对哈希。 |
| 公共适配器声明 | 4 | 按包类型和完整协议名检索 API 版本，安装器和构建器共用相同规则。四项协议名未变。33 个实际声明逐个核对，同一声明另配三种接口时均拒绝。 |
| 现行文档、代码和测试 | 77 | 开发说明集中列出接口对照表。内置授权按栏目和会话检查，远端调用取权限交集。Nginx 共用只读操作表，最近使用、状态图导出、工作台挂载和颜色预览由对应内置模块统一维护。增加了禁用、撤权、伪布尔值、同名与排序回归。 |

[交叉验证报告](verification.json)比对扫描器、原 1526 条指纹基线、描述符加载逻辑和输入文件。57 份解析声明、125 个标识、13 个权限名均一致。原版与当前检查器各重放 444 次，逐项核对全部原始命中的路径、行号、触发规则和哈希。未变更扫描范围、忽略目录、匹配规则或公共声明例外。旧版检查器对当前主程序也返回 0，当前检查器对旧主程序仍返回 180，退出 1。[原始扫描输出](audit.txt)和[补查统计](review.json)同时保存。普通文本补查覆盖 753 份文本，1348 条上下文供复核，另列 37 个二进制文件。

| 临时主仓中的对照样例 | 增量退出码 | 严格退出码 |
| --- | ---: | ---: |
| 干净样例 | 0 | 0 |
| 恢复一个原有基线指纹 | 0 | 1 |
| 在未跟踪的新文件中写入硬编码分派 | 1 | 1 |

## 复跑

在插件仓库根目录使用 Node.js 24。路径应指向要检测的主程序 Git 工作区。默认同级仓库名是 DevKit，本机名称为 toolkit。

```powershell
$env:DEVKIT_HOST_REPO = 'D:\myself-project\toolkit'
npm run audit:host
npm run audit:host -- --strict
node docs/evidence/frozen-d44/check.mjs
```

前两条读取当前工作区，第三条离线检查本次证据。[交叉验证脚本](verify-audit.mjs)另需依次传入 D43 主仓导出目录、D43 插件仓导出目录、D44 主仓、D44 插件仓和一个新建的空输出目录。按 [verification.json](verification.json) 中的 references 用 git archive 导出两份旧树。旧主仓导出目录内运行 git init 和 git add --force . 建立临时索引。两个候选仓库保留完整提交历史，输出目录置于四个目录之外。脚本校验原件后执行独立对照，不重置仓库。

## 构建与回归

- Windows x64、Node.js 24.14.1。将两个待提交的 Git 树分别导出到互不相邻的干净目录。各自按锁安装、测试和构建，随后核对树标识与已推送提交逐一相等。主仓单测 319 项、文档 8 项、发行检查 16 项通过。独立的开发插件测试 34 项通过、1 项需双仓，显式开启跨仓和界面选项后 35/35。插件单测 160 + 104 项通过，2 项 Linux 专用跳过。文档 4 项、跨仓 483 + 17 项、集成 12 项通过。
- 本机服务检查 85 项通过。2 项 Linux 专用、4 项需安装 Nginx 的用例跳过。[Ubuntu 独立 Nginx 回归](https://github.com/suyh1/DevKit/actions/runs/49191125225)含上述四项，[26/26 通过](nginx.txt)。主仓目录与安装专项 44 项通过，跳过 Windows 不适用的标记写失败场景与生产在线目录用例。另用[原始签名清单和旧包](legacy.txt)复验，43 条均无法运行，在空环境和有基础清单时预览与导入均拒绝。
- 两边 posttest 均未发现插件目录源码改动。仅改 SDK 时使用 `--changed` 退出 1。随后[显式指定全部 57 个目录](joint.txt)，Electron 核对 59 个适用包、18 个工作区、26 个示例和 47 组双宽度检查。仅注册项在日志中单列。四平台实际用例、差异和跳过见[分平台报告](platforms.json)。

## 四平台复核

[主仓运行](https://github.com/suyh1/DevKit/actions/runs/49191113549)、[插件桌面兼容](https://github.com/suyh1/DevKit-Plugins/actions/runs/49191120799)及[共享工作区和服务](https://github.com/suyh1/DevKit-Plugins/actions/runs/49191116569)均使用上方两笔代码提交。[按作业留存的记录](platforms.json)含提交、跳过、日志摘要、包摘要、工作区和示例明细。

| 平台 | 插件测试通过 / 跳过 | 服务通过 / 跳过 | 联调与集成通过 | 安装摘要 | 工作区 / 示例 / 双宽度 |
| --- | --- | --- | --- | --- | --- |
| Windows x64 | 160 + 104 / 2 | 77 / 2 | 483 + 17 + 12 | 59 / 59 | 18 / 26 / 47 |
| Linux amd64 | 159 + 104 / 3 | 76 / 3 | 483 + 17 + 12 | 59 / 59 | 18 / 26 / 47 |
| Linux ARM64 | 159 + 104 / 3 | 76 / 3 | 483 + 17 + 12 | 59 / 59 | 18 / 26 / 47 |
| macOS Apple Silicon | 159 + 104 / 3 | 76 / 3 | 483 + 17 + 12 | 59 / 59 | 18 / 26 / 47 |

[首次连接作业](https://github.com/suyh1/DevKit-Plugins/actions/runs/49191116569/job/151326271688)的数据库用例通过，容器用例报未检测到 docker/podman compose。[原提交仅重跑失败作业](https://github.com/suyh1/DevKit-Plugins/actions/runs/49191116569/job/151329747000) 2/2 通过，实测 Redis、MySQL、PostgreSQL 错误连接修复和真实 Nginx 容器配置修复、启动、服务、重启与停止。原失败见 `live.previousAttempts`，四个工作区作业沿用首轮结果。

**构建环境差异**　四平台独立插件安装共 236/236 个摘要匹配。额外比对主仓 CI 中嵌套构建时，248 份构建记录中 232 份与独立包一致。4 个串口驱动目标在每个宿主作业均有不同，合计 16 份。复现实验定位到父目录的两个可选依赖，原生绑定一致。详见[构建对照](nested-build.md)和[各包摘要](nested-comparison.json)。该差异在 D43 也能重现，不计为逐字节相同。冻结和模拟交付采用独立构建。

## 同一冻结主程序复验

北京时间 09:21 至 09:28，主仓和插件仓都在 main，两仓工作区干净，提交、树及远端跟踪引用前后一致。仅隔离构建使用测试信任根。固定 Windows 运行目录、安装包、独立服务 ZIP、解压文件、运行时和信任材料。共 1,151 个文件，[前清单](before.json)与[后清单](after.json)逐文件无增删改，清单 SHA-256 均为 `b33019ecadb466a2a3beeea635467668e979ab8429ce2d991f1cea4e78f60f8c`。详见[比较输出](comparison.txt)、[宿主冻结前](git-toolkit-before.json)及[后](git-toolkit-after.json)、[插件冻结前](git-DevKit-Plugins-before.json)及[后](git-DevKit-Plugins-after.json)。

| 检查 | 结果与原始数据 |
| --- | --- |
| 业务插件 | [盘点](inventory.json)覆盖 43 业务包、58 声明、38 逻辑插件和 53 入口。[Electron](out1/desktop.json)和[独立服务](service.json)的 38 项矩阵一致。每项都验证安装、独立升级、停用、重新启用、回滚和卸载。双端核对各版摘要。 |
| 未知包和独立升级 | [隔离传输](online.json)用随机新 ID 安装，Mock 单独升级、失败保护、回滚及卸载。清单和压缩包分别模拟断网、超大和损坏，共 6 个拒绝。另核对[业务输出与帮助](biz/checks.json)、[同名入口](namesakes/desktop.json)、[检索](search/desktop.json)、[访客授权](web/probe-granted.png)和[拒绝](web/probe-denied.png)。服务端包含 26 步访客检查。 |
| 分类和身份 | [分类 10 项](taxonomy.txt)通过。[重命名、合并和拆分](evolution.json)及[草稿回退](draft/draft.json)未丢失身份。 |
| 主题和 UI | 11 套主题、8 个 UI 扩展，19 个外观包均验证失败拒绝和回退，网页配色 144 组。[明暗分选](pair/desktop.json)、[重启](pair/desktop-restart.json)、[安装提示](prompts/desktop.json)、[逐套更新](themes/desktop.json)、[布局组合和撤销](layout-bundle/desktop.json)、[另一个进程恢复](layout-bundle/desktop-restart.json)、[局部恢复画面](layout-bundle/local-recovery.png)及[授权](access/desktop.json)可查。 |
| 终端和布局 | [实际绘制](matrix/matrix.json)72 组、热更新 8 组。终端读取 261 次，关闭 1 次，0 拒绝、0 在途、0 残留连接。[大列表](scale/checks.json)复查长路径、57 项选择、首末项和 1 / 1000 条结果。 |
| 内置颜色工具 | 原始 color、color2 两次检查未命中屏幕上的按钮或筛选框，见 [tests.json](tests.json)。隐藏窗口检查增加实际画面等待，保留命中、边界和溢出断言。相同 ASAR 下[筛选后](color/checks.json)与[完整列表](color4/checks.json)均通过，覆盖 1360 和 390 像素、键盘调整、预览和最近使用。[桌面](color/gradient-1360.png) · [窄屏](color/compact-390.png) · [最近使用](color4/history-390.png) |

冻结流程沿用 [D43 的运行步骤](../frozen-d43/README.md)，材料、输出、摘要与检查记录全部重新生成。新增[颜色检查](color-ui.cjs)在隔离 Electron 包装器下各运行一次，第二次追加 `--all-cards`。不同轮次使用新的空配置和输出目录。检查脚本只读取本轮记录，不启动产品。

## 交付范围

[模拟签名和发布](simulation.txt) 7/7，演练使用隔离密钥及模拟发布资产。62 个独立构建包与 D43 逐包一致。[正式校验](lock-refusal.txt)如实保留退出 1，首项 Excel 1.2.0 摘要不匹配。[发布锁对照](review.json)中 43 包与旧版同版本不同摘要，19 包无正式记录。正式锁 SHA-256 仍为 `d78f3e4b5e5e2c80f138b49523896cd3a453282fed6ca8b62decc7f3a2c57e35`。未升正式版本、改锁、建标签或发布。D43 的[正式目录 404](../frozen-d43/live.txt)保留为历史结果，D44 未进行线上正式安装。

[主程序构建](https://github.com/suyh1/DevKit/actions/runs/49191113598)、[macOS 检查](https://github.com/suyh1/DevKit/actions/runs/49191113622)、[插件构建](https://github.com/suyh1/DevKit-Plugins/actions/runs/49191101842)和[中继检查](https://github.com/suyh1/DevKit-Plugins/actions/runs/49191101864)均成功。两仓正式发布作业均跳过。本轮不含 NSIS 实装、物理串口、系统 RDP 和外部主机部署。
