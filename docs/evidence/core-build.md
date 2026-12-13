# M07 主程序独立构建

Windows x64，Node 24.14.1，主程序 69b0218，插件指南 70e366e，双方 main 已核实。用暂存区副本在无相邻插件仓库的目录执行，未修改正式版本、发布锁、签名或标签。

- 两仓文档更新、检查与测试分别通过 8 和 4 项。主程序模板增加打包说明后重新生成并检查，8 项通过。
- 主程序通过 npm ci --ignore-scripts、npm run build、资源检查、Windows x64 目录打包和 npm test（37 文件、298 项）。无相邻仓库，posttest 如实跳过跨仓联调。平台打包规则共用同一份文件清单，本轮没有本地执行 Linux 或 macOS 打包。
- npm run test:release 首轮 14 通过、2 失败。模拟的未登记 JS 文件名恰好符合哈希格式，新增的 ASAR 负例复用了旧档名。直接校验实际构建还发现浏览器路径前缀差异。改为校验构建生成的资源列表、统一路径格式并使用唯一测试档名，重跑 16 项全部通过，旧负例保留。
- 独立服务 DevKit_ProjectCenter_3.7.0_node24.zip 的 SHA-256 为 `a92b85c9dc5f41e8fac697e87697f502d19f91762b26310ad074ff260fa31765`。先独立执行 node scripts/check-project-server.mjs，再显式指定两仓路径运行 --with-plugins，两轮均通过，验证解压后的实际 Node 服务、网页资源隔离、共享配置复制及 HTTP 工作区等。跨仓轮使用测试信任根副本，不作为最终冻结凭据。
