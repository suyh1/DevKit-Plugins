# 插件统一接口参考

[返回开发手册](../development.zh-CN.md) · [常用开发示例](recipes.zh-CN.md) · [English](interfaces.md)

## 先选执行环境

先问功能要在哪里执行。生成一份 CSV 用工具 Worker，维护一套多人共用的数据用面板和主机服务，调整卡片样式用声明式布局。一个包可组合多个入口。下面的 `kind`、`capability` 和 `apiVersion` 一起决定宿主如何加载代码，商店分类只描述用途。

| 场景与示例 | `kind` | `capability` | `apiVersion` | 入口组与包内文件 |
| --- | --- | --- | --- | --- |
| [本机计算](../../examples/demo-upper/plugin.json) | `tool` | `tool-worker-v1` | 3 | `tools` → `tool.js`，可附带工作区 |
| [工作区面板](../../examples/demo-panel/plugin.json) | `workspace` | `workspace-ui-v1` | 4 | `workspaces` → `ui.js`，也可只扩展既有区域 |
| [浏览器绘图](../../plugins/mermaid/plugin.json) | `renderer` | `mermaid-v1`¹ | 1 | `tools` → `client.js` 和绘图库 |
| [离线搜索](../../plugins/task-search/plugin.json) | `enhancement` | `task-search-v1` | 2 | `features` → `worker.js` 和模型 |
| [通用协议](../../plugins/telnet/plugin.json) | `protocol` | `telnet-v1`¹ | 4 | `protocols` → `server/driver.mjs` |
| [原生驱动](../../plugins/serial-driver/plugin.json) | `driver` | `serial-driver-v1`¹ | 4 | `protocols` → 每个主机平台的 `server/driver.mjs` |
| [远程运行时](../../plugins/ssh-node/plugin.json) | `runtime` | `ssh-node-v1` | 1 | `features` → 每个目标平台的 `runtime.gz` 和 `LICENSE` |
| [只读资料](../../plugins/linux-manual/plugin.json) | `resource` | `linux-manual-v1`¹ | 4 | `features` → 消费方约定的数据文件 |
| [主题](../../plugins/theme-nord/plugin.json) | `theme` | `theme-v1` | 1 | `themes` → 明暗配色 JSON |
| [界面扩展](../../plugins/ui-right-frame/plugin.json) | `ui` | `ui-v1` | 1 | `ui` → 布局 JSON |

¹ 标记的是示例包的能力名。开发同类包时按实际协议及消费方选择名称，照抄能力名不会自动接入。当前常规包通过 `tools`、`workspaces`、`protocols`、`features` 注册。SDK 词表中的 `resources` 和 `providers` 尚不能作为常规包的入口组安装。

分清四个版本号。插件的 `version` 标识一次交付，[V3 签名目录](../../sdk/plugin-catalog-v3.mjs)使用 `schema: 3`，插件包仍使用 `format: 2`，表中的 `apiVersion` 标识适配器，`devkit:v1/*` 标识工作区公开模块。日常开发使用仓库固定的 [SDK 契约](../../sdk/plugin-contract-v2.mjs)和[构建器](../../scripts/build.mjs)，仅在平台接口升级时同步 SDK。

## 工具和浏览器客户端

在 `plugins/<id>/tool.ts` 用 [register](../../sdk/tool.ts) 注册顶层 `tools` 列出的局部 ID。显式写 `contributes.tools` 时，列表及顺序必须一致。以下示例对应 [demo-upper](../../examples/demo-upper/tool.ts) 的 `count` 字段。桌面表单的限制也要在 Worker 内检查。

~~~ts
import { register } from '../../sdk/tool'

register(['demo-upper'], ({ input, options }) => {
  const count = Number(options?.count ?? 1)
  if (!Number.isInteger(count) || count < 1 || count > 5) {
    throw Error('重复次数须为 1 至 5')
  }
  return input.toUpperCase().repeat(count)
})
~~~

