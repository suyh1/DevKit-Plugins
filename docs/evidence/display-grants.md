# 连接插件与授权回归

2026-12-13 Windows x64，Node 24.14.1。宿主 [972a8b3](https://github.com/suyh1/DevKit/commit/972a8b320f098385dde065067948b3168b53662c) 与插件 [f272ccf](https://github.com/suyh1/DevKit-Plugins/commit/f272ccf61e313e9bddca973a6b7e7f5f49f67a58) 已核对 origin/main。见[操作说明](../connections.zh-CN.md)。

- 迁移会话授权、附加连接平台与端口、诊断、说明、显示样式和剪贴板。按发布者与逻辑插件核对各授权。替换提供方、未绑定授权、内置键冲突、未声明授权和删除声明均有回归。旧试验数据的 rdpPort 现改为 displayPort，不迁移旧授权。
- scripts/dev-regression.mjs sessions 实测保存连接、三类会话标签、帧缓冲、RFB、键盘输入、只读、焦点、剪贴板、凭据失效与重连。sharing-settings 实测授权设置、下载和桌面网页协作。dev:plugins -- --smoke --changed 注册 4 包 5 个协议入口，单独注册不计作功能执行。未连接物理串口，未启动真实外部远程桌面客户端。
- 初次测试缺少模拟驱动 signalProtocol。错误目标直连误报 404，已恢复 400。迁移样式后两个旧断言仍假定没有样式，修正预期并增加未授权 CSS 返回 404。修复可选帮助类型、合成声明缺失权限后重跑。文档单跑曾跳过 Python，以明确的 Python 路径复验 8 项全部通过。
- 备份目录的 hd22、pd22、sa22、hc22、hc22b、share22、dc22、docs22f 和 docs22p 日志记录宿主构建、297、21、16、8，协议服务 86，目标检查 1 + 6，插件 56 包、SDK 50、136 + 103、文档 4、联调 445 + 10 通过。Linux 路由本机 2 项跳过。增量候选 0，严格扫描仍有 717 行，123 个文件。宿主[构建](https://github.com/suyh1/DevKit/actions/runs/49106708102)和[平台专项](https://github.com/suyh1/DevKit/actions/runs/49106708049)成功。仍需进一步移交业务测试与最后一次冻结。
