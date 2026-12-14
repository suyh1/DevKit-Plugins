# 插件开发手册

保存插件入口时使用 `发布者/逻辑插件/入口组/局部名`。不同插件可以复用非独占的局部名。短名有歧义时须使用完整入口键。权限始终绑定发布者、逻辑插件和声明的入口，更新目录不能授予权限。仅受信任的第二版签名包可以激活。

[English](development.md) · [回到首页](../README.zh-CN.md)

## 签名目录第二版

公开契约快照位于 sdk/plugin-contract-v2.mjs。每个逻辑插件填写 logicalId、primaryEntry、outcome、taxonomyVersion、category 和 domains。分类和领域只引用 registry 中的稳定 ID。非主入口可用 entryOverrides 覆盖。桌面工具的 fields 声明输入标签、默认值及范围，插件执行时仍要验证输入。以 examples/demo-upper 为例。

开发验证允许尚未登记的包。正式验证仍要求完整发布锁，开发包不能直接发布。插件开发和分类维护仅改本仓库。

## 工作区、后台与搜索

需要服务的插件在 `plugin.json` 中声明 `"service": {}`，在 `service/index.mjs` 导出 `open(context)`。构建器把依赖打进一个仅供主机加载的模块，目录和包内清单记录相同的 SHA-256。主机只加载启用版本。后台代码拥有宿主进程权限，只使用可信、审查过的源码。

- `open` 返回提供 `request` 和可选 `close` 的对象。按需导出 `desktop`、`guest` 或 `shared`，共享写入需检查权限并在提交前重新核对会话。运行中任务使用租约，结束时释放连接、定时器和文件。
- 需要随插件启用而启动时声明 `background`。涉及定时执行时，用 `consent.enable` 和 `consent.disable` 提供启停说明。资源索引通过 `resources` 返回当前用户可见的条目。不对浏览器公开服务文件。
- 工具编辑区、预览、选项校验及输出合并可由 `client/index.ts` 提供。工作区面板使用 `createWorkspace(bindings)`。参考地理与坐标、团队知识库和代码项目打包。
- 直接命令与示例放在目标插件的 `desktop`。内容识别、问句与语义排序由 `plugins/task-search/client/` 和本地 Worker 维护。没有搜索插件时，工具仍可从目录打开。

## 从一个文本工具开始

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

`transform(text)` 接收字符串，返回字符串或解析为字符串的 Promise。每次运行 `dev` 都会重新载入入口。完整示例在 [examples/unique-lines](../examples/unique-lines)。

```sh
npm run plugin -- validate my-tool
npm run plugin -- dev my-tool "  hello  "
npm run plugin -- build my-tool
```

预期输出为 `hello`。打包后查看 `my-tool/dist/my-tool-1.0.0.devkit-plugin` 和终端输出的 SHA-256。使用 `npm test` 验证中文、重复行、Windows 换行、清单错误和禁止打包的路径。

## SDK 1 的文本工具协议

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

## 在发布前联调工具和工作区

使用 Node.js 24，在 DevKit 与 DevKit-Plugins 两个仓库分别运行 `npm ci --ignore-scripts`。两个仓库可以放在同一级目录。放在其他位置时，将 `DEVKIT_PLUGINS_REPO` 设为插件仓库的绝对路径。只对自己编写或审查过的源码运行联调。

**新增或修改插件后，在插件仓库运行 `npm test`。** 测试通过后，`posttest` 自动从宿主执行 `node scripts/dev-plugins.mjs --if-changed`，无窗口验证 `plugins/` 中未提交的新建、已暂存和未暂存改动的构建、安装和入口注册。它按顺序检查 `../DevKit` 和 `../toolkit`，默认只选用 Git 来源为 `suyh1/DevKit` 的宿主。其他位置或受信任的 fork 可通过 `DEVKIT_HOST_REPO` 指定宿主绝对路径。自动联调会将 `DEVKIT_PLUGINS_REPO` 指回当前插件仓库。

没有待检查的插件、缺少合适的宿主或依赖未准备好时会打印跳过原因，不会下载宿主。联调失败会让 `npm test` 失败。提交前核对实际启用的插件。如果宿主暂不可用，先按下文单独检查开发包，待宿主可用后再补做联调。

