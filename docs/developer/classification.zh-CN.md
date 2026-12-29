# 插件分类与导航位置

[返回开发者手册](../development.zh-CN.md) · [English](classification.md)

先写一句用户完成操作后能验收的结果，再选分类。以“将一张照片压缩为更小的文件”为例，结果决定 `category` 为 `task.transform`，处理对象决定 `domains` 为 `["design", "files"]`。要在本机工具的「颜色与设计」里找到它，还需声明工具入口并指定 `section: "color"`。

## 1. 根据结果选一个小类

按以下顺序判断大类。用户直接取得业务成果或操作结果，选 `task`。改变 DevKit 自身的使用体验，选 `experience`。只给其他功能提供运行条件、能力或材料，选 `support`。把完整的小类 ID 填入 `category`，大类只用于分组。

下表对应[分类词表](../../registry/categories.json) 1.0 的 3 个大类和 15 个小类。链接指向各插件的源码清单。

### 用户任务 · `task`

| 小类 ID | 名称 | 用户拿到的结果 | 示例 |
| --- | --- | --- | --- |
| `task.lookup` | 查找与查阅 | 定位或查看已有内容和结构 | [查看工作簿](../../plugins/excel/plugin.json) |
| `task.create` | 创作与生成 | 从描述、规则或样本生成新作品或数据 | [生成测试数据](../../plugins/mock-data/plugin.json) |
| `task.transform` | 转换与加工 | 格式化、压缩、打包或清洗后的已有材料 | [源码打包](../../plugins/project-archive/plugin.json) |
| `task.analyze` | 计算与诊断 | 数值、差异、趋势或成因 | [分析 SQL 执行计划](../../plugins/sql-analysis/plugin.json) |
| `task.verify` | 测试与验证 | 依据规则判断是否符合预期，或模拟行为进行测试 | [检查协议兼容性](../../plugins/protobuf/plugin.json) |
| `task.connect` | 连接与传输 | 可用会话、传输完成的文件或同步的数据 | [远程桌面](../../plugins/remote-desktop/plugin.json) |
| `task.manage` | 组织与协作 | 持续维护的对象、版本、进度或团队状态 | [协作维护文档](../../plugins/documents/plugin.json) |
| `task.run` | 执行与自动化 | 作业、设备或服务的运行状态与执行记录 | [调度作业](../../plugins/cron-jobs/plugin.json) |
| `task.protect` | 保护与恢复 | 已保护、备份或恢复的资产、凭据或数据 | [保护环境密钥](../../plugins/env-vault/plugin.json) |

### 界面与体验 · `experience`

| 小类 ID | 名称 | 对 DevKit 的改变 | 示例 |
| --- | --- | --- | --- |
| `experience.theme` | 外观主题 | 公共配色、字体、材质等视觉风格 | [北欧极光](../../plugins/theme-nord/plugin.json) |
| `experience.layout` | 界面与布局 | 重排或增补公共导航、面板、卡片和工作台区域 | [紧凑导航](../../plugins/ui-side-navigation/plugin.json) |
| `experience.interaction` | 交互与辅助 | 改变查找、输入、读屏或其他操作方式 | [智能搜索](../../plugins/task-search/plugin.json) |

### 基础支持 · `support`

| 小类 ID | 名称 | 提供给调用方的内容 | 示例 |
| --- | --- | --- | --- |
| `support.runtime` | 运行时与驱动 | 执行环境、硬件驱动或平台适配 | [串口驱动](../../plugins/serial-driver/plugin.json) |
| `support.provider` | 能力提供方 | 可调用的算法、模型、连接器或服务 | [测试用识别引擎](../../tests/taxonomy.test.mjs) |
| `support.resource` | 资源与内容包 | 只供读取的词库、模板、规则、预设或素材 | [测试用词典](../../tests/taxonomy.test.mjs) |

**易混情况**

