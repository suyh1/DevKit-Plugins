# M07 · 签名插件库、平台恢复和无插件测试

2026-12-13，Windows x64，Node 24.14.1。宿主 [7258aff](https://github.com/suyh1/DevKit/commit/7258affa5cde85e5bf72d6f39361e1de657644f7)，插件 [b3937d4](https://github.com/suyh1/DevKit-Plugins/commit/b3937d4814e7aeb500668dc6a20d0d9c6f1a9294)。两仓 main 与远端一致。上一轮 [972a8b3 四平台联调](https://github.com/suyh1/DevKit-Plugins/actions/runs/49106724195) 已通过，限六个插件。

- DevKit 构建通过。npm test 298，test:dev-plugins 21，test:release 16，test:docs 8，均通过。test:release 只运行测试。自动联调因无 plugins/ 变更跳过。手动运行 node scripts/dev-regression.mjs offline-plugins，开发密钥临时签署 56 包，展示 51 组。在 [1360](lan-library-1360.png) 和 [390](lan-library-390.png) 检查首末项、焦点、筛选、原地重试、变更检测、批量安装、启停、卸载、忘记目录及回环 HTTP 共享。真实安装 Excel、Parquet 和代码格式化。未向外网提供共享。线上一键下载在此测试中使用本地包模拟。
- 先后修复测试标记非原子写入、次入口干扰排序、共享端拒绝新版目录、本机状态污染签名元数据。单测 node --test server/plugin-contract-v2.check.mjs server/plugin-library-http.check.mjs 15 通过。恢复、CLI 和下载等组合 85 通过 2 跳过，Windows 不运行 Unix 权限写入失败用例，线上全量下载另跑。原历史签名包在插件仓库保留，恢复时改用驱动的逻辑标识。
- 单独导出宿主索引到无插件仓库的目录，npm ci、build、npm test 298 通过。test:projects 38 通过 3 跳过，test:ops 3 通过 31 跳过，test:http 27 通过 37 跳过，test:archive 0 通过 10 跳过，插件相关 Node 测试 53 通过 3 跳过。缺少插件服务或外部环境的用例不计为独立通过，还需把业务场景移出宿主。未在此导出目录复做安装或冻结。
- 插件 npm test 137 + 103 通过，Linux 转发 2 项跳过。test:docs 4，test:host 445 + 15 通过。审计增量无新增业务分派。新增四条公开 SDK 常量逐字匹配检查，仅用于区分声明和分派，严格扫描仍列出。历史指纹未改。npm run audit:host 严格模式失败，98 文件 463 行候选，尚需逐行审查。
- DEVKIT_LIVE_CATALOG=1 单独运行 server/plugin-download.check.mjs 的 all live official 用例失败，HTTP 404。只读核对 GitHub 发布目录仅有 plugin-catalog，当前代码与插件发布脚本使用 plugin-catalog-v2。按本次授权未发布、未改锁，不将旧目录作为新版验证。
- DEVKIT_TEST_PLUGINS=1 跨仓服务组初跑 98 通过，计划任务在并行安装依赖时超时 1 项。未改断言，使用 node --test --test-concurrency=2 重跑 99 通过，无跳过。覆盖 sharing-policy、plugin-contract-v2、workspace-plugins、project-archive、planning-sharing、ops-workspaces、workspace-sharing、collaboration、relay、lan-workspaces、lan-protocols、workspace-lease 和 config-restore。
- [四平台归档及插件交付通过](https://github.com/suyh1/DevKit/actions/runs/49108866949)，[增量检查通过](https://github.com/suyh1/DevKit/actions/runs/49108866879)。[共享](https://github.com/suyh1/DevKit/actions/runs/49108877713) 与 [插件矩阵](https://github.com/suyh1/DevKit-Plugins/actions/runs/49108881122) 另核对。
