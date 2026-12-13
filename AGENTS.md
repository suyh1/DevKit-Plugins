# 插件开发与验收

- 新增、修改、修复或发布任何插件时，只在 DevKit-Plugins 仓库内改动和提交。DevKit 主程序仓库只读，允许通过已有命令做隔离联调，不改宿主源码、接口、注册表、总览匹配、帮助、文档、测试或配置，不在宿主提交或推送。
- 插件自行维护业务逻辑、界面、参数、使用说明和回归测试。智能搜索的语义匹配由 `task-search` 维护，其他插件不依赖它才能使用。不要为了一个插件在主程序或其他插件里硬编码专用分支。现有公开接口不支持的联动需说明限制，只有用户另行明确要求主程序开发时才处理宿主变更。

- 每次新增或修改插件时，主动在提交前完成宿主联调，无需用户另行提醒。只运行受信任的源码。使用 Node.js 24，首次在两个仓库分别执行 `npm ci --ignore-scripts`。
- 在本仓库运行 `npm test`。测试通过后，`posttest` 会按顺序查找来源为 `suyh1/DevKit` 的 `../DevKit`、`../toolkit`，也可用 `DEVKIT_HOST_REPO` 指定受信任的宿主绝对路径。它从宿主无窗口检查 `plugins/` 下未提交的插件。核对输出中实际启用的 ID，修复失败后重测。
- 若自动检查遗漏了改动或未执行，主动在宿主仓库运行 `npm run dev:plugins -- <插件目录名> ...`。已提交的改动要明确列出 ID。改动共享 SDK 或构建逻辑时选取受影响的代表插件，例如 `npm run dev:plugins -- cron-jobs protobuf` 同时覆盖工作区和工具。宿主默认查找 `../DevKit-Plugins`，必要时设置 `DEVKIT_PLUGINS_REPO` 指向本仓库的绝对路径。
- 涉及桌面界面、挂载或交互时，在宿主运行 `npm run dev:plugins -- --smoke <插件目录名> ...`，Linux 使用 `xvfb-run -a npm run dev:plugins -- --smoke <插件目录名> ...`。首次需要 Electron 时在宿主执行 `npm rebuild electron`。新增入口同时核对主程序注册、权限和总览匹配。
- 缺少可信宿主或依赖无法就绪时，保留本仓库测试，另运行 `npm run build:dev -- <仓库外全新目录的绝对路径> <插件目录名> ...`。明确报告未完成的宿主或界面检查及原因，不能把跳过写成通过。
- 联调使用隔离的开发包。仅在用户明确要求发布时按[正式发布流程](docs/development.zh-CN.md#修改和发布)升版、更新发布记录和发布。推送到 `main` 会触发[插件工作流](.github/workflows/plugins.yml)，推送前核对范围。
