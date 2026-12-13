# 2026-12-13 冻结构建和独立升级

固定 [DevKit d5aa7a7](https://github.com/suyh1/DevKit/commit/d5aa7a7ca9714c0b2729e7a6a088eeac72c33c71) 与 [插件 d025194](https://github.com/suyh1/DevKit-Plugins/commit/d02519408d7ad4963b975a49900d5d63e0ebdb28)。测试包使用开发签名，版本号仅在隔离样例中模拟升级，未修改正式版本或发布锁。对比[宿主基线](https://github.com/suyh1/DevKit/compare/cacc889...d5aa7a7)与[插件基线](https://github.com/suyh1/DevKit-Plugins/compare/af4c9eb...d025194)。

Windows x64，Node 24.14.1，Electron 45。独立 git archive 分别解包到本机回退根目录的 freeze-d17/source 和 solo17p/source，均无相邻仓库。先用 scripts/desktop-fixtures.mjs 生成仅测试使用的信任根及候选包，构建前替换隔离源码内的目录公钥。每边 npm ci --ignore-scripts 和 npm run build。主程序运行 scripts/package-project-server.mjs、scripts/package-desktop.mjs --platform=win32 --arch=x64 --format=nsis、scripts/check-project-server.mjs。实际以 Electron 加载打包后的 app.asar，没有运行 NSIS 安装向导。独立服务启动解包后的 Node 服务。冻结后未重新打包或改写宿主。

| 文件 | 升级前后相同的 SHA-256 |
| --- | --- |
| DevKit_3.7.0_x64-setup.exe | `d4950215a20e51abed526a922e5e2fa6f4bf0d8846f3819fa1a7ab4adb840278` |
| app.asar | `2d0b4892476aed8ec823009dfdf48a6dbc678de88fd12d9d1d61e0bdf9385d04` |
| DevKit_ProjectCenter_3.7.0_node24.zip | `3d40f5b6b644acd51b9804f7367d2253a162e19d9a06671ee12f8231084eb747` |
| DevKit.exe | `5e85ca4256877bca9681b728717f02ad3ded9830f1daf5542eeb39efc556b42c` |
| official-plugins.mjs | `82ee16ac132151bae23090fcfb2be2cb2b3546adf1b675e1cc9fc47e075b0d51` |

- [桌面记录](desktop.json)与[服务记录](service.json)包含 before、after 和实际包摘要。桌面 20 次安装或升级，服务 31 次。双方共用四个制品，服务另核对解包后的模块。逐项做相等断言。用 scripts/frozen-desktop.cjs 和 scripts/test-frozen.mjs --appearance --portal 复现，详见[复跑方式](../frozen-d9/README.md)。本机日志为 freeze-d17.log、solo17p.log、uiD17.log、portal17.json。
- [随机新工具](new-tool.png)、[Mock 10 条](mock-10.png)至[7 条](mock-7.png)、[WebP](image-webp.png)至[PNG](image-png.png)，校验实际下载后缀和文件内容。桌面 11 套主题各 3 种模式、[导航与总览组合](combined.png)，停用、再启用、回退与卸载，结束时无插件。
- 访客页面真实登录，检查长文件名及入口状态。[390 未授权](denied-390.png)、[390 授权](granted-390.png)、[1360 未授权](denied-1360.png)、[1360 授权](granted-1360.png)。页面点击删除后取消。HTTP 实测创建与下载 200，越权和跨用户 403，撤权限旧会话 401，重新授权仅本人删除临时成品 200，源文件保留。
- 独立主程序 npm test 297 通过、无跳过，--core 名称查找通过。独立插件 npm run verify -- --development 56 包，npm test 135 + 103 通过，Linux 路由 2 项跳过。无相邻仓库时 posttest 联调均按预期跳过，另见[实际联调](../client-registration.txt)。共享与 TLS 专项 61 通过。其余插件服务 54 通过、2 跳过。严格扫描 840 行候选，仍失败。
- 此提交的[构建](https://github.com/suyh1/DevKit/actions/runs/49100723070)、[四平台专项](https://github.com/suyh1/DevKit/actions/runs/49100722968)和[增量边界检查](https://github.com/suyh1/DevKit/actions/runs/49100723043)成功。此处的冻结升级只在 Windows 执行。完整 38 插件、四平台冻结、全部主题跨端、异常恢复矩阵仍未覆盖。
