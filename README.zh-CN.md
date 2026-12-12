# DevKit 官方插件

[English](README.md) · [开发手册](docs/development.zh-CN.md) · [下载插件](https://github.com/suyh1/DevKit-Plugins/releases/tag/official-plugins)

只需克隆本仓库即可构建插件。这里包含官方插件源码、打包 SDK、示例和独立的 GitHub Actions 工作流。首批 5 个包与 [DevKit 4cac55e](https://github.com/suyh1/DevKit/commit/4cac55e) 收录的 SHA-256 一致。

<!-- downloads -->
远程托管按 SSH 目标机选择。离线升级请同时下载[签名清单](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/official-plugins.json)。搜索插件需要支持插件接口 2 的主程序，DevKit 3.5.0 已内置搜索。

### 智能增强

- 离线智能搜索 · [task-search-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/task-search-1.0.0.devkit-plugin)

### 图形与设计

- Mermaid 绘图 · [mermaid-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/mermaid-1.0.0.devkit-plugin)

### 文档与协作

- 待办清单 · [project-todos-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/project-todos-1.0.0.devkit-plugin)

### 运行时与驱动

- 远程托管运行时（Windows x64） · [ssh-node-win32-x64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-win32-x64-1.0.0.devkit-plugin)
- 远程托管运行时（Linux x64） · [ssh-node-linux-x64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-linux-x64-1.0.0.devkit-plugin)
- 远程托管运行时（Linux ARM64） · [ssh-node-linux-arm64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-linux-arm64-1.0.0.devkit-plugin)
<!-- end downloads -->

## 构建官方插件

使用 Node.js 24 和 npm。完整打包还需要 tar，Linux 和 macOS 另需 unzip。

```sh
git clone https://github.com/suyh1/DevKit-Plugins.git
cd DevKit-Plugins
npm ci --ignore-scripts
npm test
npm run build
npm run verify
```

完整构建在 `dist/` 生成插件包和 `official-plugins.json`。单独构建可运行 `npm run build -- mermaid`，只更新选中的包，保留原目录清单。

## 试用开发工具

```sh
npm run plugin -- create my-tool
npm run plugin -- validate my-tool
npm run plugin -- dev my-tool "  Hello  "
npm run plugin -- build my-tool
```

示例以当前用户的 Node.js 权限运行，请只运行自己编写或审查过的代码。文本工具 SDK 目前用于本地开发。DevKit 桌面版只接受签名目录中与宿主兼容的官方包。离线安装时先用 `devkit plugin list --json` 核对文件名，再到下载目录执行 `devkit plugin import "./mermaid-1.0.0.devkit-plugin"`。

## 许可证

沿用 [DevKit 许可证和历史声明](LICENSE)，第三方组件保留各自的许可条款。