- 同一份配置，查看原文归查阅，分析差异归诊断，按基线判定合规归验证，恢复备份归保护。把诊断结论导出为 PDF 仍归诊断。
- 建立连接即完成任务归连接。借助连接调度作业归执行。以协作维护计划为目的归组织。
- 一张显示业务指标的卡片按业务结果分类。调整所有卡片的排列归布局。[Linux 手册](../../plugins/linux-manual/plugin.json)的技术类型是 `resource`，用户直接查阅资料，故主类为 `task.lookup`。

## 2. 声明主入口和次入口

在 `plugins/<id>/plugin.json` 填写下列字段。技术类型 `kind`、`capability` 和 `apiVersion` 另按[接口说明](interfaces.zh-CN.md)选择。

| 字段 | 填写规则 |
| --- | --- |
| `logicalId` | 同一发布者下稳定的逻辑插件 ID。各平台包共用逻辑身份、主入口和分类。 |
| `taxonomyVersion` | 当前词表使用字符串 `"1.0"`，与插件版本、清单格式和接口版本分开维护。 |
| `primaryEntry` | 从实际注册的入口中选一个 `组/局部ID`。优先选主要成果对应的入口，成果同等重要时选默认启动入口或指定一个代表入口。 |
| `category`、`outcome` | 主入口的小类 ID 与一句非空结果描述，描述最长 512 个 UTF-16 代码单元。 |
| `domains` | 从[领域词表](../../registry/domains.json)选 1 至 3 个不同的 ID。第一项是主领域，其他项用于交叉查找。 |
| `tags` | 最多 5 个不同的已登记标签。当前[标签词表](../../registry/tags.json)为空，省略此字段或填 `[]`。命令、别名和搜索示例写在对应的 `desktop` 项。 |
| `entryOverrides` | 仅能以已注册的次入口路径为键，逐项覆盖 `category`、`domains` 或 `outcome`。省略的字段继承插件值，提供领域时整组替换。 |

**可选领域**

| ID | 领域 | ID | 领域 | ID | 领域 |
| --- | --- | --- | --- | --- | --- |
| `devkit` | DevKit | `code` | 代码 | `performance` | 性能 |
| `collaboration` | 协作 | `files` | 文件 | `data` | 数据 |
| `documents` | 文档 | `geography` | 地理 | `api` | 接口 |
| `database` | 数据库 | `design` | 设计 | `operations` | 运维 |
| `network` | 网络 | `devices` | 设备 | `security` | 安全 |

下面节选自[图片处理工具箱](../../plugins/image-tools/plugin.json)。三个入口共用同一个安装包，压缩是主功能，截图对比和图标生成分别有自己的分类。

~~~json
{
  "logicalId": "image-tools",
  "taxonomyVersion": "1.0",
  "tools": ["image-compress", "pixel-diff", "favicon-kit"],
  "primaryEntry": "tools/image-compress",
  "category": "task.transform",
  "domains": ["design", "files"],
  "outcome": "压缩图片",
  "entryOverrides": {
    "tools/pixel-diff": { "category": "task.analyze" },
    "tools/favicon-kit": { "category": "task.create" }
  }
}
~~~

该清单仅覆盖分类，两个次入口仍继承主入口的领域和结果句。编写新插件时，如果各入口交付不同结果，建议一并覆盖 `outcome`，便于用户按结果搜索。预览、保存、取消等内部操作无需单独分类。

## 3. 选择注册组和导航分区