- 请求带有 `id`、`input`、字符串选项表 `options`，可选 `file`、`right` 和 `operation: "inverse"`。处理器同步或异步返回字符串、`FileReport` 或含 `summary` 与 `files: [{ name, blob }]` 的结果。注册器限制单文件 128 MiB 和字符串结果 4,000,000 字符。异常信息会返回界面，避免包含原始输入或凭据。
- `client: true` 启用 [client/index.ts 构建](../../scripts/build-client.mjs)。工具可按局部 ID 导出 `tools` 下的编辑器和报告。需要在浏览器渲染时，参考 [runClient](../../plugins/mermaid/client/index.ts)，用 `assetUrl` 定位资源、响应取消信号、在 `dispose` 释放缓存。客户端、Worker 和主机服务分别构建，不能共享内存状态。
- 在工具客户端声明可选的 `directory`，例如 `{ section: 'check', position: 25, purpose: '按条件筛选字段' }`。`section` 只在当前分类里匹配分组，组内按 `position` 从小到大排序。内置项依次为 10、20、30，相同位置沿用注册顺序。无位置的排在组尾。`purpose` 仅描述操作，不包含实际输入或结果。旧宿主忽略该提示。
- 面板参数见 [ToolClientViews](../../tool-ui/tool-types.ts) 和[文件与文本报告指南](../../tool-ui/ReportPanels.md)。自定义 `Workbench` 可在同级声明 `inlineControls: true`，把可选的 `headingActions` 菜单放进自己的操作栏。宿主仍向辅助技术提供页面标题。
- `Document` 可用 `renderOptions?.([key])` 分组显示清单参数。把示例按钮移入编辑器时，给 `Frame` 设置 `inlineSample`，通过 `onSample?.()` 填入示例并保留宿主的撤销操作。忙碌时停用。旧宿主未提供这些属性时保留默认控件。
- 宿主可通过 `relatedWorkspaces` 提供同一插件内已启用的栏目。按局部 `id` 查找，显示 `name`，用户主动点击时才调用 `open()`。跳转不携带任务内容和文件权限。入口不可用或旧宿主未提供该属性时隐藏跳转。

工具客户端可从 `devkit:files` 获取 `captureRegion()`，工作区使用 `devkit:v1/files` 的同名方法。仅在桌面用户点击时调用，框选后返回 PNG Blob，取消返回 null。调用前检查方法是否可用，旧版宿主可提示粘贴系统截图。禁止从访客页面或后台发起截图。

提供 Workbench 的工具可用 imageAction 声明图片操作名称。用户在截图编辑区点击后，新任务通过 initialImage 接收 PNG File，按普通导入处理。接口可选，插件直接框选仍调用 captureRegion()，不要求先打开其他工具。

## 工作区公开模块

在 `components` 中填写组件名，在 `src/<组件名>.tsx` 默认导出 React 组件。用 `desktop[].component` 指向对应组件。将新工作区的插件目录加入 [tsconfig.json](../../tsconfig.json) 的 `rootDirs`。[构建器](../../scripts/build-workspace.mjs)生成 `createWorkspace(bindings)` 和导入清单。工具包也可同时声明 `components` 和 `contributes.workspaces`，见 [mock-data](../../plugins/mock-data/plugin.json)。

仅从[公开类型](../../sdk/host/workspace-v1.d.ts)和[运行时导出清单](../../scripts/workspace-exports.json)共同允许的模块读取宿主能力。插件自己定义请求和结果类型，校验外部数据。以[定时任务](../../plugins/cron-jobs/src/CronJobsWorkspace.tsx)读取状态为例，`get` 必须出现在对应[操作表](../../plugins/cron-jobs/service/actions.json)中。

~~~ts
import { opsRequest } from 'devkit:v1/operations'

type JobList = { jobs: { id: string, name: string }[] }
const loadJobs = () => opsRequest<JobList>('cron-jobs', 'get')
~~~

