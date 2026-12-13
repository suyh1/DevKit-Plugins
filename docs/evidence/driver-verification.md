# 会话与跨平台桌面验证

[主程序 4eef97e](https://github.com/suyh1/DevKit/commit/4eef97e1d3649e44387512b6e40f48a78503b02e) 和 [插件 f60a997](https://github.com/suyh1/DevKit-Plugins/commit/f60a99713158b8d0ddf85a475e2875722fbcb20f) 均已在 main 对照远端确认。临时信任根与测试用户目录，未改发行锁。

- Windows 本机 npm run build、npm test 297、test:dev-plugins 19、test:release 16、test:docs 8 通过。node --test 联合运行共享、协议、网络、TLS、连接租约等 11 组 75 项通过，无跳过。插件开发构建和校验通过，Node 136 通过、2 项 Linux 专项跳过，Vitest 103 通过。test:host 检查 SDK、目录、441 项界面与搜索、4 项访客和 4 项真实驱动回归。严格扫描未通过，790 个候选行，132 个文件，较原始门禁无新增。
- npm run dev:plugins -- --smoke --changed 实测调试工作区 390 与 1360 像素，另三个驱动在该命令只查安装与注册。node scripts/dev-regression.mjs sessions 独立验证 FTP 目录、Telnet 会话、串口设备不可用和三标签切换，VNC 验证登录、改密拒绝、帧、剪贴板、键盘、只读、重连、焦点。首轮只读基线提前采集，多计一个键。改为在服务器确认 Ctrl、Alt、Delete 完整六个按下与释放事件后，再检查只读期间零新增按键，复跑通过。实机串口、外部服务器和系统 RDP 客户端未验证。
- [第六轮矩阵](https://github.com/suyh1/DevKit-Plugins/actions/runs/49103034644) 在 macOS 15 输出文件结果保存提示的段落宽 312、内容宽 391，面板超宽 54。主程序 [c0f8246](https://github.com/suyh1/DevKit/commit/c0f824657019c1398160341d98e8d2b811d96054) 改为长路径自动换行。固定插件 f60a997 [第七轮矩阵](https://github.com/suyh1/DevKit-Plugins/actions/runs/49103422396) 四个 runner 全部完成实际 Electron。Windows x64、Linux x64、Linux ARM64、macOS ARM64 分别构建、开发校验、测试、联调，包含 project-archive、mock-data、image-tools、mermaid、code-format、task-search。未覆盖全部插件及所有焦点和长列表组合。