[入口组词表](../../registry/entry-groups.json)和 [SDK](../../sdk/plugin-contract-v2.mjs)列出 8 个组。实际加载还需通过[主程序的插件校验](https://github.com/suyh1/DevKit/blob/main/server/plugin-catalog.mjs)。

| 注册组 | 如何使用 |
| --- | --- |
| `tools` | 本地工具。工具插件在顶层 `tools` 列出 ID，构建器会补入 `contributes.tools`。若两处都写，内容和顺序必须一致。 |
| `workspaces` | 工作区。工作区插件默认贡献与插件 ID 同名的入口。工具插件也可在 `contributes.workspaces` 增加工作区。开放给访客还需后台服务、权限、操作声明和主机授权。 |
| `protocols`、`features` | 分别用于连接协议和功能入口。当前资源插件通过 `features` 注册。 |
| `themes`、`ui` | 分别使用主题和公共界面扩展的对象数组，在「设置 → 外观」管理。 |
| `providers`、`resources` | 词表和 SDK 已定义，当前主程序不会加载使用这两个贡献组的包。能力依赖用 `provides` 和 `requires` 声明。 |

每组最多 128 个入口。局部 ID 用小写英文字母开头，可包含小写字母、数字和分隔用的单个连字符，最长 64 个字符。避开 `core`、对象原型属性和[宿主保留入口](https://github.com/suyh1/DevKit/blob/main/shared/workspace-plugins.mjs)。同一逻辑插件的同组 ID 必须唯一。跨插件引用或保存时使用完整入口键，例如 `suyh1/image-tools/tools/pixel-diff`。更改展示名称或分类时保留入口键。

可选的 `desktop` 数组最多 128 项。每项的 `group` 和 `id` 必须匹配已声明的工具或工作区，组合不可重复。`section` 在对应组内选择导航位置。

| `group` | `section` 及界面名称 | 新入口省略或填错时的回退 |
| --- | --- | --- |
| `tools` | `data` 结构化数据、`code` 代码与查询、`encode` 编码与解析、`text` 文本与匹配、`utility` 时间与数值、`security` 安全与标识、`color` 颜色与设计 | `text` |
| `workspaces` | `dev` 项目与研发、`api-data` 接口与数据、`ops` 运维与基础设施、`collab` 协作与文档 | `ops` |

例如图片处理工具箱的三个入口都位于 `tools` 的 `color` 分区。把 `task.analyze` 填到 `section` 会让新工具落到「文本与匹配」。请在界面确认位置，见[分区定义](https://github.com/suyh1/DevKit/blob/main/src/catalog.ts)和[注册逻辑](https://github.com/suyh1/DevKit/blob/main/src/desktop-entries.ts)。分区、分类和领域都不会授予访问权限。

## 4. 核对筛选、发布展示和词表变更

- **主程序插件目录**按发布者和逻辑插件 ID 去重。可按主入口或次入口找到插件。类别与领域须在同一个入口上命中。图片处理工具箱可在三个小类中分别被找到，合并结果只计一次。
- **GitHub 下载页**按包的 `category` 分组，导航按大类和小类各自的 `order` 排列。多平台包分别提供下载，次入口不会重复上架。[分类发布页](https://github.com/suyh1/DevKit-Plugins/releases/tag/plugin-catalog-v3)链接到 README 对应小类，批次页列出本批更新，较大批次提供完整目录链接。空组自动隐藏，当前没有以 `support.provider` 或 `support.resource` 为主类的正式插件。
- **词表维护**时先核对现有边界。新增格式或技术通常沿用原小类。确实不适用时，说明结果、最接近的两个小类及排除理由，补充中英文名、定义、边界、排序、状态、父级和正反例。更名保留 ID，废弃项用 `deprecated` 和 `replacements` 记录去向，禁止循环或复用。新增兼容项升词表次版本，拆分、删除、语义或层级变化升主版本。详见[分类演进规则](../architecture-v3.1.md#55-新插件与词表演进)。

在插件仓库根目录运行以下命令。第一条从实际清单解析三个入口，可将 `image-tools` 换成自己的插件目录名。第二条检查分类及下载页分组。

~~~sh
node --input-type=module -e "import { descriptors } from './scripts/descriptors.mjs'; import { entries } from './sdk/plugin-contract-v2.mjs'; console.table(entries((await descriptors()).find(p => p.id === 'image-tools')))"
node --test tests/taxonomy.test.mjs tests/downloads.test.mjs
~~~

修改后用 `npm run docs:update` 和 `npm run test:docs` 刷新并检查生成页。[分类脚本](../../scripts/taxonomy.mjs)会拒绝未登记、已废弃或层级错误的引用。分类和翻译会写入包，已发布包的内容发生变化时按[交付指南](delivery.zh-CN.md)处理版本更新。
