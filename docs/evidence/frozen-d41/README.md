# M07 · Windows 同一冻结主程序验收

[主程序 407df71](https://github.com/suyh1/DevKit/commit/407df71a154557d26d0c92aaa6338604a9d09f99) · [插件 1bb74fc](https://github.com/suyh1/DevKit-Plugins/commit/1bb74fc5e5684b7a962fd87d0f8130766305a876) · Windows x64 · Node 24.14.1 · Electron 45 · 2026-12-13

主程序 3.7.0 的独立副本在构建前写入一次性测试公钥。安装程序仅验证摘要。实际桌面用本机固定 Electron 加载打包后的 app.asar，服务使用同一轮的 ZIP 解压运行。目录 D:/myself-project/devkit-v31-backup-20261213/freeze-d41/source/artifacts。两仓均干净，复核前后两仓提交、工作区状态和正式版本锁相同。此测试不发布。

| 构建文件 | 前后 SHA-256 |
| --- | --- |
| desktop-runtime/DevKit-win32-x64/resources/app.asar | 834025c8ed2075254c22f5c987f716bc077a06e0560b98d7ad2f5dcdb5087989 |
| windows-x64/DevKit_3.7.0_x64-setup.exe | 0412af80a63cb56b100306d7f2465f80736e18a6f2f317c6c9b6ae4410f03b3d |
| desktop-runtime/DevKit-win32-x64/DevKit.exe | 136cceb44b9ce5b183f23ca3cf0c8e2412ecdfea18520fc049c9e30d653932cb |
| release-3.7.0/DevKit_ProjectCenter_3.7.0_node24.zip | 2f8158191235f6507eb60ffdd96c50c1063eabd5069bf5530c512773589c34a3 |

[目录 390px](catalog-390.png) · [目录 1360px](catalog-1360.png)。同一签名身份先收藏，再筛选分类、领域，切换英文，导入拆分包后旧筛选匹配两个新类，核对权限、注册项和收藏，切回中文并回滚。首次预检发现搜索框过窄和版本与类别挤在一起，修复后按实际视口复测。

## 逐插件生命周期

[桌面记录](desktop.json)与[独立服务记录](service.json)逐包对比，38 个逻辑插件各自从空环境安装原始版本、升级至临时 9.1.0、停用、重新启用、回滚至原始摘要并卸载。每一步核对所有已声明入口及活动摘要，末尾活动表为空。临时 9.1.0 只改包内版本，功能改动另见代表插件。表中通过仅表示这六步断言通过，不代表真实外设、每项业务或所有平台通过。两端相同的完整摘要在 JSON 中。

| 编号 | 实际包 | 原始 SHA-256 前缀 | 临时升级 SHA-256 前缀 | 两端结果及差异 |
| --- | --- | --- | --- | --- |
| P01 | task-search | 2313720ba059b7bd | 7c6cf10173c4ba34 | 六步通过 |
| P02 | code-format | b4b719bcc2d85e59 | 7fe7708630b3aa37 | 六步通过 |
| P03 | frontend-performance | 455b024886981835 | d33c78202ae21136 | 六步通过 |
| P04 | git | 85dc7271f3e8c014 | cfeb831722d411cc | 六步通过 |
| P05 | java-diagnostics | 0a3aa3c13a75d121 | ad03507c7f628d3e | 六步通过 |
| P06 | project-archive | bd2d4f7243b066dc | 6b87bd0cd4294bb1 | 六步通过 |
| P07 | protobuf | 759a6043421a5f47 | 5891c2fa79b397d4 | 六步通过 |
| P08 | excel | b6fa13295e870c95 | 117dcc97fc2cf318 | 六步通过 |
| P09 | geography | ab0cb3dd88e18fcf | f21937363729f340 | 六步通过 |
| P10 | mock-data | 034c497fc6a7a97e | 261f563de348ec4b | 六步通过 |
| P11 | parquet | 1f938acb9dd7931d | 2d36a441f596ed12 | 六步通过 |
| P12 | db-workbench | 055f7b55585995b8 | 1545b44311f73e25 | 六步通过 |
| P13 | sql-analysis | 8515ca9bce3d1d65 | 53db4b03e8077794 | 六步通过 |
| P14 | sqlite-viewer | 5439c11b61b44ee1 | ca46864bdef2db79 | 六步通过 |
| P15 | font-inspector | e713069062dce319 | ccec00c6c7778662 | 六步通过 |
| P16 | image-tools | 4d849ef0e47b73ce | 72baaa6a0d87c47d | 六步通过 |
| P17 | mermaid | 0079255302bb54ec | 641a2b22a57db9a6 | 六步通过 |
| P18 | svg-optimizer | a8391e4769883fb8 | b29c9e886e2fbb65 | 六步通过 |
| P19 | documents | 09a4a195b70e14c3 | 22465734ea93a106 | 六步通过 |
| P20 | linux-manual | 0512527d9d5ea4eb | 5043f2e3fa06406e | 六步通过 |
| P21 | project-todos | 9971e4aa2f9777e8 | 9aeeda0dbb83de3b | 六步通过 |
| P22 | whiteboard | 758c67bca2e11a93 | 634ee0b8eee1f7e8 | 六步通过 |
| P23 | file-transfer | 06cdbe739d3f3799 | 2546942e3592f86a | 六步通过 |
| P24 | protocol-lab | ebabc22c7c62be27 | 832b312d930c1cef | 六步通过 |
| P25 | relay | aa830835baf7c64c | a7b77bbbeea3a78e | 六步通过 |
| P26 | remote-desktop | 3e58e6005c71faac | 81e9a586e642d3c1 | 六步通过 |
| P27 | telnet | 232a5101946f8012 | 9feef8e24ec87730 | 六步通过 |
| P28 | traffic-proxy | e15d443dcc9bc9b5 | 9869082f710a666f | 六步通过 |
| P29 | audit-release | c860dc93e1db5e6d | 870ce09638b0ce01 | 六步通过 |
| P30 | containers | 9bd81a33becb2e1f | 44843a64998fdc5d | 六步通过 |
| P31 | cron-jobs | 648f5b4c38cedf81 | 0e83aff062e6add2 | 六步通过 |
| P32 | incident-blackbox | 7ef4fb0a58ff2efe | eff69a3f81e99111 | 六步通过 |
| P33 | runbooks | bd191d4668552778 | 7bf5b5324705699a | 六步通过 |
| P34 | terminal-tools | 47713c41b5575f01 | b8906cf44668d19c | 六步通过 |
| P35 | env-vault | fae004d9426a4342 | 4459c490f162cc38 | 六步通过 |
| P36 | fleet-radar | 8dc33f794cfb225a | b501f9059990088a | 六步通过 |
| P37 | serial-driver-win32-x64 | 08fc98df0320e509 | cd835ac60401b252 | 六步通过 |
| P38 | ssh-node-win32-x64 | 0ecd63c5dc06797f | 46a5fb7e6a0ce571 | 六步通过 |

- 单独运行第七章代表用例。桌面 26 次、服务 46 次安装，26 份共同样本逐个核对摘要。[新工具](new-tool.png) 与网页的复写探针命令、帮助、无授权 403、授权后 200 均通过。Mock [10 条](mock-10.png)→[7 条](mock-7.png)，图片 [WebP](image-webp.png)→[PNG](image-png.png)，使用独立签名的 9.0.0 测试版本。归档认证访问通过，未授权及跨用户 403、撤权 401、再次授权本人删除 200、原文件保留。[拒绝](denied-390.png) · [授权](granted-390.png) · [确认](confirm-dialog.png)。
- 11 个主题和 8 个布局包均验证损坏升级被拒绝、有效升级、停用、重新启用、回滚和卸载。桌面 33 种配色组合，网页与快传 144 组（含基础主题）。[组合](combined.png) · [网页](portal-390-dark.png) · [快传](transfer-390-light.png)。
- [分类记录](catalog.json) 对照附录 A 的全部主入口和分类。43 包、58 声明、38 组、53 入口。四种设备筛选保持相同逻辑计数和全部三个远程目标。独立插件导出 1bb74fc 的 62 个归档与联调目录逐包 SHA-256 一致。冻结服务契约与 SDK 规范化换行后相同。C02 按入口过滤正确，合并只出现一次。
- 主程序洁净构建、ZIP 自检、301 测试和核心检索通过。插件洁净构建、开发校验 62 包、139 + 103 项通过，Windows 跳过 Linux 路由和 NAT 两项。两个隔离目录均因缺少另一仓库按预期跳过 posttest 联调。下列数字分跨轮记录。在工作仓库运行 25 项跨仓开发检查（首次未启用时跳过 1 项）、16 项打包、483 + 15 项跨仓测试、两仓文档 8 + 4 项均通过。此前桌面 114 工具入口和恢复全套重跑通过。[布局四平台](https://github.com/suyh1/DevKit/actions/runs/49119054349) · [兼容性四平台](https://github.com/suyh1/DevKit-Plugins/actions/runs/49124571417)。
- 限制与失败。[D36](../frozen-d36/README.md) 的后台过期启动已在锁内取消，测试存储已显式关闭。本轮两端主流程退出码为零，主流程标准错误文件均为空。补充矩阵退出日志另列。本轮 Windows 安装程序未实际安装，未连接真实串口或三种 SSH 远程运行环境。严格扫描仍有 183 行原始命中，[逐行定位与复核](../boundary-review.md)后未发现新增专属绑定。另见[界面和读屏记录](../desktop-34.md)。

## 同一构建补验

| 范围 | 实测 | 证据 |
| --- | --- | --- |
| C01～C10、V05 | 10 项分类测试无跳过。签名类别新增、改名、合并和拆分，回退后原草稿执行通过。拒绝未知能力时明确提示 v99。访客未授权栏目，直接调用 404，名称与链接均查不到。 | [目录](catalog.json) · [升级](evolution.json) · [草稿](draft/draft.json) · [访客](hidden-390.png) |
| V01～V03 | 新插件、项目归档删除权限、Mock 默认和边界、图片后缀与文件头、使用帮助、AVIF 不支持提示。 | [业务四例](v03/checks.json) · [不支持格式](v03/avif-unavailable.png) · [远端](service.json) |
| V04 | 新安装搜索提供者，分别停用搜索和目标。两种宽度核对别名、自然语言、端口数字、主机地址和工具库、全局、总览跳转。 | [搜索记录](search/desktop.json) |
| T01～T11、V06 | 12 套含基础主题。监控 SVG、回环 SSH 终端各 36 组，独立提示 37 次含停用回退，24 张明暗截图。 | [提示](prompts/desktop.json) · [绘制](matrix/matrix.json) · [终端](matrix/terminal.png) · [图表](matrix/chart.png) |
| V07 | 8 个布局包，冲突提示、键盘确认、30 秒后恢复，草稿 220 行，四次返回滚动位置 180 保持。 | [布局](layout/desktop.json) |
| V08 | 拒绝无效主题、未注册组件及无权读取。模拟绘制帧中断后 5053ms 回退，草稿保留，重试成功。向隔离配置注入等同两次中断的启动记录，重载后使用基础界面，停用组合后再次重载正常。 | [恢复](recovery/desktop.json) · [截图](recovery/recovery.png) |
| V09 | 运行中持有真实执行租约时拒绝升级、停用、卸载。重复 ID 与损坏包被拒，旧版继续执行。原样式表卸载，替换、停启、回滚和卸载均核对 DOM 和 CSSOM。 | [运行与损坏](evolution.json) · [样式](draft/styles.json) |
| V10 | Windows 本机桌面与窄屏。四种操作系统托管环境通过 25 个签名插件的 Electron 回归。较早的分栏、多卡片、白板 80 项、读屏另列，Windows 本机 Git 1000 项暂存及窄屏回归通过。 | [运行记录](https://github.com/suyh1/DevKit-Plugins/actions/runs/49124571417) · [专项证据](../desktop-34.md) |

实际加载的 ASAR、独立服务、安装程序及运行时的 SHA-256 见首表。冻结前后哈希表、两仓 HEAD、工作区状态及版本锁的联合记录文件 SHA-256 均为 B565DEAB3D14A883FA6DBEBB7870B87DFFCDCEE38BC81AEE16B7C0926312F71E。额外故障脚本使用新的隔离用户目录。测试脚本修正不进入宿主构建。

## 异常、跳过及范围

- 恢复脚本首次重载受到草稿保护阻拦，终止了该隔离进程。再次运行时启动标记未写入，改在 pagehide 后写入并通过。模拟中断未强制杀死真实用户程序。样式附加测试首次脚本局部变量重名，修正后六步均通过。
- 真实图表和终端全部 72 项通过，附加矩阵退出时记录一条 devkit:lan-hosts 未知页面 IPC 拒绝。未放宽来源校验。回环 SSH 和模拟网关不能证明真实外部设备可用。四平台运行覆盖 19 个外观包及 6 个业务代表包，未在每个平台执行每个插件的全套业务。
- 正式 npm run verify 在 Excel 1.2.0 首个版本与摘要核对处拒绝。正式锁未写入，开发构建通过不计作正式校验成功。线上 V2 目录此前返回 404。按授权未改正式锁、升版、创建标签或发布。严格扫描仍返回非零，保留历史证据并列明全部 183 处命中。
- 本地日志和原始文件保存在 D:/myself-project/devkit-v31-backup-20261213。仅提交脱敏证据，测试信任根、用户配置和临时插件包不提交。验收依据包括 [38 个业务插件逐项表](../business-review.md)。

补验使用同一份解压服务和新隔离用户。共享网页和快传页保持打开，依次验证 11 个原始主题、升级后因摘要变更需要重新授权、恢复授权后读取到新圆角 17px，全部卸载后只剩默认项。两种宽度、三种模式 144 组断言也同时复跑。见[两端实际渲染](live-web.json)。
