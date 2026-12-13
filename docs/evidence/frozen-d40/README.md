# D40 版本提示复验

Windows x64，开发测试签名。冻结主程序 3b9940522c4403d95901f465882ae485654e90b4，插件 ea274d9。本机路径 D:/myself-project/devkit-v31-backup-20261213/freeze-d40/source/artifacts。签名、摘要匹配但接口不支持时，导入和预览均拒绝。已安装版本仍可用，冷安装无注册项，提示明确指出 v99。见 [改名、合并、拒绝及回滚](evolution.json)。

[桌面](desktop.json)及[服务](service.json)实测同一批 38 个插件六步。四项构建摘要前后一致。继续使用 Electron 加载 ASAR 与解压后的 ZIP。安装程序仅核验摘要。此次仅构建归档在冻结目录保持不变，工作仓库同期另行开发启动恢复，另有未提交测试脚本，不能把这次结果用于新代码。

- app.asar 1b3b3cf934c7b8622bc3231e7aa348db819dba072e19fe5fd0585e51d7f197a4
- DevKit_3.7.0_x64-setup.exe 26cfbb145bba6f2e16ae5835fbe2a1ca9e7b32793f9f253780a06bbffaec85df
- DevKit.exe ebf1b490a17c41074321c16633647143c6c1158b26b37e72e1cfc110de1208ff
- DevKit_ProjectCenter_3.7.0_node24.zip 0596a8c1be40ec75ed413b775f8c2c87c7a650c34277e2011af02568991f6816
