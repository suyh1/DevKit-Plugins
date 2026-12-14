# D44 · 串口驱动包的独立构建与嵌套构建比对

主程序提交 [8e254b665484a4b96d6cf85d345cd9c1968a279d](https://github.com/suyh1/DevKit/commit/8e254b665484a4b96d6cf85d345cd9c1968a279d)，插件提交 [a8a37befe6f716d293af012fd02cb4f782852682](https://github.com/suyh1/DevKit-Plugins/commit/a8a37befe6f716d293af012fd02cb4f782852682)。两仓检出值按作业原始日志核对。以下为隔离开发包，未正式发布。

## 同一批次的两种构建环境

- [插件兼容工作流](https://github.com/suyh1/DevKit-Plugins/actions/runs/49191120799)在插件仓库根目录先构建，再检出主程序。每个平台实测 57 个目录和 59 个适用包，共 236 条启用和导入记录逐项匹配独立构建。四个平台各选中一个本机串口驱动。Linux 两种架构各完成两轮原生驱动与伪终端通信，每轮 23 字节。设备枚举使用样本，未接实体串口。
- [插件共享工作流](https://github.com/suyh1/DevKit-Plugins/actions/runs/49191116569)的四个界面作业和一个隔离服务作业均在检出主程序前构建。其 5 × 62 个开发包摘要均匹配独立构建。该工作流覆盖服务与共享界面，未单独对每个包执行导入。
- [主程序平台工作流](https://github.com/suyh1/DevKit/actions/runs/49191113549)先安装主仓依赖，再把插件仓库检出到 .devkit-plugins。四个作业各自验证了当次构建的 62 个开发包。额外将四个平台各 62 条构建摘要与同一份独立构建逐一比对，232 / 248 条相同，16 条有差异。作业分别为 [Windows x64](https://github.com/suyh1/DevKit/actions/runs/49191113549/job/151326254988)、[Linux amd64](https://github.com/suyh1/DevKit/actions/runs/49191113549/job/151326255346)、[Linux ARM64](https://github.com/suyh1/DevKit/actions/runs/49191113549/job/151326255270)、[macOS Apple Silicon](https://github.com/suyh1/DevKit/actions/runs/49191113549/job/151326255325)。

共享服务连接作业[首次运行](https://github.com/suyh1/DevKit-Plugins/actions/runs/49191116569/job/151326271688)通过数据库检查，但在修复 Compose 配置后执行校验时返回 503，未完成 Nginx 启停检查。Docker 镜像已拉取，运行时探测报未检测到 Compose，原始日志不足以区分缺失与超时。[第 2 次尝试](https://github.com/suyh1/DevKit-Plugins/actions/runs/49191116569/job/151329747000)在同一对提交下实际通过 2 项。四个平台的界面作业在首次运行已经成功。重试沿用相同的执行时间、运行器和日志摘要，不重复计数。各次作业号与结果保存在 platforms.json。

## 逐包 SHA-256

| 串口驱动目标 | 独立构建 | 有父目录依赖的复现实验 | D44 主仓作业匹配前一列的数量 |
| --- | --- | --- | --- |
| win32-x64 | 08fc98df0320e509d6cbc816e2cd45d579c3be0c5955df45a4caea7f0294453f | bd0153429fcb58aa0ef7dae00a8799b40a83917cc3c7c745c035aa2f46cc4fc5 | 4 / 4 |
| linux-x64 | 62476de5ed15cb05ee9f918f732c90cda1bf7ecfb26431fe3d015a69b055baa9 | 20a417447a42d4a43185de902e77f60cae65849a61c3d93e48f49d0069084bd8 | 4 / 4 |
| linux-arm64 | 9773eca175814ca8493880f48180714942defdc9317660d1a95f0aa83c9bfd8f | 792bf8b22e7d1684c1233f6c56d4820fa74a8321fc8b755e1713bcfef6d8e228 | 4 / 4 |
| darwin-arm64 | 7047f1010e1f34f59e7e7408c870ecc4dc4e546fd0919dc0749e3de909ac92fb | 3ee1d291708da1b8e740c14922d2a4c415d3c6ba5c76cb3d7958e553cd01f1a6 | 4 / 4 |

## 独立复现实验

同一份串口构建脚本、源文件、构建设置和依赖分别复制进两个隔离的 .devkit-plugins 目录。在两处调用原始 buildPlugin 构建全部串口目标，采用相同的包清单、文件顺序、时间戳与压缩方式，核对每个成员及最终压缩包的摘要。

1. 父目录不安装依赖，4 个压缩包与独立构建全部逐字节一致。
2. 仅向另一份父目录加入主仓锁定的 supports-color 7.2.0 和 has-flag 4.0.0。插件的 debug 4.4.0 在 src/node.js 中尝试载入可选的终端色彩支持，esbuild 0.27.3 沿父目录解析并将这两个模块打包。4 个归档中仅 server/serial.cjs 变化，均增加 3,680 字节，原生绑定及其余文件均未变化。4 个归档的摘要均与 [D43 主仓 Linux ARM64 历史作业](https://github.com/suyh1/DevKit/actions/runs/49134353145/job/151144567353)相符。

相同源码在有额外父目录依赖时可生成不同的串口包。这一现象在 D43 已存在。主仓的开发校验只能证明所校验的包与本次生成的目录一致。独立交付与冻结验证使用独立构建产物。未对串口构建脚本或正式发布锁做变更。

本机核验目录为 D:/myself-project/devkit-strict-d44/ci。下列文件的摘要便于复核。

| 文件 | SHA-256 |
| --- | --- |
| collect.mjs | 2dbf29a3c57b9503807fcc7fcbcf8b6e7fdd9a7dc5cafdbe1d65a9a789b41818 |
| serial-repro.mjs | 8b44585940198e4ba4f90fe7195993ac1dd091c4d59fcdd45d30e22d372cd757 |
| serial-repro.log | f409a5ef87199eb032146556926adaf3d699bb8c2534987b7a3c21fe3c012f9c |
| nested-comparison.json | 4856d1a85bc604b1e904da9f516f4f8a2ce6f9690f6acdb49e8f9d7e4d51e091 |
| platforms.json | a38aa0aad4ffe6e55b4d551a1d5cca4405badb6c76bc527950c2905c8aa20450 |
| d43-calibration-host.log | b1f7520954599a17e79de79b2f580dc449c512107880da603981d0ff4c3ccb40 |
