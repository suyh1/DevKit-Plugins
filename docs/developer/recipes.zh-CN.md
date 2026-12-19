# 插件实现示例与常见问题

[返回开发手册](../development.zh-CN.md) · [English](recipes.md) · [统一接口参考](interfaces.zh-CN.md) · [验收与交付](delivery.zh-CN.md)

## 让总览找到入口并带入输入

假设用户输入 `大写示例 hello`。在 [demo-upper](../../examples/demo-upper/plugin.json) 的工具入口中，`commands` 包含 `大写示例`。匹配成功后，工具收到参数 `hello`。工作区入口则通过 `seed.text` 收到完整命令，例如[代码项目打包](../../plugins/project-archive/plugin.json)会据此决定压缩等级。

| 需求 | 写在哪里 | 验收方法 |
| --- | --- | --- |
| 用名字或别名打开 | `desktop[].name`、`aliases` | 验证完整别名，不用常见词抢占其他入口 |
| 传入参数 | `commands` | 匹配字面前缀，后接空格或制表符与参数。核对路径、空格和模式 |
| 给出可尝试的问句 | `examples` | 在[匹配清单](../overview-matching.md)记录正例、相似但不应命中的输入及预期入口 |
| 打开后预填 | 工具使用 `sample`、`fields`。面板使用 `useInputSeed` | 重试或取消后再次挂载不应重复应用同一输入 |

每个入口的 `commands` 和 `examples` 各最多 32 项，每项为非空单行文本，最多 120 个 UTF-16 代码单元。`aliases` 适合完整别名。不要把宽泛的单字当作带参命令。

直接命令和示例由目标插件维护。内容识别、问句解析和语义排名由[离线智能搜索](../../plugins/task-search/client)维护。用同一组输入分别检查启用和停用搜索提供方时的行为。即使语义匹配不可用，用户仍能通过目录打开插件。需要交互核对时在主程序仓库执行 `npm run dev:plugins -- --desktop task-search mock-data`，将后一个目录替换为实际目标。

搜索维护者用 `node plugins/task-search/index.mjs --check` 检查向量缓存。用当前开发包运行宿主联调测试时，`tests/task-semantic-host.test.tsx` 会列出桌面目录中尚未预计算的短语。将缺失短语保存为 JSON 字符串数组，用 `node plugins/task-search/index.mjs --extend phrases.json` 仅补算新增项。仅在更换本地模型等确有需要时执行 `node plugins/task-search/index.mjs --rebuild`。该命令会改写 [action-vectors.json](../../plugins/task-search/assets/action-vectors.json) 中已有短语的向量，新增入口无需逐个重建整个模型。将实际变动纳入发布范围。

## 从文本工具扩展到文件和报告

先在 `desktop` 中声明输入和展示参数。需要自定义界面时在清单启用 `client: true`，在 `client/index.ts` 的 `tools` 对象下用局部工具 ID 作为键。Worker 负责处理数据，界面负责传参、预览和操作。

| 要实现的效果 | 字段或方法 | 可以对照的实现 |
| --- | --- | --- |
| 双输入、可导出的分析报告 | `analysis.ext`、`analysis.second`、`analysis.sampleTarget`，需要时设置 `largeFile` 和 `table` 的 `label`、`columns`、`details` | [前端性能分析](../../plugins/frontend-performance/plugin.json) |
| 切换模式并保留参数 | 字段的 `area` 选 `input`、`output` 或 `toolbar`，`hideWhen` 控制显示。`changeOption(previous,key,value,result)` 返回变化后的选项，`reportOptions(options)` 配置当前表单 | [Protobuf](../../plugins/protobuf/client/index.ts) |
| 自定义结果与工具跳转 | `Report` 接收 `text`、`source`、`options`。`destinations` 声明目标，接收方用 `receive` 适配参数 | [SQL 报告](../../plugins/sql-analysis/client/index.ts)、[接收与文件选项](../../plugins/code-format/client/index.ts) |
| 选择文件并设置导出名称 | `file.accept`、`table`、`Fields`、`ResultFields`、`onPick`、`exportSuffix`。文本解析器可用 `fileOptions(fileName)` 提供初值 | [工作簿](../../plugins/excel/client/index.ts)、[Parquet](../../plugins/parquet/client/index.ts) |
| 图像对照与预览 | `file.image`、`second`、`Header`、`Preview`，自定义样式设 `styles: true` 并提供 `client/ui.css` | [图片](../../plugins/image-tools/client/index.ts)、[字体](../../plugins/font-inspector/client/index.ts) |
| 在浏览器绘图 | `runClient` 处理 `input` 和 `options`，通过 `assetUrl` 加载 `webAssets`，响应 `signal`，在 `dispose` 释放缓存 | [绘图客户端](../../plugins/mermaid/client/index.ts)、[依赖和许可证打包](../../plugins/mermaid/build.mjs) |

