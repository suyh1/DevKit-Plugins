# 同一宿主上的权限与升级实测

[宿主变更](https://github.com/suyh1/DevKit/compare/cacc889...1018ddef1a7a0903a03e6ff4cd8e95e9eb291706) · [插件变更](https://github.com/suyh1/DevKit-Plugins/compare/af4c9eb...4801f028a646a0e6a50c34ffa3ca0f92b8499d7c) · [验证程序](https://github.com/suyh1/DevKit-Plugins/commit/e2ccf360356d2341a40bcc8ac16523dd2f832469)

2026-12-13 在 Windows x64、Node 24.14.1 和 Electron 45 以两仓 git archive 分别建立独立源码目录，执行 npm ci --ignore-scripts 和 npm run build。使用隔离的目录签名公钥，仅在打包前写入测试副本。运行 package-project-server、package-desktop (win32 x64 nsis) 与 check-project-server。桌面实际运行打包后的 app.asar，独立服务使用 ZIP 解包结果。未执行安装向导。正式版本和发布锁不变。

| 文件 | 升级前后 SHA-256 |
| --- | --- |
| DevKit_3.7.0_x64-setup.exe | 18a41fadebeb12cd95c11e34f9c2f79e5351112f18dea52a8cff4e086cf04f97 |
| app.asar | 33fcaeea48de4cf3b118e94f858d7f74ff4b000c9a2752802dc2c520f00e5103 |
| DevKit_ProjectCenter_3.7.0_node24.zip | 3a2c8e6fb270eb06cedcfaf028442988e2ea5bb84f1e79d25a5f31d7db5bd45a |
| DevKit.exe | c39a0d5c50563660a5a86f595cdc7cbd5ef5b6d8f2dc950be259b9537741d258 |
| official-plugins.mjs | 82ee16ac132151bae23090fcfb2be2cb2b3546adf1b675e1cc9fc47e075b0d51 |

[桌面记录](desktop.json)共 20 次安装或升级，[独立服务](service.json)共 32 次。两端都断言前后相等，共用四个制品，独立服务另查解包后模块。复跑参考[原步骤](../frozen-d9/README.md)，另将 DEVKIT_PROBE_PACKAGES 指向桌面的 packages/after，将 DEVKIT_PORTAL_EVIDENCE 设为独立空截图目录。备份根目录中保留 freeze-d21、solo21p、portal21d.json 和 portal21d 目录。

- V01 两端使用同一随机新包 probe-b9c931403b2e4b4cae86ccacc0bfb7b1，SHA-256 为 48176c5900c28e97a32a5a45709fce88c8b8ee7dc3adc760c46a2aba7508a89f。[桌面入口和输出](new-tool.png)实测 hellohello，核对动作、命令和帮助声明。服务命令 abc 得 abcabc。网页[未授权](probe-denied.png)没有按钮，调用 403，[授权](probe-granted.png)点击输出 hellohello。撤权后旧会话 401，重新登录仍拒绝。第一次截图返回旧画面，后一次截图超时，改用强制重新布局再截取并核对画面差异。
- V02 核对 [1360 未授权](denied-1360.png)、[390 未授权](denied-390.png)、[1360 授权](granted-1360.png)、[390 授权](granted-390.png)，创建与下载 200，跨用户及多余路径 403，撤权旧会话 401，再授权本人删除 200。再创建一次，点击[确认删除](confirm-dialog.png)后下载返回 403，源文件保留。初次实际确认失败，页面附带设备标识被拒绝。只修改插件试验包，限制请求字段为 id、name，保留服务端限制。桌面和服务的打包插件试验升级包因此摘要不同。宿主从未改写。
- V03 [Mock 10 条](mock-10.png)至[7 条](mock-7.png)，图片 [WebP](image-webp.png) 至 [PNG](image-png.png)，校验下载及格式。V09 桌面回退三个业务包，11 套主题各三种模式和[组合](combined.png)，最终无插件。仍需故障、长任务、全平台和全部组合复验。

## 协议、授权和联调

- 3270784 / afa44ff 将连接参数、导入、默认端口、设备字段、凭据作用域交给 sessionProfiles。首次连接后立即关闭时凭据尚未持久化，调整为写入后才显示已连接，重跑 sessions 通过。5 个驱动注册与协议调试工作区实测，未连接物理串口。见[首轮协议覆盖](../driver-verification.md)。
- 1018dde / 4801f02 使用签名 portalAccess.operations 分发请求体、限制、上传和授权。并发构建时误用旧包，RDP 返回 404。完整重建后 10 项重跑通过。记录 hh21、pp21、s21、sess21 和 pro21b 日志。宿主 297，联调脚本 21，发行检查 16，文档 8，服务和协议 80。插件 56 包开发验证，SDK 53、文档 4、Node 136、Vitest 103、宿主关联 443 + 10 通过。Linux 路由 2 项本机跳过。独立检出各自通过主测试集，无邻仓时自动联调跳过，另以两仓实际联调覆盖。
- [宿主构建](https://github.com/suyh1/DevKit/actions/runs/49104732324)、[增量边界](https://github.com/suyh1/DevKit/actions/runs/49104732351)、[四平台专项](https://github.com/suyh1/DevKit/actions/runs/49104732313)、[四平台 Electron](https://github.com/suyh1/DevKit-Plugins/actions/runs/49104735805) 通过。后者限 project-archive、mock-data、image-tools、mermaid、code-format、task-search 六个包。云端 Windows x64、Linux x64、Linux ARM64、macOS ARM64 实跑，不代表四平台各自完整冻结。
- 严格扫描仍失败，125 个文件 731 行候选，增量 0。仍有历史清单测试夹具、业务分支、专属回归和文档，不能据此判定 M07 或第九章已通过。
