# M07 冻结验收 D42

2026-12-13，Windows x64，Node 24.14.1，Electron 45。[主程序 407df71](https://github.com/suyh1/DevKit/commit/407df71a154557d26d0c92aaa6338604a9d09f99) · [插件测试 2c8d1d7](https://github.com/suyh1/DevKit-Plugins/commit/2c8d1d7fc4e2d87e4d3226d1ce64c0eb3e7f212b) · [上轮 D41](../frozen-d41/README.md)。

D41 的临时私钥未保存。为增加桌面主题升级样本，使用相同源码、全新隔离目录和一次性公钥构建 D42，全部冻结项目在 D42 重跑。四项哈希仅在同一轮内比较。产物目录为 D:/myself-project/devkit-v31-backup-20261213/freeze-d42/source/artifacts，版本 3.7.0。桌面实际运行固定 Electron 加载打包的 app.asar，独立服务使用同轮 ZIP 解压件。安装程序和打包的 DevKit.exe 仅验摘要，未安装到用户配置。

| 文件 | 安装前与全部操作后的 SHA-256 |
| --- | --- |
| app.asar | dbf8b56a0ece9aac26f131b7bbc2fe8552ee67bd0eac8af49a0f3c9e0e4d370e |
| DevKit_3.7.0_x64-setup.exe | 2d82e8911433c774906da1d9f89339a5db918bcd1d24865b34f4ff85c767abd5 |
| DevKit.exe | 560baa4e683c517853abc1c7ebe8b6f7b8a0e1d696c4a8152c62e69400611600 |
| DevKit_ProjectCenter_3.7.0_node24.zip | 9b2d3644343205743a065455c2dcc1055fafb1c8a9ff987cbb7019e9ab262439 |

两份 PowerShell 文件摘要表的 SHA-256 均为 2861e4321f0f1202d9cc6a3be92e86a7628b300832a366e967bbe54a1569d529。另在[桌面](out1/desktop.json)和[服务](service.json)进程内逐个比较前后摘要。两端共用的 26 份代表样本按 ID、版本和包 SHA-256 核对一致。独立构建的 62 个插件与联调目录逐包比较相同，D42 提取的契约与 SDK 规范化换行后一致。主程序从单独 git archive 导出，构建前仅置入测试公钥，构建后没有修改主程序。冻结期间插件仓库仅提交测试脚本和证据，主程序提交未变化，正式锁未改。

## 实测结果

10 组脚本退出码全部为 0，无跳过。完整记录在对应链接中。

- [桌面主流程](out1/desktop.json)和[服务主流程](service.json)从空环境开始。V01 [新工具](out1/new-tool.png)、CLI、帮助、访客页面。V02 [未授权](web/denied-390.png)、[授权](web/granted-390.png)、[确认](web/confirm-dialog.png)，下载 200，跨账户 403，撤权 401，再次授权后本人删除 200，保留源文件。V03 另测[实际文件与帮助](v03/checks.json)，Mock [10](out1/mock-10.png)→[7](out1/mock-7.png)，[WebP](out1/image-webp.png)→[PNG](out1/image-png.png)，[不支持 AVIF](v03/avif-unavailable.png)。
- V04 [检索](search/desktop.json)检查 390 和 1360 像素下按名称、别名和输入跳转、停用和卸载。V05 [目录核对](catalog.json)含 43 个业务包、58 声明、38 逻辑插件和 53 入口。附录 B 分类测试 10/10，另测[改名、合并、v99 拒绝和授权](evolution.json)，[拆分及草稿](draft/draft.json)、[访客不可见](web/hidden-390.png)、语言和收藏。[窄屏](out1/catalog-390.png) · [桌面](out1/catalog-1360.png)。
- V06 桌面 33 组可选主题模式，另含基础主题、[37 次独立提示](prompts/desktop.json)、[72 组实际绘制](matrix/matrix.json)，包括[终端](matrix/terminal.png)和[图表](matrix/chart.png)。[桌面升级](themes/desktop.json)按每个主题实际测量设置面板圆角变为 17px、回滚后恢复原值、卸载后回到默认。[实图](themes/theme-updated.png)。[共享网页](web/portal-390-dark.png)和[快传页](web/transfer-390-light.png)共 144 组。保持浏览器会话，11 个主题升级后旧授权均失效，重新授权后实际读取到 17px，全部卸载后回到默认。见 service.json 的 browserThemes.live。
- V07 [界面组合](layout/desktop.json)和[截图](out1/combined.png)。冲突、键盘、30 秒试用、保存失败和恢复后，220 行草稿与滚动位置 180 均保留。V08 [异常恢复](recovery/desktop.json)和[界面](recovery/recovery.png)。绘制中断 5081ms 回退，保留草稿并重试。模拟两次非正常启动的持久记录后重载，永久停用后再次重载。未主动让用户程序崩溃。
- V09 [执行租约、重复和损坏](evolution.json)、[样式表与草稿](draft/draft.json)和下表。V10 Windows 实测及[四平台托管联调](https://github.com/suyh1/DevKit-Plugins/actions/runs/49126134242)均通过。长列表、分栏、读屏与历史失败见[专项](../desktop-34.md)。四平台 CI 是相同主程序提交的独立构建，每平台实际联调 6 个业务代表和 19 个外观包。未将 Windows 产物当作其他平台实测。

## 业务包双端对照

每项均逐步核对安装、升级、停用、重新启用、回滚和卸载后的活动入口与摘要。展示摘要前 16 位，完整记录在 desktop.json 的 matrix 事件和 service.json 的 matrix 数组。临时 9.1.0 仅变更业务包版本。归档、Mock、图片功能差异另用 9.0.0 实测。各项业务、权限和环境差异见[业务表](../business-review.md)。

| 编号 | 测试包 | 原始版本 | 原始摘要 | 9.1.0 摘要 | 双端六步 |
| --- | --- | --- | --- | --- | --- |
| P01 | task-search | 1.2.0 | 2313720ba059b7bd | 7c6cf10173c4ba34 | 一致 |
| P02 | code-format | 1.2.0 | b4b719bcc2d85e59 | 7fe7708630b3aa37 | 一致 |
| P03 | frontend-performance | 1.2.0 | 455b024886981835 | d33c78202ae21136 | 一致 |
| P04 | git | 1.2.0 | 85dc7271f3e8c014 | cfeb831722d411cc | 一致 |
| P05 | java-diagnostics | 1.2.0 | 0a3aa3c13a75d121 | ad03507c7f628d3e | 一致 |
| P06 | project-archive | 1.2.0 | bd2d4f7243b066dc | 6b87bd0cd4294bb1 | 一致 |
| P07 | protobuf | 1.2.0 | 759a6043421a5f47 | 5891c2fa79b397d4 | 一致 |
| P08 | excel | 1.2.0 | b6fa13295e870c95 | 117dcc97fc2cf318 | 一致 |
| P09 | geography | 1.2.0 | ab0cb3dd88e18fcf | f21937363729f340 | 一致 |
| P10 | mock-data | 1.2.0 | 034c497fc6a7a97e | 261f563de348ec4b | 一致 |
| P11 | parquet | 1.2.0 | 1f938acb9dd7931d | 2d36a441f596ed12 | 一致 |
| P12 | db-workbench | 1.2.0 | 055f7b55585995b8 | 1545b44311f73e25 | 一致 |
| P13 | sql-analysis | 1.2.0 | 8515ca9bce3d1d65 | 53db4b03e8077794 | 一致 |
| P14 | sqlite-viewer | 1.2.0 | 5439c11b61b44ee1 | ca46864bdef2db79 | 一致 |
| P15 | font-inspector | 1.2.0 | e713069062dce319 | ccec00c6c7778662 | 一致 |
| P16 | image-tools | 1.2.0 | 4d849ef0e47b73ce | 72baaa6a0d87c47d | 一致 |
| P17 | mermaid | 1.2.0 | 0079255302bb54ec | 641a2b22a57db9a6 | 一致 |
| P18 | svg-optimizer | 1.2.0 | a8391e4769883fb8 | b29c9e886e2fbb65 | 一致 |
| P19 | documents | 1.2.0 | 09a4a195b70e14c3 | 22465734ea93a106 | 一致 |
| P20 | linux-manual | 1.2.0 | 0512527d9d5ea4eb | 5043f2e3fa06406e | 一致 |
| P21 | project-todos | 1.2.0 | 9971e4aa2f9777e8 | 9aeeda0dbb83de3b | 一致 |
| P22 | whiteboard | 1.2.0 | 758c67bca2e11a93 | 634ee0b8eee1f7e8 | 一致 |
| P23 | file-transfer | 1.2.0 | 06cdbe739d3f3799 | 2546942e3592f86a | 一致 |
| P24 | protocol-lab | 1.2.0 | ebabc22c7c62be27 | 832b312d930c1cef | 一致 |
| P25 | relay | 1.2.0 | aa830835baf7c64c | a7b77bbbeea3a78e | 一致 |
| P26 | remote-desktop | 1.2.0 | 3e58e6005c71faac | 81e9a586e642d3c1 | 一致 |
| P27 | telnet | 1.2.0 | 232a5101946f8012 | 9feef8e24ec87730 | 一致 |
| P28 | traffic-proxy | 1.2.0 | e15d443dcc9bc9b5 | 9869082f710a666f | 一致 |
| P29 | audit-release | 1.2.0 | c860dc93e1db5e6d | 870ce09638b0ce01 | 一致 |
| P30 | containers | 1.2.0 | 9bd81a33becb2e1f | 44843a64998fdc5d | 一致 |
| P31 | cron-jobs | 1.2.0 | 648f5b4c38cedf81 | 0e83aff062e6add2 | 一致 |
| P32 | incident-blackbox | 1.2.0 | 7ef4fb0a58ff2efe | eff69a3f81e99111 | 一致 |
| P33 | runbooks | 1.2.0 | bd191d4668552778 | 7bf5b5324705699a | 一致 |
| P34 | terminal-tools | 1.2.0 | 47713c41b5575f01 | b8906cf44668d19c | 一致 |
| P35 | env-vault | 1.2.0 | fae004d9426a4342 | 4459c490f162cc38 | 一致 |
| P36 | fleet-radar | 1.2.0 | 8dc33f794cfb225a | b501f9059990088a | 一致 |
| P37 | serial-driver-win32-x64 | 1.2.0 | 08fc98df0320e509 | cd835ac60401b252 | 一致 |
| P38 | ssh-node-win32-x64 | 1.2.0 | 0ecd63c5dc06797f | 46a5fb7e6a0ce571 | 一致 |

## M03、V07 独立布局包

各包的签名声明、版本和回退摘要见[服务记录](service.json)的 visual 及各插件 plugin.json。全部拒绝损坏升级、通过有效升级、停用、再启用、回滚至下列原始摘要和卸载。

| 包 | 声明区域与入口 | 原始版本 | 测试升级 | 回滚 SHA-256 前缀 |
| --- | --- | --- | --- | --- |
| ui-accent-card | tool.card / accent-card | 1.0.0 | 9.0.0 | 83dd3a7931ba831f |
| ui-favorites-widget | overview.widgets / favorites-widget | 1.0.0 | 9.0.0 | 110fa7dc1bda7958 |
| ui-recent-widget | overview.widgets / recent | 1.0.0 | 9.0.0 | d2fd7cf362cbd072 |
| ui-right-frame | shell.layout / right-frame | 1.0.0 | 9.0.0 | 83749cac31121b98 |
| ui-roomy-navigation | shell.navigation / roomy-navigation | 1.0.0 | 9.0.0 | 5aef0d24c1cb8262 |
| ui-side-navigation | shell.navigation / side-navigation | 1.0.0 | 9.0.0 | d4c4d23d70892215 |
| ui-stack-overview | overview.layout / stack-overview | 1.0.0 | 9.0.0 | 4e5ed45af5ead226 |
| ui-tab-counter | shell.status / tab-counter | 1.0.0 | 9.0.0 | 7c8cfab10ee30e2d |

## 复跑和限制

使用插件 scripts/desktop-fixtures.mjs 的 --matrix 参数生成临时签名材料。冻结前用其 trust.json 设置隔离源码副本的测试公钥。运行 npm run build、独立服务及 Windows 打包、自检和 npm test。301 项通过，posttest 因隔离目录不存在相邻仓库而跳过。单独的联调及其他平台结果见上文。

固定 Electron 依次向 scripts/frozen-desktop.cjs 提供 packages、ASAR、安装程序、DevKit.exe、ZIP、全新输出路径，分别运行主流程、--theme-updates、--prompts、--recovery、--layout-review、--search。另对该构建执行 frozen-catalog-draft.cjs、frozen-business-help.cjs、frozen-render-matrix.cjs。令 DEVKIT_MATRIX_PACKAGES 指向 packages，DEVKIT_PROBE_PACKAGES 指向其 after，DEVKIT_PORTAL_EVIDENCE 指向独立输出路径，DEVKIT_TEST_ELECTRON 指向固定 Electron。用 node scripts/test-frozen.mjs 依次传入解压目录、安装程序、ASAR、ZIP、DevKit.exe、--appearance 和 --portal。另用解压目录运行 frozen-catalog-evolution.mjs 和 runtime-probe.mjs，执行 node --test tests/taxonomy.test.mjs。所有测试仅使用本机隔离目录和回环连接。

附加图表和终端矩阵退出时重复出现一次 devkit:lan-hosts 未知页面 IPC 拒绝。未放宽安全校验。其他九组标准错误为空。[串口原生收发](../serial-loopback.md)使用 Linux PTY，[SSH 执行](../runtime-probe.md)使用三种原生架构和真实回环会话。未覆盖外部主机部署及物理串口。正式校验拒绝 Excel 1.2.0 开发包，在线 V2 目录此前 404。严格扫描仍返回非零，[183 处词法命中](../boundary-review.md)按现有规则无新增。没有执行正式发布。