| 需要完成的操作 | 模块与接口 |
| --- | --- |
| 请求当前栏目数据 | `devkit:v1/operations` 的 `opsRequest`，协作面板使用 `devkit:v1/collaboration` 的 `collab` |
| 选择主机、查看本栏目访客授权 | `devkit:v1/connections` 的 `connectionSummaries()`，`devkit:v1/grants` 的 `visitorGrants(section)` |
| 获取接口定义、生成下载链接 | `devkit:v1/endpoints` 的 `readEndpoints()`，`devkit:v1/remote` 的 `workspaceUrl(section, action)` |
| 处理总览输入和用户确认 | `devkit:v1/useInputSeed` 的 `useInputSeed`，`devkit:v1/Confirmation` 的 `useConfirmation` |

面板收到 `active` 后再请求数据。切换栏目、停用或替换版本时，取消请求或忽略过期结果，清除定时器和订阅。权限变化后重新计算可用操作。需要跨版本保留编辑状态时使用[会话草稿](../../sdk/workspace-draft.ts)。

主机路径选择器 `devkit:v1/HostPathPicker` 支持可选的 `purpose` 和 `hint`。多次选择目录时，分别说明选择来源还是保存位置，以及成品会放在哪里。两项只用于显示。调用方仍需绑定已授权主机、文件或目录类型，并在服务端检查路径。旧宿主可忽略这两个提示。

## 主机服务与权限

### 最小操作表

假设面板已注册 `workspaces/notes`。先在 `plugin.json` 中声明服务与权限。这里仅列新增字段。允许访客查看列表和内容，另授予 `review` 后可保存自己的草稿。

~~~json
{
  "service": {},
  "permissions": [
    { "id": "review", "label": "保存个人草稿", "risk": "write" }
  ]
}
~~~

然后编写 `plugins/<id>/service/actions.json`。键使用本包入口路径，同一行的操作必须拥有完全相同的规则。

~~~json
{
  "workspaces/notes": {
    "list read": { "surfaces": ["desktop", "portal"], "permission": "enabled", "write": false, "scope": "shared", "maxBytes": 8192 },
    "save": { "surfaces": ["desktop", "portal"], "permission": "review", "write": true, "scope": "own", "maxBytes": 65536 }
  }
}
~~~

这两段只定义访问策略。还需实现 `service/index.mjs`，由主机安装启用插件并给访客授权。注册工作区、设置 `client` 或选择 `collaboration` 面板都不会自动开放网页访问。

| 字段 | 实施规则 |
| --- | --- |
| `surfaces` | 按调用方声明 `desktop`、`portal`、`service`、`plugin`、`cli`。命令行的 `command` 只允许 `cli`，转调的操作也要声明。 |
| `permission` | `enabled` 表示栏目基础访问权。其余权限须在 `permissions` 中声明。数组要求全部满足，`anyPermission` 额外要求至少满足其中一项。 |
| `write`、`scope` | 网页及插件间写操作必须要求具体权限。用 `shared` 表示共享数据，`own` 表示个人数据。服务须按已认证身份验证对象归属，不能相信请求中的所有者字段。 |
| `maxBytes` | 每次输入 1 至 16,100,000 字节。另受具体传输接口限制。清单内联 `actions` 每次最多 1 MiB，不得覆盖操作表中的规则。 |
| `methods` | 默认 `POST`。只读下载可额外声明 `GET`，并在服务中导出对应的 `download` 操作名。普通写入禁止 `GET`。 |

`risk` 取 `read`、`write` 或 `destructive`。只有显式声明 `presets` 的 `write` 权限参与编辑或协作预设。按需填 `["edit"]` 或 `["edit","collab"]`，协作预设还要在工作区入口启用 `collaborationPreset`。

仅在明确需要匿名服务时声明 `service.publicRoute`，为每个工作区单独声明 `public` 操作，唯一调用端为 `anonymous`，明确列出 HTTP 方法，使用 `enabled` 和 `shared`。一般访客访问沿用登录和授权流程。

[操作校验器](../../sdk/plugin-contract-v2.mjs)要求每个服务工作区及显示协议都有规则，展开后每包最多 512 项。构建器将紧凑 JSON 写为私有 `server/actions.json`，上限 128 KiB，摘要记入 `service.actionsDigest`。同一逻辑插件的所有平台包共用一份签名凭证，凭证上限 192 KiB。其他限制见[验收与交付](delivery.zh-CN.md)。重复操作、未知字段、漏列权限都会被拒绝。

