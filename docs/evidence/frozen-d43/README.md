# D43 · DevKit V3.1 冻结验收

2026-12-14，按第七至九章及附录 C、D 验收。**77 个编号和六条交付条件均有技术通过证据**。独立发布能力用隔离演练验收。未正式发布，严格扫描及正式目录、正式锁的非零结果见下文。普通插件迭代只改插件仓库。

[永久台账](../../implementation-v3.md) · [验收用例与附件](coverage.json) · [两仓变更文件](changes.json) · [各次命令退出码和跳过原因](tests.json) · [逐文件摘要](proof.json)

## 冻结范围

[主程序 e676e57](https://github.com/suyh1/DevKit/commit/e676e578b8a65b25419e8f7a24c1a8d5684f7d56) 和[插件 0fd8039](https://github.com/suyh1/DevKit-Plugins/commit/0fd8039344fc8781b4067265c34f3b0ed80e1889) 分别独立导出。工作区和独立构建的 62 个包已对照，[清单](inventory.json)含完整键、版本及全部摘要。测试信任根仅替换隔离主程序源码副本的目录公钥。候选、负例、升级和回退测试材料在冻结前由同一临时密钥签名，私钥未落盘。所有测试都使用独立配置目录，未接触生产数据。

Windows x64、Node 24.14.1、Electron 45.0.0、DevKit 3.7.0。根目录 `D:/myself-project/devkit-v31-post42/freeze-d43`，以下前四项相对于 `source/artifacts`。桌面实测用固定 Electron 加载包内 ASAR。另核对打包运行文件和安装程序，未执行 NSIS 安装。服务端加载同次 ZIP 解包目录。详见[服务自检](selfcheck.txt)。

| 文件 | SHA-256 |
| --- | --- |
| `desktop-runtime/DevKit-win32-x64/devkit.exe` | `b7a6ffa5beea3b377ee2e89cf68c995cd747ec9dc207794c6f9b60bcbbce2295` |
| `desktop-runtime/DevKit-win32-x64/resources/app.asar` | `636f1f58b8952b61739334698ce42b0f7c27ac9cc635dac70edb6bd571fbe601` |
| `release-3.7.0/DevKit_ProjectCenter_3.7.0_node24.zip` | `7f38d34bf7d870c5ed88eda5099d8f21d7760909d577dc08c80adbdb25b29dcc` |
| `windows-x64/DevKit_3.7.0_x64-setup.exe` | `44388fd472a207afe95ccbe562215f9bc9d67ed41fcd4e2c13c02c94bd15d7c8` |
| `packages/trust.json` | `0e1be9dd61a577692537556fd387d3e8b8e8be5af2a0420c69093dcff863f4c2` |
| `electron/electron.exe` | `8e84549b05d27d444da2957653200d1e0ac287eff0fc5722b92835b9e0821a59` |
| `node` | `58e74bf02fc5bbacc41dcb8bef089961cd5bddd37830b87784e4fc624d145d1f` |

[前清单](before.json)和[后清单](after.json)各 1151 项，覆盖构建产物、前端 dist、解出的服务、固定 Electron 目录、Node 和测试信任根。两份清单 SHA-256 都是 `14ded37212052a1f1f2a47b9c7f79e53d5cccdb1687e2d028fd9ef737a9f410b`，[逐文件核对](comparison.txt)无增删改。期间未重建或替换主程序。[主仓前](git-toolkit-before.json)与[后](git-toolkit-after.json)、[插件仓前](git-DevKit-Plugins-before.json)与[后](git-DevKit-Plugins-after.json)分别为相同的干净 main。插件仓冻结时含[文件名核对修正](https://github.com/suyh1/DevKit-Plugins/commit/4b6caffbf3ed98c5d017431699ea41d4e7ee7fc6)。冻结期间另在外部目录改进两份验证脚本，结束后以[独立测试提交](https://github.com/suyh1/DevKit-Plugins/commit/9f4d315dff361e4b7bb5d788b0f2aa845e49005a)回写，测试插件包不变。

## 第九章逐条核对

| 条件 | 本轮证据 |
| --- | --- |
| 1 宿主与插件职责 | [七类审计及逐行理由](../boundary-d43.md)、[提交后比对](review.json)和[同名真实签名包](namesakes/desktop.json)。alpha 与 beta 的局部工具、工作区均叫 mirror，分别执行得到 [alpha hello](namesakes/alpha-tool.png)、[beta hello](namesakes/beta-tool.png)，重装倒序、收藏、停启和卸载均验证。18 个服务包通过签名表声明 211 个操作。虚构 SDK 工具、工作区、协议、搜索和运行时验证见 [test:host](../../../tests/sdk-examples.host.mjs) 与 [CI](platforms.json)。[旧签名原件](legacy.txt) 43 条零可执行，带或不带基础目录均拒绝。 |
| 2 两仓可独立交付 | 两棵无相邻项目的源码分别安装、测试和构建。插件全量开发验签材料、[隔离发布模拟](simulation.txt)和[恢复机制](../delivery-rehearsal.md)通过，未写生产。宿主端[独立工作流](https://github.com/suyh1/DevKit/actions/runs/49134353297)、[插件开发构建](https://github.com/suyh1/DevKit-Plugins/actions/runs/49134361982)通过。 |
| 3 业务迁移 | 下表的 38 个插件[桌面](out1/desktop.json)与[服务端](service.json)各执行 228 步并对照版本和 SHA。逐插件业务结果结合[原有用例](../business-review.md)和本轮四平台全部目录实测复核。平台限制单列。 |
| 4 分类可演进 | [分类用例 10/10](taxonomy.txt)、[四平台筛选](inventory.json)、[类别演进](evolution.json)、[分拆与未保存草稿](draft/draft.json)。更改名称、标签与分类不更改授权，4 次越权均拒绝。完整入口隐藏后访客搜索和直达均拒绝。 |
| 5 无插件与外观扩展 | 空桌面和服务启动，11 个主题、8 个 UI 包逐个核对。实际[组合](out1/combined.png)、[部分替换](layout-bundle/proposal.png)、[故障定位](layout-bundle/local-recovery.png)、[重启](layout-bundle/desktop-restart.json)、[明暗分选](pair/desktop.json)和[访客撤权](access/desktop.json)均验证。 |
| 6 冻结后的增量变化 | [隔离在线源](online.json)从初始清单增加此前未知的 probe-623a6bb5b7d94a1988baa069ed66834d，安装、命令、撤权、停启、功能升级、失败和回退通过。目录与包各模拟断网、超限、损坏，6 次失败后原版本仍可用。实测[新入口](out1/new-tool.png)、[访问拒绝](web/probe-denied.png)、[授权](web/probe-granted.png)及下列功能变化。 |

## 四平台与限制

[四平台联调](https://github.com/suyh1/DevKit-Plugins/actions/runs/49134391163)全部通过。每个平台检出同一主程序提交，独立安装、单测、构建插件并真实运行 Electron。57 个目录、59 个适用包、26 个工具示例、18 个工作区、47 组 390/1360 像素检查。各平台另 3 个驱动属于其他平台。共 236 条导入摘要与独立构建一致。[逐作业提取](platforms.json)保留真实架构、包摘要、用例名、跳过名、验证结果与日志链接。表中列出各套件各自的数字，避免将重复执行相加当作不同用例。

| CI 系统 | 插件 npm test | test:host | test:services | test:integration | 平台专项 |
| --- | --- | --- | --- | --- | --- |
| [Windows x64](https://github.com/suyh1/DevKit-Plugins/actions/runs/49134391163/job/151144698502) | 159 + 104 通过，跳 2 | 483 + 17 通过 | 77 通过，跳 2 | 12 通过 | 运行时回环 |
| [Linux amd64](https://github.com/suyh1/DevKit-Plugins/actions/runs/49134391163/job/151144698597) | 158 + 104 通过，跳 3 | 483 + 17 通过 | 76 通过，跳 3 | 12 通过 | 原生 PTY、运行时回环 |
| [Linux ARM64](https://github.com/suyh1/DevKit-Plugins/actions/runs/49134391163/job/151144698271) | 158 + 104 通过，跳 3 | 483 + 17 通过 | 76 通过，跳 3 | 12 通过 | 原生 PTY、运行时回环 |
| [macOS Apple Silicon](https://github.com/suyh1/DevKit-Plugins/actions/runs/49134391163/job/151144698545) | 158 + 104 通过，跳 3 | 483 + 17 通过 | 76 通过，跳 3 | 12 通过 | Apple Silicon 真实窗口 |

- [主仓平台与恢复](https://github.com/suyh1/DevKit/actions/runs/49134353145)在上述四个平台均成功。Windows 的 5 组分别通过 6、77、28、15、12，跳过 0、2、1、0、0。另三平台通过 6、76、28、15、12，跳过 0、3、1、0、0。Windows 跳 Linux 路由与 NAT，另三平台跳 Windows 路由发现、PowerShell 和转发。每个平台都跳过真实正式库用例，未以隔离目录代替生产有效性。
- [共享工作区与服务](https://github.com/suyh1/DevKit-Plugins/actions/runs/49134386305)在四平台分别验证 28 个栏目，读者、编辑者和桌面主机中断恢复均实测 1340、390 像素。另一个隔离作业真实验证 Redis、MySQL、PostgreSQL 恢复及 Docker Compose 启停 Nginx，2/2。本机缺这些隔离服务，未以本机跳过计为通过。
- Windows 冻结构建与其他平台的独立 CI 构建分列。Linux 两架构各 2 轮原生驱动与 PTY 通信，每轮 23 字节，枚举为样本。Windows、Linux x64 和 Linux ARM64 的 SSH 运行时分别在相同架构上真实回环执行，macOS 无该目标包。未接用户实物串口、未操作系统 RDP 客户端、未向外部主机部署或实装 NSIS。见 [Windows 回环](ssh.json) 与 [CI 记录](platforms.json)。

## 业务、权限及异常

- V01～V03 由同一冻结桌面和服务验证。新入口复写 hello 输出 hellohello。访客原账户省略新增删除权限仍能创建和下载，删除 403，旧会话 401，跨账号 403，撤权后再登录 403，重新授权本人删除 200，源文件保留。见[确认窗口](web/confirm-dialog.png)和[26 个访客步骤](service.json)。[Mock 默认 10](out1/mock-10.png)改为 [7](out1/mock-7.png)，上限 1000 改为 37。图像实际保存从 [WebP](out1/image-webp.png) 到 [PNG](out1/image-png.png)，文件名、文件头、[帮助](biz/checks.json)及[平台不支持 AVIF 提示](biz/avif-unavailable.png)与包一致。
- V04～V05 [搜索](search/desktop.json)覆盖名称、别名、自然语言、禁用目标、卸载搜索提供方、端口 9020/9031/9017 和主机参数，[离线目录](out1/catalog-390.png)验证分类、语言、收藏和权限。V09 另核对[执行租约与重复、损坏、版本拒绝](evolution.json)、[草稿和样式回收](draft/draft.json)。
- V06 由 [33 组可选主题模式](out1/desktop.json)、[41 次独立提示](prompts/desktop.json)、[72 组图表与终端及 8 项更新](matrix/matrix.json)和[网页与快传](service.json)验证。网页 144 组，11 项运行时更新均重新取得授权。分别验证[离线商店明暗样例](pair/signed-appearance-shop-mobile.png)、[缺失安装提示](pair/missing-theme.png)、[设置预览](pair/pair-trial.png)、[取消和 30 秒超时](pair/desktop.json)、[另一进程恢复](pair/desktop-restart.json)及[同名提供方](access/namesake-palettes.png)。同 ID、同模式的[图表](matrix/chart-updated.png)与[终端](matrix/terminal-updated.png)升级后变色，回滚恢复原配色。
- V07～V08 验证[六区域组合和取消、撤销、拒绝、写失败](layout-bundle/desktop.json)，故障后只停用问题区域，保留主题、两个状态、两个组件及其余区域。220 行草稿滚动位置 180、焦点、顶部与浮动导航、[窄屏抽屉](layout-bundle/drawer.png)和快捷恢复通过。[全局恢复](recovery/desktop.json)模拟两次启动中断，实际阻塞 5023ms 后回退。
- V10 [键盘和视口实测](scale/checks.json)覆盖 1360、820、390 像素，140 字符目录、57 项首末勾选、批量按钮及桌面三列。用 1 条与上限 1000 条数据分别核对[分栏](scale/mock-1000-1360.png)和[窄屏](scale/result-1000-390.png)输入、结果、焦点、可点击范围及横向溢出。保留[历史辅助功能实测](../desktop-34.md)。

## 38 个业务插件

桌面和解出的服务各执行安装、升级至测试修订 9.1.0、停用、重新启用、回滚、卸载。每步核对启用状态、已登记入口和摘要。表中给出摘要前 16 位，完整值见 [service.json](service.json)。本轮四平台回归的通过项和跳过项见上表和[作业明细](platforms.json)。P37、P38 本表只指 Windows 冻结所用变体。功能升级另看 V02、V03 和隔离发布演练。

| 编号 | 实测包 | 原版 | 原摘要 | 升级摘要 | 双端六步 |
| --- | --- | --- | --- | --- | --- |
| P01 | task-search | 1.2.0 | 2313720ba059b7bd | 7c6cf10173c4ba34 | 一致 |
| P02 | code-format | 1.2.0 | b4b719bcc2d85e59 | 7fe7708630b3aa37 | 一致 |
| P03 | frontend-performance | 1.2.0 | 455b024886981835 | d33c78202ae21136 | 一致 |
| P04 | git | 1.2.0 | 1a0c111c3e99a964 | 50f96c6e47440897 | 一致 |
| P05 | java-diagnostics | 1.2.0 | 0a3aa3c13a75d121 | ad03507c7f628d3e | 一致 |
| P06 | project-archive | 1.2.0 | 797f9f9b144b760d | 30cc481475ff4ef3 | 一致 |
| P07 | protobuf | 1.2.0 | 759a6043421a5f47 | 5891c2fa79b397d4 | 一致 |
| P08 | excel | 1.2.0 | b6fa13295e870c95 | 117dcc97fc2cf318 | 一致 |
| P09 | geography | 1.2.0 | ab0cb3dd88e18fcf | f21937363729f340 | 一致 |
| P10 | mock-data | 1.2.0 | 83622d43acd7aa6a | fbc5209837451f06 | 一致 |
| P11 | parquet | 1.2.0 | 1f938acb9dd7931d | 2d36a441f596ed12 | 一致 |
| P12 | db-workbench | 1.2.0 | 30ba7e28c1710063 | 222fb62e424efb84 | 一致 |
| P13 | sql-analysis | 1.2.0 | 8515ca9bce3d1d65 | 53db4b03e8077794 | 一致 |
| P14 | sqlite-viewer | 1.2.0 | 5439c11b61b44ee1 | ca46864bdef2db79 | 一致 |
| P15 | font-inspector | 1.2.0 | e713069062dce319 | ccec00c6c7778662 | 一致 |
| P16 | image-tools | 1.2.0 | 4d849ef0e47b73ce | 72baaa6a0d87c47d | 一致 |
| P17 | mermaid | 1.2.0 | 0079255302bb54ec | 641a2b22a57db9a6 | 一致 |
| P18 | svg-optimizer | 1.2.0 | a8391e4769883fb8 | b29c9e886e2fbb65 | 一致 |
| P19 | documents | 1.2.0 | 5489f986795688e2 | afb7920bd76c2811 | 一致 |
| P20 | linux-manual | 1.2.0 | 0512527d9d5ea4eb | 5043f2e3fa06406e | 一致 |
| P21 | project-todos | 1.2.0 | 400e43f70c9821b0 | 8107eac2ae5e9429 | 一致 |
| P22 | whiteboard | 1.2.0 | 053eaea96e07ddbe | 181ae105865bcf51 | 一致 |
| P23 | file-transfer | 1.2.0 | 06cdbe739d3f3799 | 2546942e3592f86a | 一致 |
| P24 | protocol-lab | 1.2.0 | 776229da3bf16598 | 5a109fcdbe101b9f | 一致 |
| P25 | relay | 1.2.0 | 58bf492a2356580a | 8db4f26b22d2e7ae | 一致 |
| P26 | remote-desktop | 1.2.0 | 921f593baec1d392 | 4eb57a53a09d3167 | 一致 |
| P27 | telnet | 1.2.0 | 232a5101946f8012 | 9feef8e24ec87730 | 一致 |
| P28 | traffic-proxy | 1.2.0 | ccaae6a3964599c1 | 4a83002c5533f128 | 一致 |
| P29 | audit-release | 1.2.0 | 32e298165c553cdc | 0c766b17351f6341 | 一致 |
| P30 | containers | 1.2.0 | a11a171893b745ae | 5aec723b4742814d | 一致 |
| P31 | cron-jobs | 1.2.0 | 3a5b36ed0c7d20c9 | 7306225688214235 | 一致 |
| P32 | incident-blackbox | 1.2.0 | 9e2f622e5052c174 | 8fe12f4014410d8b | 一致 |
| P33 | runbooks | 1.2.0 | 00524254bf4c00de | b1976d24e5d7fa18 | 一致 |
| P34 | terminal-tools | 1.2.0 | ff3c36eb525a4ac7 | 9791f90b24317872 | 一致 |
| P35 | env-vault | 1.2.0 | 69844510fa0e6c46 | 23c608ece8698ab9 | 一致 |
| P36 | fleet-radar | 1.2.0 | 48afaa51a6bbff8d | e2c690c8a163269d | 一致 |
| P37 | serial-driver-win32-x64 | 1.2.0 | 08fc98df0320e509 | cd835ac60401b252 | 一致 |
| P38 | ssh-node-win32-x64 | 1.2.0 | 0ecd63c5dc06797f | 46a5fb7e6a0ce571 | 一致 |

## 外观逐项

每个外观包都验证损坏拒绝、9.0.0 临时升级和回退。11 个主题另在桌面升级到 9.1.0，实测设置面板圆角为 17px，回滚并卸载。UI 安装后需另行选择，重新安装不继承已撤销授权。

| 编号 | 包 | 主题样例或 UI 挂载点 | 版本 | 回退摘要 |
| --- | --- | --- | --- | --- |
| T04 | theme-brutalist | [浅](prompts/brutalist-light.png) · [深](prompts/brutalist-dark.png) | 1.0.0 | 77c5efaa3f4174d4 |
| T10 | theme-cyber | [浅](prompts/cyber-light.png) · [深](prompts/cyber-dark.png) | 1.0.0 | 4db701c3d85c25e8 |
| T03 | theme-editorial | [浅](prompts/editorial-light.png) · [深](prompts/editorial-dark.png) | 1.0.0 | d5a7634825ac453e |
| T06 | theme-glass | [浅](prompts/glass-light.png) · [深](prompts/glass-dark.png) | 1.0.0 | 1281d8aee6078c38 |
| T07 | theme-gradient | [浅](prompts/gradient-light.png) · [深](prompts/gradient-dark.png) | 1.0.0 | 821946f9a540dbee |
| T01 | theme-minimal | [浅](prompts/minimal-light.png) · [深](prompts/minimal-dark.png) | 1.0.0 | 2bcfac68f68410e6 |
| T09 | theme-nord | [浅](prompts/nord-light.png) · [深](prompts/nord-dark.png) | 1.0.0 | ea9ba420f47d92a4 |
| T02 | theme-organic | [浅](prompts/organic-light.png) · [深](prompts/organic-dark.png) | 1.0.0 | b3c8cc165c93ff90 |
| T08 | theme-retro | [浅](prompts/retro-light.png) · [深](prompts/retro-dark.png) | 1.0.0 | b8411686ef675d55 |
| T05 | theme-soft | [浅](prompts/soft-light.png) · [深](prompts/soft-dark.png) | 1.0.0 | 8846dbbf6e5a71b6 |
| T11 | theme-sunset | [浅](prompts/sunset-light.png) · [深](prompts/sunset-dark.png) | 1.0.0 | e0681ab2e017d4fc |
| M03 / V07 | ui-accent-card | tool.card | 1.0.0 | 83dd3a7931ba831f |
| M03 / V07 | ui-favorites-widget | overview.widgets | 1.0.0 | 110fa7dc1bda7958 |
| M03 / V07 | ui-recent-widget | overview.widgets | 1.0.0 | d2fd7cf362cbd072 |
| M03 / V07 | ui-right-frame | shell.layout | 1.0.0 | 83749cac31121b98 |
| M03 / V07 | ui-roomy-navigation | shell.navigation | 1.0.0 | 5aef0d24c1cb8262 |
| M03 / V07 | ui-side-navigation | shell.navigation | 1.0.0 | d4c4d23d70892215 |
| M03 / V07 | ui-stack-overview | overview.layout | 1.0.0 | 4e5ed45af5ead226 |
| M03 / V07 | ui-tab-counter | shell.status | 1.0.0 | 7c8cfab10ee30e2d |

## 失败与复跑

1. D42 的 [IPC 拒绝](ipc-before.txt)来自退出期间仍在读取终端。先断开会话，等待在途请求和连接清零，再检查三个轮询间隔。来源校验未改。[本次终端日志](terminal.txt)为 267 次读取、1 次关闭、0 次拒绝、0 在途、0 连接。早期诊断进程遇到控制台 EPIPE，现由 Node 等待子进程并直写文件，异常记入 fatal，标准错误非空也判失败。
2. [记录](tests.json)保留首次文件名大小写失败、search 失败和 scale2 超时。文件名检查修正后才写入冻结前清单。无目录时按通用提示验证，保留目录已知时的签名名称断言，search2 通过。scale1 返回成功但截图落后一帧，scale2 隐藏窗口调试器截图超时，scale3 等待稳定帧并直接校验输入值和数组条数。归档 search、scale 分别取 search2、scale3。失败原件在本次隔离根及其上级，未覆盖。
3. 两项 npm 严格扫描均退出 1，42 文件 180 行。逐行核对所得 99 条历史资料、4 条公共适配声明、77 条现行代码和文档匹配，另有 3 条原命中已移出。[原始报告](../boundary-d43.txt)和[逐项理由](../boundary-d43.md)保留，未扩大豁免。提交后再核对全部 757 份文本摘要及 1568 条补查上下文，增量新增 0。[远端门禁](https://github.com/suyh1/DevKit/actions/runs/49134353225)成功。
4. [独立交付演练](simulation.txt)7/7。用本地模拟 gh 与模拟资产库执行 V1 至 V2、初次归档 62 包、后续每轮仅 1 包变更、同版换摘要拒绝、故障恢复、重试及更高版本回退。Mock 7 条回到 10 条，主题及导航也分别单包变更。演练中的 published 仅表示模拟写入。[正式锁校验](lock-refusal.txt)仍在 Excel 1.2.0 首个不匹配失败，43 包同版本不同摘要、19 包未入锁，见[逐包对照](review.json)。[正式目录只读请求](live.txt)为 HTTP 404，未进行真实线上安装，未升正式版本、修改正式锁、创建标签或执行正式发布。
5. Windows 无相邻源码副本分别 npm ci --ignore-scripts。宿主 npm test 316、文档 8、发行检查 16，单独 test:dev-plugins 34 通过 1 跳过，显式双仓及 UI 开关后 35/35。插件 npm test 159 + 104 通过，2 个 Linux 专用跳过。文档 4 通过。两边 posttest 均因独立目录跳过。另跑真实联调及[变更目录界面](joint.txt)，详见[命令记录](tests.json)与[永久台账](../../implementation-v3.md)。

## 离线复查

在插件仓库运行 `node docs/evidence/frozen-d43/check.mjs` 核对归档文件摘要、两仓状态、双端六步、实际平台导入摘要和 77 项证据。此命令检查已有记录，不会重新运行应用。

新建测试轮次时使用全新的隔离路径。按附录 C 构建两仓，先运行 `node scripts/desktop-fixtures.mjs <packages> --matrix` 生成一次临时材料。仅在宿主隔离源码副本设置测试公钥，运行 build、package-project-server、package-desktop 和 check-project-server，固定测试运行时。按 [frozen-files.mjs](../../../scripts/frozen-files.mjs) 记录冻结前后清单。设置 DEVKIT_MATRIX_PACKAGES、DEVKIT_PROBE_PACKAGES、DEVKIT_TEST_ELECTRON 和 DEVKIT_PORTAL_EVIDENCE，运行 test-frozen.mjs 的 --appearance --portal、frozen-delivery、frozen-inventory、frozen-catalog-evolution、runtime-probe、taxonomy.test。桌面用 [run-isolated-electron.mjs](../../../scripts/run-isolated-electron.mjs) 启动 frozen-desktop 及独立矩阵、草稿、帮助和大列表脚本。除明示的 --resume-theme-pair 和 --resume-layout-bundle 外，每个进程都使用新的空输出目录。不得将预签名材料或信任根写入生产配置。
