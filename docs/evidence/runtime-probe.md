# P38 本机 SSH 运行时执行

2026-12-13 · Windows x64 · 调用端 Node.js 24.14.1

[测试脚本](../../scripts/runtime-probe.mjs)使用临时密钥和空配置导入插件仓库 dist 中的 Windows x64、Linux x64、Linux ARM64 三个包。宿主根据当前运行器目标选择对应运行时，读取安装包内的压缩流，解压并对照插件仓库固定的二进制 SHA-256。测试在 127.0.0.1 临时端口建立 SSH 会话，接收端仅执行本轮校验的文件和固定的版本查询表达式。测试结束后移除隔离文件。

| 本轮 Windows 实测 | 结果 |
| --- | --- |
| 主程序 407df71，D40 和 D41 独立服务解压目录 | 三次都返回 win32、x64、v24.22.3 |
| 本机包 SHA-256 | `0ecd63c5dc06797fd8b4890a42499e619f35d411bf40e961890280ff1e836b05` |
| 真实运行文件 SHA-256 | `86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6` |
| D40、D41 的 server/ssh-workspace-deploy.mjs | 两轮运行前后均为 `491274dff42c2fd55304988929cb7eb6c9d64a783ff33e7ede58909224b79f49` |
| 模拟空目标、已部署版本查询、停用后缺少系统 Node、重新启用 | 首次选用便携包，已有相同版本时复用，停用时明确拒绝，重新启用恢复原摘要 |

测试使用真实 SSH 会话和真实本机运行文件，文件直接写入临时目录。目标文件存在性和版本探测使用回调提供输入，未向远程设备上传文件，未连接外部主机。本机未安装 WSL，Linux x64 和 ARM64 原生执行另以各自 CI 结果计。macOS 未提供 SSH 目标包。

复跑前在两仓安装依赖，执行插件仓库的开发构建，设置 `DEVKIT_HOST_REPO` 为已准备好依赖的宿主仓库或解压服务的绝对路径，在插件仓库执行 `node scripts/runtime-probe.mjs`。

[四个平台的工作流](https://github.com/suyh1/DevKit-Plugins/actions/runs/49126134242) 全部成功。Windows x64、Linux x64、Linux ARM64 各自在真实 SSH 回环会话中执行选中包内 Node v24.22.3，验证禁用、重新启用和版本复用。D42 解压服务也通过 Windows x64 回环。完整包摘要与运行文件摘要见[原生执行记录](native-results.json)。macOS 作业按目标清单不运行该探针。