### 加载、调用和释放

1. **加载**。在 [service/index.mjs](../../plugins/mock-data/service/index.mjs) 导出 `open(context)`，返回带 `request` 和可选 `close` 的管理对象。工作区上下文包含局部 `section`、完整 `entryKey`、存储目录 `directory`、包读取接口 `plugins` 和受限的 `managers`。仅在需要自动启动时声明 `service.background`，定时执行用 `service.consent.enable` 和 `disable` 说明影响。
2. **分发**。普通请求可由管理对象处理。桌面特有操作导出 `desktop(manager, action, input, context)` 并返回 `{ data }`。文件选择参考[定时任务](../../plugins/cron-jobs/service/index.mjs)的 `context.dialog`。共享 JSON 请求可导出 `shared(manager, action, input, context)`，自定义 HTTP 应答参考 [guest](../../plugins/project-todos/service/index.mjs)。需要资源索引时同时声明 `service.resources`、`workspace-resources` 操作和 `resources` 函数，只返回当前用户可见的条目。
3. **提交**。校验请求参数和当前权限。共享操作跨越异步等待后、真正写入前再次调用 `context.access.authorize()`。自定义 `guest` 处理器使用 `ensureCurrentSession()`。参考 [openCollection](../../sdk/collection.mjs) 在替换文件前复查。日志不得记录输入正文、密钥或会话令牌。
4. **释放**。长任务运行期间保留租约，完成、取消、断连和异常都要释放。在 `close` 停止定时器、关闭连接和文件。主机服务是受信任的 Node 代码，具备进程权限。[构建器](../../scripts/build-service.mjs)允许外部绑定 `devkit:service` 和 `node:*`，禁止向浏览器暴露服务代码及本机凭据。

### 跨栏目调用和能力依赖

[流量代理](../../plugins/traffic-proxy/service/index.mjs)把请求保存为模拟接口时，声明目标的完整入口键和允许调用的操作。

~~~js
const target = 'suyh1/mock-data/workspaces/mock'
export const dependencies = { [target]: ['create'] }
~~~

目标[操作表](../../plugins/mock-data/service/actions.json)须允许 `plugin` 端。界面可用 `workspaceGranted(target, 'edit')` 决定是否显示按钮。共享服务调用前用 `requireTargetPermission(target, 'edit', label)` 复核授权，通过 `managers.service(target).request(...)` 发起请求，目标在提交前再次核验。入口停用、同名或撤权时不能回退到其他提供方。

包级依赖在 `plugin.json` 单独声明，用于判断能否启用。提供方可声明 `"provides": [{"id":"palette","version":3}]`。下列消费方的次级工具 `tools/preview` 可使用 2 至 3 版的能力。

~~~json
{
  "requires": [
    { "id": "palette", "min": 2, "max": 3, "optional": true, "entries": ["tools/preview"] }
  ]
}
~~~

版本是 1 至 65535 的整数。可选依赖只能指向本包非主入口的工具或工作区，提供方不可用时只隐藏这些入口。必需依赖填 `optional: false` 并省略 `entries`，缺失、版本不符、冲突或循环会阻止激活。能力匹配不会授予操作权限。

## 协议、运行时、资料与搜索

常规工具和工作区使用默认构建器。需要自定义构建时，在插件目录的 `build.mjs` 导出 `buildPlugin(target)`，返回包内相对路径到文件内容的映射。可导出 `prepare()` 和 `requiredFiles(platform)` 准备并核对产物。保留第三方许可证。非外观包的构建器从实际文件生成 `assets.files`，每包最多 149 个资源文件。浏览器额外资源逐项列入 `webAssets`，不得包含 `server/`、`package.json`、原生模块或包外路径。

