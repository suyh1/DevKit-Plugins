# DevKit 插件开发手册

[English](development.md) · [仓库首页](../README.zh-CN.md) · [插件功能目录](plugins.zh-CN.md) · [用户操作指南](guides/README.zh-CN.md)

这份手册面向在 **DevKit-Plugins** 中新增、维护和交付插件的开发者。第一次开发，先[运行两个示例](#第一次运行)，再把其中一个改成自己的插件。已有插件需要增加共享功能，直接看[双入口实例](#一个插件同时提供本地工具和共享栏目)。

| 需要解决的问题 | 规范和示例 |
| --- | --- |
| 插件属于哪个大类、小类，入口放在哪个分组 | [分类与导航](developer/classification.zh-CN.md) |
| 该用什么接口，能调用哪些服务，如何声明权限 | [统一接口参考](developer/interfaces.zh-CN.md) |
| 怎样处理文件、搜索、草稿、会话和复杂交互 | [实现示例与常见问题](developer/recipes.zh-CN.md) |
| 怎样测试、联调、签名、升级和恢复 | [验收与交付](developer/delivery.zh-CN.md) |

## 开发流程

| 阶段 | 开发者要完成的工作 | 完成标志 |
| --- | --- | --- |
| 设计 | 写出用户的输入、预期结果、使用位置和谁可以访问 | 每个入口都有真实示例和权限边界 |
| 声明 | 选择分类、接口和稳定 ID，编写 `plugin.json` | 主入口和每个次入口都能解析 |
| 实现 | 编写工具、组件、服务或外观资源，维护帮助和匹配规则 | 业务代码及依赖都在插件仓库内 |
| 验证 | 运行独立测试、开发构建和对应的宿主联调 | 能复现成功、拒绝、取消和恢复路径 |
| 交付 | 核对变更范围，准备独立版本和锁，验证签名目录与下载包 | 新装、升级和失败恢复均有可核查的结果 |

日常开发只改本仓库。插件定义自己的参数、界面、业务规则、授权声明、文档和回归用例。主程序负责加载、校验、调度和执行授权。跨仓只使用公开接口和隔离联调。遇到缺失的能力，记录所需输入、输出和失败场景，单独提出通用接口需求。不要从主程序私有目录导入代码或按插件 ID 在主程序加分支。

## 第一次运行

### 准备环境

使用 Node.js 24 和 npm。独立开发只需插件仓库。完整构建还需 `tar`，Linux 和 macOS 另需 `unzip`。首次在插件仓库安装锁定依赖，运行仓库自带的隔离示例测试。这一步不向 `plugins/` 添加文件。

~~~sh
npm ci --ignore-scripts
node --test tests/dev-output.test.mjs tests/sdk-examples.test.mjs
~~~

要查看桌面结果，在相邻的 [DevKit](https://github.com/suyh1/DevKit) 仓库也运行 `npm ci --ignore-scripts`，首次使用 Electron 再运行 `npm rebuild electron`。如果两个目录不相邻，在插件端把 `DEVKIT_HOST_REPO` 指向主程序绝对路径，在主程序端把 `DEVKIT_PLUGINS_REPO` 指向插件仓库绝对路径。只运行可信源码，构建脚本和 Node 服务具有当前用户权限。

### 创建和运行第一个插件

在**独立开发副本**的插件仓库根目录执行以下命令，将[大写工具](../examples/demo-upper)和[问候面板](../examples/demo-panel)复制到 `plugins/`。目标已存在时命令会停止。只做练习时不要把示例目录提交或混入发布构建。

~~~sh
node -e "const fs=require('node:fs'); for (const id of ['demo-upper','demo-panel']) { const dest='plugins/'+id; if(fs.existsSync(dest))throw Error(dest+' already exists'); fs.cpSync('examples/'+id,dest,{recursive:true,force:false,errorOnExist:true}) }"
~~~

使用仓库外全新或空的绝对目录构建。以下两条命令按操作系统任选一条。重复运行时更换输出目录。

~~~powershell
npm run build:dev -- "$env:TEMP\devkit-review-01" demo-upper demo-panel
~~~

~~~sh
npm run build:dev -- /tmp/devkit-review-01 demo-upper demo-panel
~~~

应得到 `demo-upper-1.0.0.devkit-plugin`、`demo-panel-1.0.0.devkit-plugin` 和未签名的 `dev-plugins.json`。这一步不改正式发布锁。切到**主程序仓库**执行下列命令。联调会从插件源码重新构建、临时签名、安装，结束后清理本次配置。

~~~sh
npm run dev:plugins -- demo-upper --run demo-upper hello
npm run dev:plugins -- --smoke demo-upper demo-panel
~~~

第一条命令应显示 `demo-upper → HELLO`。第二条应运行工具并打开显示 `Hello, DevKit!` 的面板，在 390 和 1360 像素宽度下检查界面。无显示器的 Linux 在第二条命令前加 `xvfb-run -a`。想手动操作时把 `--smoke` 换成 `--desktop`。

### 读懂示例

[工具清单](../examples/demo-upper/plugin.json)用 `tools` 登记入口，用 `desktop[].fields` 声明重复次数。以下是完整的 [tool.ts](../examples/demo-upper/tool.ts)。即使界面已限制范围，执行函数仍要检查输入。

~~~ts
import { register } from '../../sdk/tool';

register(['demo-upper'], ({ input, options }) => {
  const count = Number(options?.count ?? 1);
  if (!Number.isInteger(count) || count < 1 || count > 5) throw Error('重复次数须为 1 至 5');
  return input.toUpperCase().repeat(count);
});
~~~

试着把次数改成 2，输入 `hello` 应得到 `HELLOHELLO`。直接向处理器传入 0、6 或非整数应返回错误。新增行为时将这些用例写进测试。

[工作区清单](../examples/demo-panel/plugin.json)在 `components` 声明 `DemoPanel`。对应的 [src/DemoPanel.tsx](../examples/demo-panel/src/DemoPanel.tsx) 只引用 SDK 允许的模块。这个面板没有后台服务和访客授权。

~~~tsx
import { localFileTimestamp } from 'devkit:v1/timestamp';

export default function DemoPanel({ active }: { active: boolean }) {
  return active ? <section title={localFileTimestamp()}>Hello, DevKit!</section> : null;
}
~~~

### 换成自己的插件

1. 选择最接近的模板。文本处理从 [demo-upper](../examples/demo-upper) 开始，交互面板从 [demo-panel](../examples/demo-panel) 开始，会话协议参考 [demo-wire](../examples/demo-wire)。主题和布局分别参考 [theme-nord](../plugins/theme-nord) 与[界面扩展列表](plugins.zh-CN.md#category-experience.layout)。
2. 为新插件建立 `plugins/<id>/`。统一修改目录名、`id`、`logicalId`、入口声明、执行器或组件、`primaryEntry` 和示例。可以保留有意义的不同局部名。用选定的目录名替换联调命令中的插件参数，`--run` 后填写实际工具入口 ID。
3. 有 `components` 的正式插件需把 `plugins/<id>` 按排序加入 [tsconfig.json](../tsconfig.json) 的 `rootDirs`，保留 `sdk/host` 在首位。组件名与 `src/<名称>.tsx` 文件名大小写一致。为新组件补挂载、交互和权限变化用例。
4. 按下文填写分类和双语帮助，编写实现及测试。新插件可在尚未登记发布锁时使用 `build:dev`。已有插件在开发期间保留已发布版本和锁，直到准备正式发布。

### 从最小示例到可提交的插件

上面的两个示例用于验证装载与调用。完整测试还会检查入口帮助、类型和交互。练习结束后回到正常开发副本，只带入自己的插件。目录按所需功能组织，基础文本工具只需要清单和处理器就可以试运行。

~~~text
plugins/<id>/
├── plugin.json
├── tool.ts
├── tool.test.ts
├── client/index.ts
├── src/<Component>.tsx
├── service/index.mjs
├── service/actions.json
└── build.mjs
~~~

| 何时需要 | 提交前应补齐的内容 |
| --- | --- |
| 所有插件 | `plugin.json` 中的双语说明、分类、稳定入口和必需的实现文件。默认构建器可用时无需编写 `build.mjs` |
| 每个工具入口 | 在对应的 `desktop` 项填写 `name`、`description`、`action` 和字符串 `sample`。把可独立测试的业务逻辑放入函数，在 [tool.test.ts](../plugins/mock-data/tool.test.ts) 一类的用例里核对输出和参数边界。只在需要自定义客户端时添加 `client/index.ts` |
| 每个工作区入口 | 在 `desktop[].guide` 写与入口一致的 `id`，提供摘要、适用场景、前提、步骤、操作示例、权限、存储位置、提示、相关入口和关键词。参照[定时任务清单](../plugins/cron-jobs/plugin.json)和[帮助检查](../tests/workspace-guides.test.mjs) |
| 面板或服务 | 组件要通过[严格类型检查](../tests/workspace-types.test.mjs)。参考[挂载测试](../tests/workspace-render.test.mjs)检查激活、停用与重新加载。有服务时，为 `service/index.mjs` 同步编写授权策略和[操作测试](../tests/service-actions.test.mjs) |

当前帮助检查要求去掉两端空白后的 `tagline` 和 `storage` 各至少 6 个字符，`summary` 至少 21 个字符。`scenarios` 和 `keywords` 各至少 2 项，`steps` 至少 3 项，`prerequisites`、`playbooks`、`permissions`、`tips` 各至少 1 项。`related` 可以是空数组，不引用自身。`guide.permissions` 为用户解释权限，实际授权仍由权限声明、服务策略和主机控制。

## 分类和入口设计

先问用户完成操作后得到什么，再看处理的对象。`category` 选择一个启用中的小类 ID，大类由其父级确定。`domains` 表示处理对象。类别、领域、导航、技术类型和访问权限各有用途。

| 大类 | 收录范围 | 当前小类 |
| --- | --- | --- |
| 用户任务 `task` | 用户直接完成一项任务 | 查找与查阅、创作与生成、转换与加工、计算与诊断、测试与验证、连接与传输、组织与协作、执行与自动化、保护与恢复 |
| 界面与体验 `experience` | 改变视觉、布局或操作体验 | 外观主题、界面与布局、交互与辅助 |
| 基础支持 `support` | 提供运行条件、能力或资料 | 运行时与驱动、能力提供方、资源与内容包 |

发布页按插件的主分类展示，当前没有包的分类可以不显示。完整 ID、选择边界、领域与标签、可用 `section` 见[分类与导航](developer/classification.zh-CN.md)。请勿把界面上显示的中文名称直接填入 ID 字段。

| 设计问题 | 配置位置 | 示例 |
| --- | --- | --- |
| 用户要得到什么 | `category`、`outcome` | `task.create`，生成测试数据 |
| 用什么实现 | `kind`、`capability`、`apiVersion` | `tool`、`tool-worker-v1`、`3` |
| 包有哪些入口 | `tools`、`contributes` | `tools/mock-data`、`workspaces/mock` |
| 入口在界面哪里 | `desktop[].group`、`id`、`section` | `tools` 下的 `data` 分组 |
| 允许谁做什么 | 服务操作表、权限声明和主机实际授权 | 已开放的访客可查看，保存另需 `edit` |

### 一个插件同时提供本地工具和共享栏目

以 [Mock 数据与接口](../plugins/mock-data/plugin.json) 为例。个人在电脑上生成数据，用本地工具。同事需要访问同一套模拟接口，用主机提供的共享栏目。两种功能可以随同一个插件安装。以下只摘录清单中的入口与分类字段，不能单独构建。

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

| 入口 | 用户打开的位置 | 分类和访问 |
| --- | --- | --- |
| `tools/mock-data` | 本地工具 → 结构化数据 → 批量 Mock 数据 | 主入口，创作与生成。在本机执行 |
| `workspaces/mock` | 共享栏目 → 接口与数据 → 接口模拟服务 | 次入口，测试与验证。访客按主机授权访问 |

构建器合并顶层 `tools` 和 `contributes.workspaces`。每个 `desktop` 行的分组和 ID 要与声明对应。`section` 决定组内位置，`entryOverrides` 只调整次入口的分类、领域或结果描述。更改分类不会移动入口或授予权限。

本地处理器见 [tool.ts](../plugins/mock-data/tool.ts)。共享栏目还要在 `components` 登记[面板](../plugins/mock-data/src/MockService.tsx)，声明 `service`、`permissions`，实现[后台服务](../plugins/mock-data/service/index.mjs)，并在[操作表](../plugins/mock-data/service/actions.json)中指定允许的端和权限。主机安装启用并向访客开放该栏目后，`list` 需要栏目基础访问权，`save` 还需 `edit`。同包的本地工具不会随之开放。仅向已授权访客开放时，无需开启本例用于匿名调用的 `publicRoute`。

在主程序仓库执行 `npm run dev:plugins -- --smoke mock-data` 检查两个桌面入口。再分别用未授权、只读、可编辑和已撤权的访客验证服务请求。桌面检查不能替代这几种权限测试。

## 清单与统一接口

### 清单填写规范

以 [demo-upper/plugin.json](../examples/demo-upper/plugin.json) 为完整样例。构建器读取 `plugins/<id>/plugin.json`，补齐发布者、格式、翻译和目标平台等信息。源码清单、包内清单和可下载安装的签名目录处于不同阶段，不要手填生成的摘要或签名。

| 字段 | 约定 |
| --- | --- |
| `id`、`logicalId` | `id` 与源码目录同名。使用小写字母开头，后接小写字母或数字，用单个连字符分段，最多 64 个字符。避开保留字和系统设备名。多平台包共享稳定的 `logicalId` |
| `version` | 插件独立版本，如 `1.0.0`。首段为正整数，三段均不补前导零 |
| `kind`、`capability`、`apiVersion` | 按[接口对照表](developer/interfaces.zh-CN.md)成组选择。工作区接口 4、工具接口 3 和签名目录格式 3 是不同概念 |
| `taxonomyVersion`、`category`、`domains`、`tags` | 当前词表版本 `"1.0"`。选 1 个小类、1 至 3 个领域，可选最多 5 个标签，各列表内不重复 |
| `primaryEntry`、`outcome`、`entryOverrides` | 主入口填写已声明的 `组/局部名`，结果写清用户能得到什么。次入口可单独覆盖 `category`、`domains` 和 `outcome` |
| `name`、`description`、`entry`、`input`、`output` | 五项都要提供同名加 `En` 的英文版本，均为非空单行文本。`entry` 写给用户阅读的打开路径 |
| `icon`、`desktop` | 选用支持的图标。按入口配置展示、输入、命令与样例。工作区按需指定 `component` |
| `components`、`client`、`service`、`permissions` | 按接口和需要声明。外观包使用受限的配色或布局资源，不加载业务脚本 |

**入口身份需要稳定。** 清单内部写 `tools/mock-data`，跨插件引用、持久化链接和权限绑定使用完整入口键 `suyh1/mock-data/tools/mock-data`，四段依次为发布者、逻辑插件、入口组、局部名。不同插件可复用非独占局部名。出现歧义时使用完整键。改展示名称无需改 ID。升级前检查旧链接、草稿、用户数据和授权仍归原提供方。

### 接口与文件位置

| 要实现的功能 | 起点 | 关键约束 |
| --- | --- | --- |
| 文本、文件计算 | [sdk/tool.ts](../sdk/tool.ts) 和 `tool.ts` | 注册的工具 ID 与清单一致，校验选项和结果大小 |
| 工作区与交互 | [公开类型](../sdk/host/workspace-v1.d.ts)、[导出清单](../scripts/workspace-exports.json) 和 `src/` | 使用公开的 `devkit:v1/*` 模块。业务类型在插件内维护 |
| 服务与共享 | [集合工具](../sdk/collection.mjs)、`service/index.mjs` 和 `service/actions.json` | 明确每个操作的端、权限、读写、范围与最大输入。异步写入前复核当前授权 |
| 协议、驱动、资源、渲染及能力提供 | [统一接口参考](developer/interfaces.zh-CN.md) 和对应的 `build.mjs` | 核对支持的平台与接口组合。可选依赖不可用时保留独立功能 |
| 主题和 UI 扩展 | [外观契约](../sdk/plugin-contract-v2.mjs) 与 `contributes.themes` 或 `contributes.ui` | 验证明暗模式、作用端、覆盖区域、撤销和单项故障恢复 |

以仓库内的 [SDK 快照](../sdk) 为准。只有经授权调整平台契约时，才从可信主程序运行同步流程。普通插件开发无需运行 `sdk:update`。当前构建和安装支持的组合见[接口参考](developer/interfaces.zh-CN.md)，词表中预留的分组未必已有可用的加载接口。

## 测试与文档

遵循[离线与局域网设计原则](../AGENTS.md#离线与局域网设计原则)。共享入口须在无公网依赖的普通局域网 HTTP 页面验收。用非回环 IP 确认 `window.isSecureContext === false`，再复核 HTTPS。按实际能力处理任务编号、文件校验和剪贴板。核对访客权限、取消、失败反馈与安全回退。目标认证不得自动降级。

开发过程中先运行相关用例。提交前在**插件仓库**执行完整检查，核对实际启用的插件。完整构建会更新生成文档，`npm run docs:update` 可在只改说明时单独执行。

~~~sh
npm test
npm run build
npm run verify -- --development
npm run test:docs
~~~

`posttest` 只自动发现 `plugins/` 下未提交的改动。输出为跳过、已提交改动或只改通用代码时，在主程序仓库显式指定实际插件目录。涉及界面和交互时加 `--smoke`。具备可信主程序环境时，完整构建后在插件仓库运行 `npm run test:host`。详细命令、外部依赖和四平台测试见[验收与交付](developer/delivery.zh-CN.md)。

提交前检查以下内容。

- [ ] 正常输入、空值、边界、错误、取消、重试都有明确结果。保存和导出后能找到真实产物。
- [ ] 验证首次安装、停用、重新启用、升级失败、恢复和卸载。检查草稿、旧数据和可选依赖。
- [ ] 涉及共享时，验证未授权、只读、写入、请求中途撤权和重新授权。访客不能通过直接调用绕过限制。
- [ ] 界面检查窄屏、桌面、长路径、大量数据、键盘操作和不同主题。必要时覆盖共享网页与独立快传页。
- [ ] 新入口能通过预期输入找到并带入正确模式。同步[总览内容匹配清单](overview-matching.md)、测试和相应的[用户指南](guides/README.zh-CN.md)。检查生成的双语 README 和插件功能目录。
- [ ] 记录实际平台、命令、用例和结果。缺少环境时记录未验证项。Windows x64、Linux amd64、Linux ARM64、macOS Apple Silicon 的运行证据分别留存。

## 修改和发布

普通源码提交保留正式版本和 [registry/versions.json](../registry/versions.json)。只改本手册不会生成插件新版本。修改已打包的帮助、分类或权限也可能改变包摘要，需要纳入下一次发布范围。

**仅在明确准备正式发布时**，为受影响插件升版，先运行 `npm run release:prepare`，再运行 `node scripts/catalog-release.mjs --prepare`。审阅两份锁和生成的指南，完成[发布验收](developer/delivery.zh-CN.md)后再推送。普通手动运行只检查。已失败的官方发布使用[同序号恢复流程](developer/delivery.zh-CN.md)。

发布后核对[分类下载目录](https://github.com/suyh1/DevKit-Plugins/releases/tag/plugin-catalog-v3)与实际安装版本。保留仍被引用的历史批次和可回退的数据副本。排查时区分开发包、已通过正式校验的产物、线上已签名且可下载的包。

---

[分类与导航](developer/classification.zh-CN.md) · [统一接口](developer/interfaces.zh-CN.md) · [实现示例](developer/recipes.zh-CN.md) · [验收与交付](developer/delivery.zh-CN.md) · [跨仓联调](https://github.com/suyh1/DevKit/blob/main/docs/plugin-development.md)
