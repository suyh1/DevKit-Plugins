# 同一冻结构建的桌面、服务与主题验证

[宿主 5c5cd90](https://github.com/suyh1/DevKit/commit/5c5cd909b4ccef52176f4c2ef03094476e7e56d2) · [插件 69fcecc](https://github.com/suyh1/DevKit-Plugins/commit/69fcecce90fbc45ce8a924850eadb3fdbf4633d2) · [补充图片断言](https://github.com/suyh1/DevKit-Plugins/commit/927b5dd) · Windows x64 · 2026-12-13 · Node 24.14.1 · Electron 45

在独立导出的宿主中打包前使用一次性公钥，源码与配置均隔离。构建目录 D:/myself-project/devkit-v31-backup-20261213/freeze-d26/source/artifacts。Windows 安装包只计算摘要，未运行安装向导。桌面由固定 Electron 加载实际 app.asar，独立服务用解压后的 ZIP。版本 3.7.0 不变。未发布测试包。

| 相对文件 | 升级前后 SHA-256 |
| --- | --- |
| desktop-runtime/DevKit-win32-x64/resources/app.asar | 11caffc153ef9d08753794d1d198147a4e05c9fd38066144c0242c635e5d60d3 |
| windows-x64/DevKit_3.7.0_x64-setup.exe | 2f64433e348be2799136cfcb6280a634986c93310572472c7d07588ced541a94 |
| desktop-runtime/DevKit-win32-x64/DevKit.exe | 72a867c307b1acc768375c4a5d1a68ee0ac6ae39ce4bb273863531e6a3ee1df9 |
| release-3.7.0/DevKit_ProjectCenter_3.7.0_node24.zip | f8eb4108dfd5a4f49a3660abaea4d346b129a0a4ec655dba250edb1a6bcb150b |

- [桌面事件](desktop.json) 空环境累计安装 26 次，验证[新工具](new-tool.png)、[原始条数](mock-10.png)、[新条数](mock-7.png)、[WebP](image-webp.png)、[PNG](image-png.png)和[组合](combined.png)，结束时无活动版本。三个更新包在服务和桌面上的版本及 SHA-256 完全一致。随机探针同一个包由各自隔离的信任根验证，摘要 be75628c21ea1deb048d4f978ad438b1f9795298d8df4539f91d6801f523f75d。
- [服务事件](service.json) 46 次安装。真实账户权限、拒绝、撤销、越权和本人删除见[拒绝](denied-390.png)、[赋权](granted-390.png)、[确认](confirm-dialog.png)。新命令、帮助和路由见[授权前](probe-denied.png)和[授权后](probe-granted.png)。核对 ZIP 文件头及源文件。初跑遗漏服务端图片更新，补上实际包格式、帮助和回滚断言，沿用同一构建。两次运行各有一次 DEP0137 文件句柄由垃圾回收关闭的警告，来源待定位。
- 11 套主题与 8 个布局包逐个安装、拒绝损坏更新、升级、停用、启用、回滚及卸载。桌面 33 个明暗组合。共享网页与独立快传页，每端 12 套含默认 × 3 种明暗 × 2 种宽度，共 144。检查试用、取消、应用、配色、边界和撤权回退。见[共享](portal-390-dark.png)、[快传](transfer-390-light.png)。修复测试选择器回传 DOM 对象、保存中重复点击、虚拟宽度不一致及测试替身关闭问题后用真实快传存储复测。
- npm ci、build 与项目服务自检通过。宿主 npm test 298，核心搜索通过，无相邻仓库时自动联调跳过。开发仓库 test:dev-plugins 22、test:release 16、test:docs 8，最新契约与协作组合 18 通过。19 个外观包手动 --smoke 启用。插件单独导出 17955d6，构建及 verify --development 62 包，目录 SHA-256 49feceda759befb1b3cdf7c5c8857cd72aa59c8839b454599ef855d685a07be7 与本轮输入一致。插件 npm test 138 + 103 通过，Linux 2 跳过，无宿主时自动联调跳过。
- [四平台六包](https://github.com/suyh1/DevKit-Plugins/actions/runs/49110802006) 和[共享与真实服务](https://github.com/suyh1/DevKit/actions/runs/49109439412) 已通过。未逐个在非 Windows 环境验证 19 个外观包、安装向导及每个界面组合。严格审计仍未通过。