- **协议与驱动**。参考[内存回显示例](../../examples/demo-wire/driver.mjs)导出 `sessionKind` 与 `openSession(host, options)`。终端用 `terminal`，本机设备用 `device` 并提供 `listDevices`，文件会话用 `files` 并提供 `transferFile`。会话关闭和传输完成后释放资源。[显示协议](../../plugins/remote-desktop/plugin.json)由工作区面板和服务实现，须使 `sessionProfiles.localRoutes`、`portalAccess` 和后台操作表保持一致。
- **平台变体**。[原生驱动](../../plugins/serial-driver/build.mjs)按运行主机选包，[远程 Node 运行时](../../plugins/ssh-node/build.mjs)按远程目标选包并由 `runtimeInfo(target)` 返回 `nodeVersion` 和 `nodeSha256`。在 `targets` 声明 `win32-x64`、`linux-x64`、`linux-arm64`、`darwin-arm64`。各变体共用逻辑身份、入口和权限。验证缺包、停用和平台不匹配时的提示与降级。
- **资料和功能扩展**。[资料包](../../plugins/linux-manual/build.mjs)按消费方约定提供只读文件。服务通过包读取接口访问本包签名文件或资料包的公开数据。扩展既有工作区时可显式声明 `workspaces: []`，如[终端工具](../../plugins/terminal-tools/plugin.json)通过 `features` 和 `featureViews` 挂到 `terminal.toolbar`。
- **离线搜索**。在业务入口声明直接命令与示例。[搜索客户端](../../plugins/task-search/client/index.ts)负责识别和匹配，[语义 Worker](../../plugins/task-search/task-semantic.worker.ts)按 `catalog` 消息加载动作与向量，查询时返回对应请求 ID 和选中的动作。搜索不可用时，业务入口仍须能从目录打开。

### 协议参数与会话工具

协议字段的短标签可以用 `choices[].short` 声明，最多 24 个字符。`summary.format` 最多 160 个字符，只能用 `{字段名}` 引用已有数值或枚举。无法解析时显示原有参数列表。路径、用户名和密码不参与摘要。带 `portOverride` 的短枚举可在地址前显示为分段选择，手填端口优先。

桌面会话组件可读取可选的 `name`、`endpoint` 和 `fullscreen`，并向 `summaryTarget` 挂载当前会话的输入状态。未提供目标时保留工具栏里的状态。终端工具可以用 `view.cells` 将行内字符串偏移转换成终端列，用 `view.mark` 标记可见匹配，调用 `view.hint` 提示按键，用 `view.focus` 交还焦点。`view.watch` 返回取消订阅函数。卸载时取消订阅并清空标记和提示。旧版宿主只有 `lines` 和 `reveal` 时仍可逐行查找。

这些字段只控制界面显示，不增加 IPC 或共享权限。远程运行时准备入口依据本次桌面诊断和目录中匹配的目标平台显示。插件管理页仍负责权限确认与安装。返回后重新检测主机，才能确认运行环境。

### 双栏文件会话

文件驱动导出 `fileWorkbench = true` 后，支持该能力的主程序会复用双栏和传输队列。未声明时使用简版面板。会话内的 `transferFile(session, action, value, file, control)` 按顺序执行。

- `file-list` 返回 `directory`、`parent` 和 `entries`。每项包含 `name`、`path`、`kind`，可附字节数 `size` 和毫秒时间戳 `modified`。收到 `complete: true` 时列出全部子项，确保递归传输完整。
- `file-mkdir` 返回新目录路径，仅在 `merge: true` 时允许复用同名目录。`file-rename` 和 `file-remove` 校验子项名称，避免跟随链接递归操作。
- `file-upload` 和 `file-download` 接收桌面路径或网页数据流。支持另存名称，未经 `overwrite: true` 确认时，遇到冲突返回状态码 409 和“目标已有同名文件”。通过可选的 `control.signal` 接收取消，通过 `control.progress(bytes)` 报告本文件的累计字节数。

## 主题与界面扩展

这两类包只提供声明和 JSON 文件。不要添加服务、客户端脚本、任意 CSS 或远程资源。每个入口写明 `id`、`name` 和 `surfaces`。主题可以支持桌面 `desktop`、共享网页 `portal` 和独立快传页 `transfer`。只声明实际支持并验证的端。当前六个布局插槽仅在桌面端实现。

