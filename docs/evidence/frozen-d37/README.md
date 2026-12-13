# M07 · Windows 同一冻结主程序验收

[主程序 93b41b8](https://github.com/suyh1/DevKit/commit/93b41b824053232963f238d81db6a7d93a93b892) · [插件 b4657b1](https://github.com/suyh1/DevKit-Plugins/commit/b4657b1e7a488e3ba8ad9fb4d4927d20d1d680e8) · Windows x64 · Node 24.14.1 · Electron 45 · 2026-12-13

主程序 3.7.0 的独立副本在构建前写入一次性测试公钥。安装程序仅验证摘要。实际桌面用本机固定 Electron 加载打包后的 app.asar，服务使用同一轮的 ZIP 解压运行。目录 D:/myself-project/devkit-v31-backup-20261213/freeze-d37/source/artifacts。两仓均干净，复核前后两仓提交、工作区状态和正式版本锁相同。此测试不发布。

| 构建文件 | 前后 SHA-256 |
| --- | --- |
| desktop-runtime/DevKit-win32-x64/resources/app.asar | d2f50b0ad81960955084a5311baf7676390211c9449a26e331e7cc8fe66320fb |
| windows-x64/DevKit_3.7.0_x64-setup.exe | f74d55e166d318902f3a29dddf30d3931bacde026c8ea6414036756c48b4602c |
| desktop-runtime/DevKit-win32-x64/DevKit.exe | 6022057bf0f0b1be307efc3be172fb692f9bc6d902800186ca3485759981d362 |
| release-3.7.0/DevKit_ProjectCenter_3.7.0_node24.zip | bcb8e5597cd54bed1377f88f1e87e8739fae249a4836b688d2b66bd94813d681 |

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
- [分类记录](catalog.json) 对照附录 A 的全部主入口和分类。43 包、58 声明、38 组、53 入口。四种设备筛选保持相同逻辑计数和全部三个远程目标。独立插件导出 a58e137 的 62 个归档与联调目录逐包 SHA-256 一致。冻结服务契约与 SDK 规范化换行后相同。C02 按入口过滤正确，合并只出现一次。
- 主程序洁净构建、ZIP 自检、298 测试和核心检索通过。插件洁净构建、开发校验 62 包、138 + 103 项通过，Windows 跳过 Linux 路由和 NAT 两项。两个隔离目录均因缺少另一仓库按预期跳过 posttest 联调。另在工作仓库运行 25 项跨仓开发检查（首次未启用时跳过 1 项）、16 项打包、445 + 15 项跨仓测试、两仓文档 8 + 4 项均通过。桌面 114 工具入口和恢复全套重跑通过。[布局四平台](https://github.com/suyh1/DevKit/actions/runs/49119054349) · [兼容性四平台](https://github.com/suyh1/DevKit-Plugins/actions/runs/49119058683)。
- 限制与失败。[上轮](../frozen-d36/README.md) 的后台过期启动已在锁内取消，测试存储已显式关闭。新版两端退出码为零，标准错误文件均为空。此前版本的 Windows 安装程序未实际安装，未连接真实串口或三种 SSH 远程运行环境。严格扫描 193 行待判定。另见[界面和读屏记录](../desktop-34.md)。