将第三方依赖锁定在插件仓库，保留许可证。默认[工具构建器](../../scripts/build-tool.mjs)将 Worker 打成独立模块，按 `libraries` 收集依赖的许可证和附带声明。文件仅留在当前会话，导出工作区时不携带原始文件。检查文件切换、空文件、超限、模式往返、目标插件停用、导出内容和窄屏。完整工具回归可在主程序仓库运行 `node scripts/dev-regression.mjs tool-plugins`。

## 在插件变更时保留草稿

工作区编辑器可以接收可选的 `draftSession` 属性。宿主按会话、插件和栏目分别保留内存中的编辑状态。编辑器仍需校验权限、资源 ID 和已保存版本。同一访客以相同权限重新登录可以继续编辑。退出登录、切换访客、权限变化或关闭页面都会结束这次保留。请勿将草稿写入本地存储、日志或插件包。

- 使用 [工作区草稿接口](../../sdk/workspace-draft.ts) 的 `useDraftEditor` 管理关闭时值为 `null` 的表单。取消或保存成功后将值设为 `null`。可参考[定时任务](../../plugins/cron-jobs/src/CronJobsWorkspace.tsx)。
- 复杂编辑器在初始化时用 `draftSession?.read<Draft>('review-v1')` 读取兼容的草稿，在每次渲染时调用 `useWorkspaceDraft`。传入同一个格式标识以及包含 `resource` 和 `data` 的对象。保留资源标识和原始版本，遇到冲突时请用户重新核对。多条并行草稿需在 `data` 内按资源区分。没有改动时传入 `null`。格式不再兼容时更新标识。
- 如果可以直接保存，提供异步 `save` 回调，仅在写入成功后返回 `true`。用户选择保存后再变更插件时，保存失败会阻止操作。涉及执行任务、发送数据等操作时省略回调，允许在本次会话保留输入。插件只调用 `useBeforeUnload` 时，宿主可以在管理页变更前提示用户取消并返回编辑，无法在外部替换后还原插件未提供的内容。
- 使用 `useInputSeed` 接收总览带入的文本。自行接收输入的组件应在处理后调用 `seed.consume?.()`，避免取消后重新挂载时再次弹出相同输入。

用 `node --test tests/workspace-draft.test.mjs tests/env-vault.test.mjs` 检查组件替换、权限收回、保存和重试。另在宿主运行 `node scripts/smoke-portal.mjs --plugins-only` 验证共享页在慢网、断连、重登和停用后的状态。

## 说明配置文件和升级恢复

将持久数据放在服务取得的存储目录中。不要写回安装包或把主机绝对路径写入清单。对需要向用户解释的文件，在 `plugin.json` 中增加 `configGuide`。参考[流量代理](../../plugins/traffic-proxy/plugin.json)，用 `folder` 和 `title` 标识目录及用途，`files` 将文件名映射到说明。若恢复后会重新启用任务或影响连接，用 `restoreNotice` 提醒用户先检查什么。

每个插件可登记 1 至 8 个不同目录，每个目录 1 至 24 条文件说明。标题最长 80 个字符，单条说明和恢复提示各最多 240 个字符。省略整个字段即可不提供配置说明。配置说明只用于展示，不授予读写权限。

升级前复制旧版数据到隔离目录，分别验证读取、迁移、重复启动、写入中断和恢复。保留可识别的版本信息与迁移前副本。遇到未知版本时保留原文件，向用户说明处理办法。恢复后的服务仍需检查授权，不能用恢复的配置替代当前授权。

## 给访客开放一个栏目

