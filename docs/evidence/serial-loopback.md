# P37 · 串口驱动补验

[脚本](../../scripts/serial-loopback.mjs)随 [813804c](https://github.com/suyh1/DevKit-Plugins/commit/813804c6c67340e6394e04ff2c7b85ebf52d38de) 提交。2026-12-13，插件开发包，未使用正式发布锁生成或更新版本。宿主采用原 [D38 生命周期证据](frozen-d38/README.md)，本次额外验证原生驱动，分别记录。

## Windows x64 本机

在独立临时目录加载实际 Windows 归档内的 driver.mjs、serial.cjs 和 binding.node，调用 listDevices() 返回两个串口，和 Windows 提供的枚举一致。没有可确认为回环接线的端口，没有打开端口或向设备发送任何数据。未安装 WSL 发行版或额外驱动。

逐项复核 4 个本地归档的 SHA-256、ZIP CRC、封装的 driver.mjs 与源码的一致性。Linux 原生绑定另核对 ELF 架构及 musl 变体存在。用原 @serialport/bindings-cpp Linux 枚举解析器单独验证一条受控的伪终端记录。上述检查仅证明文件及枚举行为。

| 包目标 | 本地开发归档 SHA-256 | 本机核对内容 |
| --- | --- | --- |
| win32-x64 | 08fc98df0320e509d6cbc816e2cd45d579c3be0c5955df45a4caea7f0294453f | Windows 原生加载、枚举，未收发 |
| linux-x64 | 62476de5ed15cb05ee9f918f732c90cda1bf7ecfb26431fe3d015a69b055baa9 | ELF x86-64 |
| linux-arm64 | 9773eca175814ca8493880f48180714942defdc9317660d1a95f0aa83c9bfd8f | ELF AArch64 |
| darwin-arm64 | 7047f1010e1f34f59e7e7408c870ecc4dc4e546fd0919dc0749e3de909ac92fb | 通用 Mach-O 文件头，未在本机加载 |

## Linux 托管运行器

在已构建开发包的 Linux x64 或 ARM64 检出目录执行 `node scripts/serial-loopback.mjs`。仅在当前隔离进程的 PATH 内提供枚举样本，地址由本次 Python 子进程通过 pty.openpty() 分配。数据不经过模拟串口库，插件的驱动、子进程和本机绑定均直接从候选归档读取。独立对端读取主端字节、逐字节异或 0x55 后发回，避免将直接回显误判为双向通信。每轮要求 23 字节完整匹配，覆盖中文、回车转 CRLF、空字节、流控字符及高位字节，关闭后重新打开。

[四平台兼容性运行](https://github.com/suyh1/DevKit-Plugins/actions/runs/49126134242)中两项 Linux 作业分别核对。只有两个周期均记录 closed 且测试进程成功退出时才能计为该架构的原生伪终端收发通过。实物串口、USB 热插拔、物理波特率及硬件流控未验证。

在 2026-12-13 23:13（上海时间）用 gh run view 核对上述运行的独立步骤。以下结论仅针对串口收发步骤，其余作业由整体验收记录跟踪。

| CI 平台 | 原生回环步骤 | 结论 |
| --- | --- | --- |
| [Ubuntu 24.04 x64](https://github.com/suyh1/DevKit-Plugins/actions/runs/49126134242/job/151118210544) | Exercise native serial traffic on isolated pseudo-terminals | completed / success |
| [Ubuntu 24.04 ARM64](https://github.com/suyh1/DevKit-Plugins/actions/runs/49126134242/job/151118210521) | Exercise native serial traffic on isolated pseudo-terminals | completed / success |

每个作业使用当前架构开发归档，两个周期均通过原生收发与退出断言。此时整项工作流仍在运行，逐作业日志下载接口暂时返回 404，故未将本机归档摘要作为 CI 产物摘要。

作业结束后已下载日志，核对两种架构各两轮 23 字节的收发结果及关闭状态，完整包摘要见[原生执行记录](native-results.json)。
