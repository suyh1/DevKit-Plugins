# M06 共享入口及来访权限

主程序 [c7fd147](https://github.com/suyh1/DevKit/commit/c7fd147147f5a04a5b21af7f46338e3725e4dc5b)，插件 [d730337](https://github.com/suyh1/DevKit-Plugins/commit/d730337023e822d325575dec6ff5aaa20cbd39ad) 和 [b045993](https://github.com/suyh1/DevKit-Plugins/commit/b04599323456e53876462788896b3af7505cada6)。Windows x64，Node 24.14.1，临时配置。

- 主程序 npm run build、npm test 297、test:dev-plugins 18、test:release 16、test:docs 8。共享与服务联合测试 62 项通过，补充路由冲突后单独运行 node --test server/plugin-contract-v2.check.mjs server/workspace-plugins.check.mjs 10 项通过，重复项不合计。
- 插件 npm run build 和 npm run verify -- --development 检查 56 个包。npm test 中 Node 136 通过，2 个 Linux 用例在 Windows 跳过，Vitest 103 通过。test:host 使用 53 项 SDK、441 项界面与匹配回归和 4 项真实访客路由测试。第一次使用保留标识的合成授权样例触发扫描，改为独立样例后复验无新增。严格扫描仍失败，805 行候选分布在 135 个文件。
- node scripts/dev-regression.mjs shared-flows 首轮返回密钥页，刷新重置了正在进行的显示请求。插件刷新期间禁用显示按钮，并加了重新激活、显示、撤销权限的自动回归。再跑 shared-flows 成功，共享网页 reader、editor 及桌面主机均检查了 1340 与 390 像素的 28 个栏目，并完成已有记录读写与权限 56 项。npm run dev:plugins -- --smoke --changed 显式核对 env-vault 导入和两种窗口宽度通过。
- V10 的 [第二轮](https://github.com/suyh1/DevKit-Plugins/actions/runs/49101233063) 和 [第三轮](https://github.com/suyh1/DevKit-Plugins/actions/runs/49101431235) 在 Linux 缺少尚未解压的 Electron，macOS 图片压缩仍超宽。[第四轮](https://github.com/suyh1/DevKit-Plugins/actions/runs/49101603670) 和 [第五轮](https://github.com/suyh1/DevKit-Plugins/actions/runs/49102166666) Windows、Linux x64 和 ARM64 均成功运行 Electron。macOS 15 仍在 390 像素下测得面板内容超宽 54 像素，页面没有横向滚动。第五轮越界元素边框检查返回空数组，需检查子元素内部内容。