也可以从 **DevKit 主仓库** 运行以下命令。`--smoke` 用于桌面界面和交互变更的 Electron 回归，`--desktop` 打开交互预览。需要 Electron 时先在主仓库运行 `npm rebuild electron`，无显示器的 Linux 运行回归时加上 `xvfb-run -a` 前缀。

```sh
npm run dev:plugins -- cron-jobs protobuf
npm run dev:plugins -- --changed
npm run dev:plugins -- --smoke cron-jobs protobuf
npm run dev:plugins -- --desktop cron-jobs protobuf
```

`--changed` 自动选择 `plugins/` 下尚未提交的新增和修改。已提交的改动请明确指定插件目录。修改共享 SDK 或构建逻辑时，选择受影响的代表插件，例如上面的 `cron-jobs` 工作区和 `protobuf` 工具。

只检查构建结果时，从 **插件仓库** 运行以下命令。它会在指定的绝对路径生成两个 `.devkit-plugin` 包和一份无签名的 `dev-plugins.json`，最后打印文件路径。每次使用仓库外全新的目录，或已存在的空目录。脚本拒绝相对路径、链接作为目标目录及非空目录。它不会更改 `dist/`、官方清单、版本记录或指南，也不执行签名和发布。

```sh
node scripts/build.mjs --dev-output /tmp/devkit-review-01 cron-jobs protobuf
```

在 Windows PowerShell 里也可使用 `npm run build:dev -- "$env:TEMP\devkit-review-01" cron-jobs protobuf`。每次至少选择一个 `plugins/` 下的目录名，不可重复。使用 `serial-driver` 或 `ssh-node` 时会构建该插件的全部目标平台。清单保留发行构建的元数据格式，联调读取本地包，URL 不代表已发布。正式安装仍需受信任的签名清单。

### 新增尚未发布的入口

在插件仓库复制[工具示例](../examples/demo-upper)和[工作区示例](../examples/demo-panel)即可试建。以下命令使用 Node.js，适用于各平台。它会创建两个新目录，遇到同名文件时停止。首次试建无需在 `registry/versions.json` 登记。

```sh
node -e "const fs=require('node:fs'); for (const id of ['demo-upper','demo-panel']) fs.cpSync('examples/'+id,'plugins/'+id,{recursive:true,force:false,errorOnExist:true})"
npm run build:dev -- /tmp/devkit-review-02 demo-upper demo-panel
```

Windows 请将第二条命令中的路径替换为 `"$env:TEMP\devkit-review-02"`。工具注册的 `demo-upper` 接收 `hello`，返回 `HELLO`。工作区工厂提供 `DemoPanel`，激活后显示 `Hello, DevKit!`。运行 `node --test tests/dev-output.test.mjs` 可在独立副本中验证两个示例，原仓库不需要先复制示例。

在主仓库运行 `npm run dev:plugins -- demo-upper --run demo-upper hello` 即可验证文本结果。运行 `npm run dev:plugins -- --smoke demo-upper demo-panel` 可以验证临时工具卡片和工作区。每次从当前源码重建，修改后可直接重跑，无需预先升版。主程序按正式安装的方式加载入口。新增桌面入口不会获得共享权限。

