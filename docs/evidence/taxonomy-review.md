# 分类验收复核

**[D41 复核](frozen-d41/README.md)**　D38 的未知接口版本提示问题在 3b99405 修正。D40 和 D41 已验证 v99 提示。下文保留原轮次结论。

2026-12-13 · Windows x64 · Node 24.14.1 · Electron 45

主程序 [017661b](https://github.com/suyh1/DevKit/commit/017661b7ce3ca8ef7acf1c54e1ae3ae7d865558d) 的 [D38 冻结构建](frozen-d38/README.md)。“通过”仅指附录 B 对应断言，未覆盖的交付条件单独列明。复跑 [分类测试](../../tests/taxonomy.test.mjs) 共 10 项，全部通过，无跳过。其中 C06 两项，C10 另由冻结服务实测。

| 编号 | 本轮结论 | 实测和证据 |
| --- | --- | --- |
| C01 | 通过 | [实际目录](frozen-d38/catalog.json)与附录 A 对照。43 个业务平台包、58 条声明归并成 38 个逻辑插件与 53 个公开入口。四种平台筛选结果都保留三个远程目标。本项为目录筛选，未连接远程设备。 |
| C02 | 通过 | [实际目录](frozen-d38/catalog.json)分别命中生成工具与模拟工作区，选择两个类别合并为一个插件。 |
| C03 | 通过 | 分类测试在隔离词表新增音频领域，AI 与传统算法均归转换，调用引擎归提供者。 |
| C04 | 通过 | 分类测试按交互、转换、运行支持、资源核对读屏、转写、驱动、词典的声明。 |
| C05 | 通过 | 分类测试使用真实主题和导航声明，加上虚构的出图工具和指标卡，四类筛选结果正确。 |
| C06 | 通过 | [1a580a9](https://github.com/suyh1/DevKit-Plugins/commit/1a580a938312b994a1ec2752984d1b3739adefcd) 在临时目录先验证合法声明，再逐项拒绝错误领域、分类、重复平台、无效主入口、未声明覆盖与替代环，校验错误路径。运行构建入口的声明阶段。 |
| C07 | 附录断言通过，第 5.4 节提示待修复 | [桌面目录](frozen-d38/desktop.json)、[草稿](frozen-d38/catalog-draft.json)、[冻结服务](frozen-d38/catalog-evolution.json)共同覆盖。详见下文。 |
| C08 | 通过 | 分类测试确认不同入口的类别与领域不会拼成命中。冻结[受限访客](frozen-d38/restricted.json)直达链接没有出现受限面板，按名称及链接检索均无选项，接口返回 404。已开放栏目但缺操作授权返回 403，获授权返回 200。[窄屏](frozen-d38/hidden-390.png) · [桌面](frozen-d38/hidden-1360.png)。 |
| C09 | 通过 | 分类测试对相同领域分别核对查阅、分析、验证、保护，按输出目的分类。 |
| C10 | 通过 | [冻结服务](frozen-d38/restricted.json)的 taxonomy 记录包含四次未授权拒绝、保持停用、旧入口映射及回滚摘要。 |

## C07 复验边界

- [原目录用例](../../scripts/frozen-catalog.cjs)在 390 与 1360 像素切换中英文，旧筛选映射至两个新类。拆分及回退后仍是同一个插件，收藏和共享权限不变。
- [草稿用例](../../scripts/frozen-catalog-draft.cjs)复用 D38 桌面归档与同一对签名离线包。新建任务输入“留存草稿-d38-42”，升级并拆分类别，再回滚。三次读取输入均相同，工具及权限注册表保持一致，回滚后实际输出两遍原文。首次使用普通文本框选择器时未找到编辑器，改用实际的 CodeMirror 输入区后通过。该用例验证当前会话的草稿，不推断所有业务存储格式的兼容性。
- [改名与合并用例](../../scripts/frozen-catalog-evolution.mjs)通过解压服务的公开接口创建隔离存储。使用本次进程的临时 Ed25519 公钥，密钥不落盘。此用例与正式签名及桌面预置信任根分开统计。离线导入后先保留分类键改中英文名称，再将两个历史键映射至同一个新类。两个旧键和新键都只命中同一插件及入口，未知键不命中。每轮检查注册、权限、真实执行及越权拒绝。改名和合并验证签名元数据与服务端筛选，桌面实际渲染检查覆盖拆分和回退。
- 未来版本的工具包通过目录验签和文件摘要校验。已安装时拒绝不支持的升级，仍可使用上一版。全新安装时同样拒绝且不注册。**D38 未通过第 5.4 节的错误提示要求**，原因是接口版本 99 未在导入失败信息中显示，实际提示要求检查清单。后续应在匹配签名及摘要后明确告知所需接口版本，再补验。
- 桌面归档及独立服务的运行文件测试前后 SHA-256 相同。安装程序及其余构建文件的整组对比见 [D38 记录](frozen-d38/README.md)。测试未修改原始分类表、正式版本锁或已冻结的文件。

## 复跑

在插件仓库运行。将 D38 冻结目录通过环境变量 `DEVKIT_FREEZE` 指定。桌面用例还需在 `DEVKIT_TEST_ELECTRON` 指定本机 Electron 可执行文件，输出目录必须尚不存在。

```powershell
node --test tests/taxonomy.test.mjs
$f = $env:DEVKIT_FREEZE
node scripts/frozen-catalog-evolution.mjs "$f/extracted"
$out = Join-Path $env:TEMP ([guid]::NewGuid().ToString())
$asar = "$f/source/artifacts/desktop-runtime/DevKit-win32-x64/resources/app.asar"
& $env:DEVKIT_TEST_ELECTRON scripts/frozen-catalog-draft.cjs "$f/packages" $asar $out
Get-Content "$out/draft.json"
```

