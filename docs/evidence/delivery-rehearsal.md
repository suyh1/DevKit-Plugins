# M07 · D.6 插件独立交付演练

首轮输入为插件仓库 `76d2b9b` 导出的独立副本，另复制本次发布工具及测试。Windows x64，Node 24.14.1，无相邻主程序。临时目录只复用锁定的依赖和校验过的本机运行时缓存。`gh` 和资产库均由测试进程模拟，未请求 GitHub 写接口，未执行发布工作流、签发正式包或创建远端标签。

1. 执行 `npm ci --ignore-scripts --no-audit --prefer-offline`、`npm run build`、`npm run verify -- --development`，62 包通过。独立运行 `npm run verify` 退出 1，拒绝 Excel 1.2.0 的开发摘要 `b6fa13295e870c95bdb990b015fa057f8d72671e8d4a2f60712091d84dbb4523`。43 个已登记包同版异摘要，19 个未登记。正式锁 SHA-256 始终为 `d78f3e4b5e5e2c80f138b49523896cd3a453282fed6ca8b62decc7f3a2c57e35`。
2. 执行 `node --test tests/release-plan.test.mjs tests/catalog.test.mjs tests/rehearse-release.mjs`。[本轮输出](delivery-rehearsal.txt)共 7 项通过，失败 0，跳过 0。先用正式公钥验证历史 V1 夹具，再用临时 Ed25519 重签同一批历史声明，演练发布者沿用同一测试密钥迁入 V2。测试在临时副本构建候选包、生成模拟锁，用未开启开发选项的校验程序逐包检查，再签名和验签。正式公钥拒绝这些临时签名。
3. 初次模拟归档 62 包，接着四次各新增一包，每轮校验 62 个下载摘要，重试写入 0。实际读取归档并执行 Mock 生成器，默认 7 条。独立修改北欧极光的强调色和导航间距，逐份解压确认。最后以更高修订版本恢复 Mock 10 条。旧归档仍可下载，禁止直接覆盖同版内容和降低版本。
4. 首次故障注入模拟替换时旧目录已移除、上传中断，原实现留下空目录。修复后用原始验签字节恢复，再核对摘要，重试仅上传目录，已归档的包不重复上传。若恢复也失败，发布工具报告两次错误。未验证 GitHub 硬中断、长期不可达或生产源的表现。

原始日志在 `D:/myself-project/devkit-v31-post42/delivery/` 下的 `red.log`、`build.log`、`verify-development.log`、`verify-official.log` 和 `rehearse-2.log`。新 SDK 或业务变更后应在最新干净副本复跑。临时签名不同，每轮单独比对。