在支持动态入口的主程序中，文本工具和桌面工作区可随签名包独立发布。名称、展示、总览匹配、帮助和回归用例都在插件仓库维护。试用示例应放在独立开发副本中，避免示例进入后续正式构建。详见[主程序联调指南](https://github.com/suyh1/DevKit/blob/main/docs/plugin-development.md)。真正发布时按下文的升版流程处理。

## 官方适配器

通用 SDK 和官方适配器共享 [打包器](../sdk/package.mjs)。早期版本只写入 ID 与版本，新包嵌入双语元数据和目标平台。请保持 ZIP 条目顺序、时间戳和换行稳定。

- [Mermaid](../plugins/mermaid/build.mjs) 提取锁定依赖中的浏览器脚本和许可文件。版本号与 Mermaid 库单独管理。
- [待办清单](../plugins/project-todos/build.mjs) 将 React 和宿主组件作为外部参数，入口为 `createWorkspace(bindings)`。[宿主类型声明](../plugins/project-todos/src/todo-plugin-api.d.ts) 列出表单、确认框、文件选择、工作台导航和共享请求接口。新增交互优先复用这些接口。服务模块导出 `createTodoLists(directory)`，用 `request` 访问，结束时调用 `close`。访客只能读取已共享清单，写入须获授权，保存带 revision。
- [远程托管](../plugins/ssh-node/runtimes.mjs) 为 Windows x64、Linux x64 和 Linux ARM64 目标机打包。macOS 可管理这些目标。首次构建从 Node.js 下载发行包并校验归档、二进制和许可证。离线构建可设置 `DEVKIT_SSH_NODE_DIST_DIR` 指向含三个原始归档的目录。

## 修改和发布

只提交开发中的源码时，保留已发布版本及摘要。运行 `npm run build` 和 `npm run verify -- --development`。跨版本检查可在有宿主副本时运行 `npm run test:host`，或单独运行[兼容性工作流](../.github/workflows/compatibility.yml)并指定主程序提交。发布流程只使用本仓库的 SDK 和构建脚本。开发检查仍会核对每个包的内容、文件摘要、入口和宿主契约，并标出与已发布版本不同的包。普通源码推送只运行检查。推送包含 `registry/versions.json` 的变更或手动运行发布工作流时，必须通过正式的 `npm run verify`，之后才能上传、签名和发布。

1. 修改对应的 `plugins/<名称>/plugin.json` 版本。修复增加修订号，向后兼容的功能增加次版本，破坏兼容性时增加主版本并先协调宿主支持。操作前确认旧版仍可打开既有数据。
2. 运行 `npm run release:prepare` 完整构建。核对 [registry/versions.json](../registry/versions.json) 的版本、SHA-256 和批次标签以及生成的文档。相同内容沿用下载链接，同版内容变化会报错。日期取自准备发布的电脑，批次标识取自本次新增包文件名和摘要，格式为 `plugins-YYYYMMDD-12位摘要`。同一插件的各平台共用一个版本和批次。
3. 运行 `npm test`、`npm run build`、`npm run verify`。在 PR 中说明变更、测试输入、权限和数据迁移。PR 只检查和构建。
4. 合入 DevKit-Plugins 仓库的 main 或在该分支手动运行 [插件工作流](../.github/workflows/plugins.yml)。工作流为构建产物生成来源证明，按批次发布新增的包。校验所有引用的下载文件后，再刷新[分类下载目录](https://github.com/suyh1/DevKit-Plugins/releases/tag/plugin-catalog-v2)和签名清单。仅改文档不会创建新批次。同名不同内容会导致发布失败。可在下载目录执行 `gh attestation verify mermaid-1.3.0.devkit-plugin --repo suyh1/DevKit-Plugins` 核对来源。

## 独立更新

DevKit 从独立的 `plugin-catalog-v2` 下载 `official-plugins.json`。签名清单引用的批次必须保持可下载。在 GitHub 上核验新清单和所有下载文件后，才可以下架清单不再引用的旧版本。离线升级请将对应的签名清单与插件包一起分发。

工作流在生成来源证明前使用 Ed25519 为 `{schema, plugins}` 的 UTF-8 JSON 签名。私钥只放在 Actions 的 `DEVKIT_CATALOG_SIGNING_KEY` 密钥中，更换公钥须先协调客户端更新。

## 官方目录与搜索插件

在插件描述中分别填写用途分类 `category`（取自 `registry/categories.json`）、技术类型 `kind`、宿主接口 `capability`、内置图标名 `icon` 和中英文名称。平台由构建脚本按目标展开，通用包标记为 `all`。完整构建后运行 `npm run docs:update` 和 `npm run test:docs`，提交两份 README。工作流从同一目录生成分类下载说明。

离线智能搜索使用插件接口 2。它自带本地模型、词表、预计算索引、WASM 和模块 Worker。宿主传入每个操作的短语，插件在本地补算未收录的短语，按原顺序返回分数。插件判断主题、得分和领先幅度，返回当前动作序号或无匹配。宿主校验序号和权限，参数由目标插件解释。旧协议仍可收发分数。旧版主程序会忽略这项插件。

执行 `node plugins/task-search/index.mjs --check` 检查缓存向量。模型更换后，使用 `node plugins/task-search/index.mjs --rebuild` 对现有短语重新计算，输出到 `plugins/task-search/assets/action-vectors.json`。索引内容变化时请更新插件版本和摘要。

## 维护插件功能介绍

构建会把每个目标的分类、平台和双语使用说明等公开信息写入包内的 `plugin.json`，签名前逐项核对目录。调整写入包内的字段时要同步更新插件版本。

在每个 `plugins/<id>/plugin.json` 写清楚名称、用途、使用入口、输入与结果，字段依次为 `name`、`description`、`entry`、`input`、`output`，并提供加 En 后缀的英文版本。功能变化时同时修改对应字段。构建会自动刷新分类 README 和[插件功能指南](plugins.zh-CN.md)。只调整文档模板可直接运行 `npm run docs:update`。CI 会校验字段，发布成功后将未提交的生成结果同步到 main。

工具插件使用接口 3，声明 `kind: tool`、`capability: tool-worker-v1` 和负责的 `tools` 列表。在 tool.ts 用 sdk/tool.ts 的 register 注册处理器。宿主负责选取文件、预览、取消和保存，插件在模块 Worker 内计算并返回字符串、文件报告或图片列表。通用文本工具直接使用桌面表单，复杂交互可在插件工作区中实现。

## 声明插件入口

在 `plugin.json` 使用可选的 `desktop` 数组。每个对象的 `group` 为 `tools` 或 `workspaces`，`id` 必须属于该插件的同组入口。可填写 `name`、`description`、`examples` 和 `commands`。文本工具可设置 `sample`、`input`、`output` 和 `action`，工作区可用 `component` 指定导出的组件。示例见 [demo-upper](../examples/demo-upper/plugin.json) 和 [demo-panel](../examples/demo-panel/plugin.json)。

命令是字面前缀，后接空格或制表符与参数。工具接收参数文本，工作区通过 `seed.text` 接收完整命令并调用 `seed.consume?.()`。例如[代码项目打包](../plugins/project-archive/README.md)会自行解析压缩等级。每组最多 32 条命令和 32 条示例，每条不超过 120 字符。使用有辨识度的命令，示例可供离线语义搜索使用。宿主已内置的入口和已有归属受保护。旧客户端可能忽略新声明。

官方插件可以在源码 `plugin.json` 的 `contributes` 字段中覆盖默认值。构建器将完整声明同时写入插件包和待签名的目录。每个包至少要提供一个入口。每项都是宿主支持的 ID 数组，插件名称或翻译不会影响入口。同一逻辑插件的同组入口 ID 必须唯一。不同插件可以复用非独占的局部名，跨插件引用时使用完整入口键。同一驱动的多平台包共用一份声明。

| 字段 | 省略时的默认值 | 示例 |
| --- | --- | --- |
| `workspaces` | 工作区插件提供与自身 ID 同名的栏目，其余为空 | 文档插件提供 `["knowledge", "dev-docs"]`。仅扩展现有栏目的工作区插件填写 `[]` |
| `tools` | 沿用顶层的 `tools` | 绘图插件提供 `["mermaid-diagram"]`。工具 Worker 继续在顶层登记工具 |
| `protocols` | 空 | 远程桌面提供 `["vnc", "rdp"]` |
| `features` | 增强和运行时插件使用 `capability`，其余为空 | Linux 命令手册提供 `["linux-manual"]` |

宿主会在插件状态或访客权限变化时更新组件属性。`workspaces`、`tools` 和 `protocols` 是从可用入口 ID 到提供方 ID 的映射，`editableWorkspaces` 列出允许编辑的栏目。映射为空或缺失时不显示对应入口。跨栏目写入前要同时检查目标栏目是否可用、是否允许编辑，主机仍会独立检查每次请求。

### 一个插件同时提供本地工具和共享栏目

按用户要做的事逐个选择入口。以 [Mock 数据与接口](../plugins/mock-data/plugin.json) 为例，用户在自己电脑上生成一批测试数据，用本地工具就够了。需要让同事访问同一套模拟接口时，用主机上的共享栏目。两者可以随同一个插件安装。

下面只摘录 `plugin.json` 中与入口和分类有关的字段，完整配置见上面的链接。

~~~json
{
  "kind": "tool",
  "capability": "tool-worker-v1",
  "apiVersion": 3,
  "tools": ["mock-data"],
  "contributes": { "workspaces": ["mock"] },
  "desktop": [
    { "group": "tools", "id": "mock-data", "section": "data", "name": "批量 Mock 数据" },
    { "group": "workspaces", "id": "mock", "section": "api-data", "name": "接口模拟服务" }
  ],
  "primaryEntry": "tools/mock-data",
  "category": "task.create",
  "entryOverrides": { "workspaces/mock": { "category": "task.verify" } }
}
~~~

- **注册入口**时，用顶层 `tools` 声明本地工具，用 `contributes.workspaces` 声明工作区。构建器会合并两组入口。每个 `desktop` 项的 `group` 和 `id` 必须与声明对应。
- **安排位置**时，用 `section` 选择组内位置。这里的 `data` 对应本地工具里的「结构化数据」，`api-data` 对应共享栏目里的「接口与数据」。
- **填写目录分类**时，用 `primaryEntry` 指定主入口。插件归入「创作与生成」，`entryOverrides` 将模拟服务单独归入「测试与验证」。修改分类不会移动界面入口或授予访问权限。

本地工具在 [tool.ts](../plugins/mock-data/tool.ts) 注册处理器。共享栏目还需要在 `components` 登记[界面组件](../plugins/mock-data/src/MockService.tsx)，声明 `service` 和 `permissions`，实现[后台服务](../plugins/mock-data/service/index.mjs)，并在[操作表](../plugins/mock-data/service/actions.json)中为允许访客调用的操作声明 `portal` 和所需权限。主机安装并启用插件后，给访客开放栏目即可查看列表，保存还需 `edit` 权限。同包的本地工具不会随之开放。普通授权访问无需开启示例中用于匿名调用的 `publicRoute`。

在主程序仓库运行 `npm run dev:plugins -- --smoke mock-data`，可同时验证本地工具示例和共享栏目界面。

## 工作区、资料和驱动

接口 4 工作区插件在 `components` 中登记 React 入口，源码放在插件的 src 目录。构建器打包本地模块和第三方依赖、收集许可证，并生成显式声明所需接口的工厂函数。宿主提供 React、界面组件和已授权的数据服务，新增接口需同步适配两个仓库。运行 `node --test tests/workspace.test.mjs` 可在插件仓库单独检查所有工厂函数。

`npm test` 对每个插件 `src` 目录下的 TypeScript 源码做类型检查，并在模拟浏览器里挂载清单声明的各个工作区组件。新增 `workspace-ui-v1` 插件时，将插件目录加入 `tsconfig.json` 的 `rootDirs`。测试会核对该列表、清单和 TypeScript 实际读取的文件。工具的 `contributes.tools` 不允许重复，顺序必须与 `tools` 完全一致。

工作区只导入[公开契约](../sdk/host/workspace-v1.d.ts)列出的 `devkit:v1/*` 模块。[导出清单](../scripts/workspace-exports.json)也限制 `createWorkspace` 运行时可读取的值。业务参数和内部类型由插件自己维护。主机选择器可使用 `connectionSummaries()`，桌面查看本栏目访客权限使用 `visitorGrants(section)`，读取接口定义使用 `readEndpoints()`，生成下载链接使用 `workspaceUrl(section, action)`。主程序按当前提供方和有效授权解析局部入口。桌面服务调用 `dialog.showOpenDialog(options)` 或 `dialog.showSaveDialog(options)` 选择文件，父窗口由主程序确定。

插件仓库固定离线 SDK。平台接口发生变化时，指定可信任的 `../DevKit` 或 `DEVKIT_HOST_REPO`，运行 `npm run sdk:update`，复核公共契约和快照变更，再完整构建并运行 `npm run test:host`。同步命令只读取宿主公开的版本化文件。日常开发插件可以独立完成。`node --test tests/sdk-examples.test.mjs` 在隔离目录构建[工具](../examples/demo-upper)、[工作区](../examples/demo-panel)、[内存回显终端](../examples/demo-wire)和第二个同名工具，同时验证私有类型或未列出的导入会被拒绝。跨仓测试使用临时密钥签名，实际加载两套同名工具、另一套搜索服务和 Node 运行时，正式密钥、发布锁及正式包保持不变。

已签名的服务在 `open` 接收局部 `section`、完整 `entryKey`、存储目录、包读取接口和受限的服务接口。跨栏目调用时，在 `dependencies` 中按目标栏目列出允许的操作，调用前和写入前复核当前访客权限。包读取接口可读取本包签名文件和纯资料包，不能管理安装状态或读取其他服务的私有模块。协议驱动接收所选端点字段和自身会话选项。禁止记录会话凭据。签名 Node 服务仍属可信代码，可直接使用操作系统提供的能力。

### 声明后台操作

把操作表放在 `plugins/<id>/service/actions.json`。假设工作区 `notes` 已声明 `review` 权限，下例开放列表、查看和保存三项操作。

~~~json
{
  "workspaces/notes": {
    "list read": { "surfaces": ["desktop", "portal"], "permission": "enabled", "write": false, "scope": "shared", "maxBytes": 8192 },
    "save": { "surfaces": ["desktop", "portal"], "permission": "review", "write": true, "scope": "own", "maxBytes": 65536 }
  }
}
~~~

构建器把私有文件 `server/actions.json` 列入签名包清单，并写入 `service.actionsDigest`。操作表压缩为紧凑 JSON 后最多 128 KiB，目录上限仍为 256 KiB。主程序在启用前校验摘要、入口及全部规则。签名清单还可通过 `actions` 增加其他操作，沿用每次输入 1 MiB 上限。重复操作或未声明的权限会阻止构建或安装。

只有规则完全一致的操作才能用空格合并。`permission` 可以填写单个权限、必须全部具备的权限数组，或表示栏目基础访问权的 `enabled`。`anyPermission` 额外要求至少具备所列权限之一。网页和跨插件的写入操作必须指定具体权限。`scope` 的 `own` 表示个人数据，`shared` 表示共享数据。业务插件根据经过验证的身份核对对象归属。`maxBytes` 约束单次输入，范围是 1 至 16,100,000 字节。文件上传另受主程序传输接口限制。

在 `surfaces` 中按需选择 `desktop`、`portal`、`service`、`plugin` 和 `cli`。命令行入口 `command` 和它转调的每个操作都需要声明。HTTP 默认使用 POST，只读下载可以在 `methods` 同时声明 POST 和 GET。匿名服务必须开启 `service.publicRoute` 并单独声明 `public` 操作，只允许 `anonymous` 端，列出 HTTP 方法并使用共享范围。显示协议还要在 `sessionProfiles` 列出本机动作，在 `portalAccess` 列出网页动作，保持权限和输入上限一致。

跨插件调用在 `dependencies` 使用完整入口键，目标操作须开放 `plugin` 端。共享服务跨包写入前调用 `requireTargetPermission(key, permission, label)`，替换文件或提交异步操作前再次调用 `access.authorize()`。界面通过 `workspaceGranted(key, permission)` 查询能否展示操作，服务端每次请求仍会校验。日志中禁止记录输入正文、URL 密钥和会话令牌。修改操作后执行 `node --test tests/service-actions.test.mjs` 及跨仓联调。

共享访客登录后只能读取获授权栏目的界面资源。数据、凭据和调度状态留在主机，服务模块与原生文件不开放给浏览器。运行中的操作需占用插件，完成、失败、取消或断开后释放。两个文档栏目共用编辑器，分别授权。Linux 手册按需只读挂载。Mock 工具和接口共用一个生成器。

专用适配器通过 build.mjs 导出的 `buildPlugin(target)` 返回包内路径与文件内容。串口驱动按运行主机选择，含 Apple Silicon，在独立进程验证原生模块。SSH 运行时按远程机器选择。检查未安装、停用和不兼容时仍能用基础 SSH 和 SFTP。

[双端与真实服务回归](../.github/workflows/shared-services.yml)使用手动触发。将主程序的 40 位提交 SHA 填入 `host_ref`。工作流在独立 Linux 运行器启用 Redis、MySQL、PostgreSQL 及 Nginx 容器测试，并在四个平台运行 Electron 与共享网页联调。只在这种隔离环境中设置 `DEVKIT_LIVE_SERVICES=1`。

### 在插件变更时保留草稿

工作区编辑器可以接收可选的 `draftSession` 属性。宿主按会话、插件和栏目分别保留内存中的编辑状态。编辑器仍需校验权限、资源 ID 和已保存版本。同一访客以相同权限重新登录可以继续编辑。退出登录、切换访客、权限变化或关闭页面都会结束这次保留。请勿将草稿写入本地存储、日志或插件包。

- 使用 [工作区草稿接口](../sdk/workspace-draft.ts) 的 `useDraftEditor` 管理关闭时值为 `null` 的表单。取消或保存成功后将值设为 `null`。可参考[定时任务](../plugins/cron-jobs/src/CronJobsWorkspace.tsx)。
- 复杂编辑器在初始化时用 `draftSession?.read<Draft>('review-v1')` 读取兼容的草稿，在每次渲染时调用 `useWorkspaceDraft`。传入同一个格式标识以及包含 `resource` 和 `data` 的对象。保留资源标识和原始版本，遇到冲突时请用户重新核对。多条并行草稿需在 `data` 内按资源区分。没有改动时传入 `null`。格式不再兼容时更新标识。
- 如果可以直接保存，提供异步 `save` 回调，仅在写入成功后返回 `true`。用户选择保存后再变更插件时，保存失败会阻止操作。涉及执行任务、发送数据等操作时省略回调，允许在本次会话保留输入。旧插件只调用 `useBeforeUnload` 时，宿主可以在管理页变更前提示用户取消并返回编辑，无法在外部替换后还原插件未提供的内容。
- 使用 `useInputSeed` 接收总览带入的文本。自行接收输入的组件应在处理后调用 `seed.consume?.()`，避免取消后重新挂载时再次弹出相同输入。

用 `node --test tests/workspace-draft.test.mjs tests/env-vault.test.mjs` 检查组件替换、权限收回、保存和重试。另在宿主运行 `node scripts/smoke-portal.mjs --plugins-only` 验证共享页在慢网、断连、重登和停用后的状态。

### 共享与宿主边界

共享栏目以签名包的权限和入口授权为准。独立服务将栏目名和权限名转换成大写并将连字符改成下划线，按 `DEVKIT_SHARE_<栏目>` 和 `DEVKIT_<栏目>_<权限>` 读取布尔值。项目打包使用 `DEVKIT_PROJECT_ARCHIVE_CREATE` 与 `DEVKIT_PROJECT_ARCHIVE_DOWNLOAD`。配置变量重名时拒绝启动，无法映射的旧权限保持关闭。

执行 `npm run build` 后设置 `DEVKIT_HOST_REPO` 并执行 `npm run test:host`。它会从候选声明扫描宿主新增的业务分派、资源选择器、权限和反向导入。`npm run audit:host` 会对所有存量命中返回非零状态。迁移基线保存在 tests/host-migration-debt.json，含代码指纹和次数。清除相应代码后缩减指纹，不能通过添加指纹放行新增业务。

### 资源和能力依赖

非外观包的构建器把实际文件列表写入签名字段 `assets.files`，插件在 `webAssets` 显式列出浏览器要加载的额外文件。不能公开服务端代码、原生模块、包元数据或包外路径。声明文件和解包结果不一致时拒绝安装。

提供方可声明 `"provides":[{"id":"palette","version":3}]`。消费方通过 `"requires":[{"id":"palette","min":2,"max":3,"optional":false}]` 声明支持的整数接口版本闭区间。必需依赖缺失、冲突、版本不符或循环时不能激活。停用提供方前先停用必需的消费方。可选依赖使用 `"optional":true,"entries":["tools/preview"]`，仅引用本包次级工具或栏目。提供方暂不可用时，宿主隐藏这些入口并保留其标识，主功能照常工作。可用后自动恢复。

### 工具编辑器和报告

在 desktop 工具入口声明 analysis.ext、second 和 sampleTarget，提供导出后缀、第二个编辑区标题及其示例。analysis.largeFile 允许大文件模式。analysis.table 的 label、columns、details 分别设置表格名称、可见列数和明细列数。字段 area 选择 input、output 或 toolbar，hideWhen 根据同一入口的选项控制可见性。

在 client/index.ts 的 tools 中按入口导出 Report 组件和 reportOptions(options)。组件收到 text、source、options。changeOption(previous,key,value,result) 返回含新模式草稿的选项。跨工具传递用 destinations 声明目标，由接收方 receive 选择参数。开发联调还应验证目标停用、模式往返、窄屏和示例导出。

### 文件、绘图和共享栏目

文件工具通过 tools 下的 file 声明 accept、table、image、second、Fields、ResultFields、Preview、Header、onPick 和 exportSuffix。文件本身保留在临时会话，工作区导出不包含原始文件。文本文件的 fileOptions(fileName) 可在没有智能搜索时返回初始参数。渲染器的 runClient 接收 input、options、assetUrl 与 signal，资源需列入 webAssets。停用时通过 dispose 释放缓存。配套样式放在 client/ui.css 并启用 styles。

共享栏目的 desktop 声明用 section、icon、hint、badge 和 relatedFrom 设置分组、图标、短提示、标记和相关帮助入口。aliases 仅用于匹配完整别名，commands 还可接收空格后的参数。不要把通用关键词当成参数命令。更新[总览内容匹配清单](overview-matching.md)和 tests 下的跨仓用例，构建后执行 npm run test:host。需要完整工具交互回归时在主程序运行 node scripts/dev-regression.mjs tool-plugins。

### 访客可见范围与关联操作

在 portalAccess 按本包已注册的 features 或 protocols 入口声明 group、slot、来源栏目 section、须同时具备的 grants 和占用的 routes。未授权的协议不会因为同包其他入口可见而获得权限。路由用于把异步请求绑定到当前版本，实际操作仍须校验用户、数据和权限。

工作区入口的 shortcuts 可声明 from、action、label。create 必须声明本入口已有的 permission，open 可使用固定 prefix。来源和目标同时开放时才显示。invitePaths 仅可声明固定的路径前缀和 uuid 或 ipv4 类型。用 npm run test:host 检查真实签名包及登录、停用、恢复和越权路径。

会话驱动导出 sessionKind（terminal、device 或 files）和 openSession(host, options)。设备驱动提供 listDevices，仅限本机。文件驱动提供 transferFile。宿主在连接关闭且传输结束后释放插件。桌面联调在主程序运行 node scripts/dev-regression.mjs sessions。

签名清单的 sessionProfiles 数组把连接表单绑定到插件提供的协议入口。声明类型、名称、端口、字段标签和取值范围。CSV 使用字段键作表头，驱动通过 options 获取校验后的参数。标为 identity 的字段变化会清空原凭据。device 仅在本机使用。显示协议自行声明桌面操作、标签与弹窗组件。签名驱动、导入与撤权的联调见 tests/protocols.host.mjs。

## 主题配色与商店预览

主题包使用 `kind: theme`、`capability: theme-v1` 和 `apiVersion: 1`。在 `contributes.themes` 中声明本地入口 ID、名称、`tokensVersion: 1`、`light` 与 `dark` 两份包内 JSON 路径，以及支持的 `surfaces`。桌面、共享网页和独立快传页分别对应 `desktop`、`portal` 和 `transfer`。沿用原主题 ID 可让旧偏好在安装后自动解析。保持发布者、逻辑 ID 和主题入口 ID 稳定，避免升级后失去用户的明暗选择。

运行 `npm run build` 时，构建器校验语义颜色、对比度和受限材质，再从两份配色提取 `themePreviews`。每条记录包含入口 ID 及明暗两组预览色。商店用这些颜色渲染内置样例。不要添加脚本、任意 CSS 或远程资源。修改颜色后重新构建并运行 `npm run verify -- --development`，确认签名候选清单、预览与包内资源一致。开发验证使用隔离测试材料。

在独立桌面联调中检查试用、取消、应用和恢复。分别为「仅浅色」和「仅深色」指定不同主题，再测试跟随系统。共享网页与独立快传页只接受主机按入口、端和安装版本开放的主题。升级后重新授权，撤权时检查另一种模式的配色仍然有效。

## 会话权限和说明

在 sessionProfiles 中声明 tips。显示协议可用 secondary.platform 声明附加会话的默认目标平台，端口取自 port。用户自定义端口保存在 displayPort。通过 displayTarget(id, slot) 读取已登记的目标。连接凭据只能由原提供方使用。

在 portalAccess 中将协议入口绑定到 lan-hosts。除宿主提供的通用能力外，grants 及 operations 中的授权键需要在本包 permissions 声明名称、说明和风险。不同发布者或逻辑插件不能复用同一扩展授权。详见[连接与远程桌面](connections.zh-CN.md)。

将 DEVKIT_HOST_REPO 指向已安装依赖的 DevKit 检出目录后，运行 `npm run test:services` 做服务回归。也可用 `npm run test:git` 或 `npm run test:archive` 单测对应功能。真实数据库、容器与高权限网络测试在一次性 CI 环境执行。

[插件操作指南](guides/README.zh-CN.md)涵盖安装后使用入口、配置、权限和业务示例。

只有声明了 `presets` 的签名写权限才参与编辑与协作预设。仅参加编辑时填 `["edit"]`，同时参加两种预设时填 `["edit","collab"]`，对应栏目还须声明 `collaborationPreset`。省略该字段时这两种预设都不会授予该权限。权限名不参与判断。