**配色**。在 `contributes.themes` 声明 `tokensVersion: 1`、[light](../../plugins/theme-nord/tokens/light.json) 和 [dark](../../plugins/theme-nord/tokens/dark.json) 两个路径。每份至少提供 `bg`、`surface`、`line`、`muted`、`text`、`accent`、`accent-ink`，颜色使用 `#RRGGBB`。以下配对的对比度都须达到 4.5∶1。

- `bg` / `text`
- `surface` / `text`
- `surface` / `muted`
- `accent` / `accent-ink`

仓库中的主题还用 `line-strong` 区分输入边界、`focus` 标出键盘焦点、`selection` 表示文本选区、`syntax-*` 区分代码。桌面工作台的草稿卡始终取当前主题包的深色配色。运行 `node --test tests/theme-ui.test.mjs tests/appearance.test.mjs` 检查各面板正文和禁用文字达到 4.5∶1，输入边界达到 3∶1。渐变和半透明导航还需在实际截图中取样文字下方的背景，同时复核减少透明度与性能模式。

可选的 `finish` 和 `heading` 分别描述材质和页题。宿主把硬阴影限定在识别主卡与已打开的浮层，将渐变放在编辑面外，保留普通工具卡的实底。衬线页题不会改变控件、表格和文件路径的字体。

由构建器提取 `themePreviews`，保持入口 ID 稳定。分别测试商店预览、取消、应用、缺失主题提示、不同的明暗主题和跟随系统。共享端按入口、端和安装版本复核授权，升级后检查重新授权，撤权后确认另一种模式仍可用。

**布局**。在 `contributes.ui` 声明 `slot`、`mode`、`layoutVersion: 1` 和 `layout` 路径。布局 JSON 的 `children` 必须按表内顺序填写。只有 `overview.widgets` 需要入口字段 `read`，其值须与布局 `variant` 一致，另在布局内填写 1 至 8 的整数 `limit`。

| `slot` | `mode` | `component` | `variant` | `children` |
| --- | --- | --- | --- | --- |
| `shell.layout` | `replace` | `frame` | `left`, `right` | `navigation`, `content`, `status` |
| `shell.navigation` | `replace` | `navigation` | `compact`, `spacious`, `top`, `floating` | `entries` |
| `overview.layout` | `replace` | `overview` | `columns`, `stack` | `search`, `actions` |
| `overview.widgets` | `append` | `toolLinks` | `history`, `favorites` | `title`, `links` |
| `tool.card` | `replace` | `card` | `accent`, `plain` | `icon`, `title`, `description`, `actions` |
| `shell.status` | `append` | `counter` | `opened`, `running` | `label`, `value` |

对照[收藏入口](../../plugins/ui-favorites-widget/plugin.json)和[布局文件](../../plugins/ui-favorites-widget/layouts/favorites-widget.json)，检查未授权时不读收藏，授权后仅列出可用入口。组合多个区域后单独替换、撤销并停用一项，确认其他区域保持原样。模拟一个扩展失效，核对局部回退和重试。

需要整套预览时，在同一包的 `contributes.ui` 中声明多个区域。每个替换区域只能选一个入口，追加区域可以选择多个。验证用户可以保留原区域，涉及历史或收藏数据的入口在未获授权时不读取数据。停用后检查重新启用能否恢复选择，卸载后检查本地选择与授权是否清除。

主框架决定侧栏位置，紧凑和宽松导航只调节行距。左右两侧都应测试末项键盘焦点与抽屉关闭后的返回位置。随仓提供的收藏和最近使用组件分别显示最多六个、四个可用工具，最近使用不展示输入。已打开计数包含工具任务和共享栏目，首页不计入。

## 按接口检查

在插件仓库运行以下命令，分别验证离线 SDK 的导入边界、工作区工厂、操作表和草稿恢复。它们只覆盖各自的契约，完整构建、真实主机联调和发布验收见[开发手册](../development.zh-CN.md)。

~~~sh
node --test tests/sdk-examples.test.mjs tests/workspace.test.mjs
node --test tests/service-actions.test.mjs tests/workspace-draft.test.mjs
~~~