先用[统一接口的最小操作表](interfaces.zh-CN.md#最小操作表)确定哪些端可以调用哪些操作。下面是容易漏掉的几种边界。

- **权限变化**。组件拿到的可用入口和可编辑范围会变。只显示当前获准的操作。主机每次请求都要重新校验。测试只读访客直接提交保存，在等待期间撤权，再检查文件与数据库均未被修改。
- **关联操作**。目标工作区的 `shortcuts` 写明 `from`、`action`、`label`。`create` 引用本入口的 `permission`，`open` 可设固定 `prefix`。来源和目标均开放才显示。`invitePaths` 只接受固定路径前缀以及 `uuid` 或 `ipv4` 类型。参考[接口模拟服务](../../plugins/mock-data/plugin.json)。
- **独立服务**。对签名声明中的可共享栏目，环境变量为 `DEVKIT_SHARE_<栏目>` 和 `DEVKIT_<栏目>_<权限>`。将栏目和权限转换为大写，`-` 替换为 `_`，`/` 替换为 `__`。例如 `DEVKIT_PROJECT_ARCHIVE_CREATE` 与 `DEVKIT_PROJECT_ARCHIVE_DOWNLOAD` 分别控制创建和下载。重名会被拒绝。先核对主机实际注册的栏目和授权，避免复用其他提供方的旧配置。
- **会话与协议**。在 `sessionProfiles` 声明名称、端口、`tips` 和字段范围。CSV 表头使用字段键。标记 `identity` 的字段变化后需重新提供凭据。显示协议的 `secondary.platform` 选择附加会话目标，用户自定义端口使用 `displayPort`。参考[连接指南](../connections.zh-CN.md)和[远程桌面](../../plugins/remote-desktop/plugin.json)。
- **协议授权**。`portalAccess` 将已注册的 `features` 或 `protocols` 入口关联到来源栏目、`grants` 和 `routes`。连接协议使用 `lan-hosts`。额外授权要在 `permissions` 声明，确保操作表、`localRoutes` 和网页操作一致。路由不会代替身份与资源校验。参考[协议联调](../../tests/protocols.host.mjs)。在主程序仓库运行 `node scripts/dev-regression.mjs sessions` 验证桌面会话。

## 排查开发问题

| 表现 | 先检查什么 |
| --- | --- |
| `invalid primaryEntry` | 用合并后的 `contributes` 对照 `组/局部名`，不要填写完整键或展示名 |
| `unregistered categories` | 检查是否使用有效小类。核对覆盖项和领域也在[词表](classification.zh-CN.md)中 |
| `Desktop entry must belong to its plugin` | 比对 `group` 和 `id`，确认工具列表和工作区声明属于本包 |
| 能打开工作区，访客却看不到 | 检查启用版本、服务、操作表的 `portal`、访客栏目权限和当前会话。不要靠开放匿名路由排错 |
| 本地能打包，类型检查失败 | 检查 `components` 文件名、`rootDirs`、[公开类型](../../sdk/host/workspace-v1.d.ts)和[允许的导出](../../scripts/workspace-exports.json) |
| 自动联调没有运行目标插件 | 在主程序仓库用目录名显式执行 `npm run dev:plugins -- mock-data`，替换为真实目录。检查变量和依赖，按[交付手册](delivery.zh-CN.md)补齐测试 |

平台维护者确需更新公开接口时，先将 `DEVKIT_HOST_REPO` 设为可信源码绝对路径，在插件仓库运行 `npm run sdk:update`，逐项检查 SDK 差异，再完整构建并运行 `npm run test:host`。`npm run audit:host` 会严格检查宿主耦合。不要通过扩大豁免或修改测试基线绕过检查。

## 附录：仅在本地练习文本转换

以下 SDK 1 练习适合先验证纯文本算法。生成的包不能作为官方签名插件直接安装。需要桌面入口时，使用[主手册中的工具接口 3](../development.zh-CN.md#第一次运行)，把转换逻辑接入 `register`。

按首页安装依赖，在仓库根目录运行以下命令。开发工具在当前目录新建 `my-tool/`，若已存在同名目录则停止，避免覆盖源码。

```sh
npm run plugin -- create my-tool
```

打开 `my-tool/index.mjs`，让工具把每行前后的空白去掉，删除空行并保留首次出现的文本。

```js
export function transform(text) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  return [...new Set(lines)].join('\n');
}
```

`transform(text)` 接收字符串，返回字符串或解析为字符串的 Promise。每次运行 `dev` 都会重新载入入口。完整示例在 [examples/unique-lines](../../examples/unique-lines)。

```sh
npm run plugin -- validate my-tool
npm run plugin -- dev my-tool "  hello  "
npm run plugin -- build my-tool
```

预期输出为 `hello`。打包后查看 `my-tool/dist/my-tool-1.0.0.devkit-plugin` 和终端输出的 SHA-256。使用 `npm test` 验证中文、重复行、Windows 换行、清单错误和禁止打包的路径。

### 本地文本工具字段

| plugin.json 字段 | 约定 |
| --- | --- |
| id | 小写英文字母开头，后续使用小写字母、数字和分隔用的短横线，最长 64 字符。官方 ID 保留 |
| name | 展示名称，1 至 80 字符 |
| version | 独立的主版本、次版本和修订号，从 1.0.0 开始 |
| apiVersion | 数字 1 |
| kind | `text-tool` |
| entry | `index.mjs`，使用独立的 ES 模块 |
| permissions | 空数组 |

`validate` 检查清单和入口文件，`dev` 会执行代码并检查返回值。空权限数组仅用于描述接口，开发命令没有沙箱。请勿运行未审查的第三方源码。打包只读取这两个普通文件，每份上限 1 MiB。依赖本地其他文件的工具应先打成单个入口。开发包不会自动进入官方清单。
