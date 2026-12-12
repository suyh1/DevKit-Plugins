# DevKit 官方插件

[English](README.md) · [开发手册](docs/development.zh-CN.md) · [下载插件](https://github.com/suyh1/DevKit-Plugins/releases/tag/official-plugins)

只需克隆本仓库即可构建插件。这里包含官方插件源码、打包 SDK、示例和独立的 GitHub Actions 工作流。首批 5 个包与 [DevKit 4cac55e](https://github.com/suyh1/DevKit/commit/4cac55e) 收录的 SHA-256 一致。

<!-- downloads -->
[查看每个插件的功能、输入输出与安装命令](docs/plugins.zh-CN.md)

远程托管按 SSH 目标机选择。搜索插件需要接口 2，工具插件需要接口 3。DevKit 3.5.0 已内置这些功能。

离线使用时，把插件包和[签名清单](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/official-plugins.json)放在同一文件夹，打开 **官方插件 → 离线安装 → 选择文件夹**。DevKit 3.5.0 请用 **离线导入** 逐个安装。

### 智能增强

- **离线智能搜索** · [task-search-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/task-search-1.0.0.devkit-plugin)<br>
  在设备上理解中文问句，补充关键词未匹配到的操作。普通搜索无需安装。

### 开发工具

- **前端代码格式化** · [code-format-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/code-format-1.0.0.devkit-plugin)<br>
  使用本地 Prettier 整理 JavaScript、JSX、TypeScript、TSX、CSS、SCSS 和 HTML，不执行代码。

### 数据处理

- **Excel 工作簿检查** · [excel-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/excel-1.0.0.devkit-plugin)<br>
  切换工作表，查看隐藏表、合并区域、公式和上次保存的计算结果。不会重新计算公式。
- **地理与坐标** · [geography-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/geography-1.0.0.devkit-plugin)<br>
  提取经纬度，转换度分秒和坐标系，计算圆周点、两点距离与方位，离线查看 GeoJSON。
- **Parquet 数据查看** · [parquet-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/parquet-1.0.0.devkit-plugin)<br>
  先看字段和类型，再选择列、起始行和行数，检查缺失值。

### 数据库

- **SQLite 离线查看器** · [sqlite-viewer-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/sqlite-viewer-1.0.0.devkit-plugin)<br>
  只读查看本地数据库的表、索引和建表语句，按关键字筛选记录。无需配置数据库连接。

### 图形与设计

- **字体检查** · [font-inspector-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/font-inspector-1.0.0.devkit-plugin)<br>
  预览字体，核对字重和字符覆盖。WOFF2 提供容器信息与预览，完整覆盖统计请用 TTF、OTF 或 WOFF。
- **图片处理工具箱** · [image-tools-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/image-tools-1.0.0.devkit-plugin)<br>
  比较不同压缩质量，找出两张截图的像素差异，或生成网站和 PWA 所需的图标。
- **Mermaid 绘图** · [mermaid-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/mermaid-1.0.0.devkit-plugin)<br>
  把流程、时序、状态和实体关系图的定义渲染为可导出的图形。
- **SVG 图像优化** · [svg-optimizer-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/svg-optimizer-1.0.0.devkit-plugin)<br>
  清理注释和冗余属性，精简路径与颜色，保留标题、ID 和视口。

### 文档与协作

- **待办清单** · [project-todos-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/project-todos-1.0.0.devkit-plugin)<br>
  记录任务、子任务和重复事项，按权限与浏览器访客共同维护清单。

### 运行时与驱动

- **远程托管运行时（Windows x64）** · [ssh-node-win32-x64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-win32-x64-1.0.0.devkit-plugin)<br>
  当 SSH 目标机缺少可用的 Node.js 时，提供远程服务所需的便携运行时。按目标机选包，已有兼容 Node.js 时可省略。
- **远程托管运行时（Linux x64）** · [ssh-node-linux-x64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-linux-x64-1.0.0.devkit-plugin)<br>
  当 SSH 目标机缺少可用的 Node.js 时，提供远程服务所需的便携运行时。按目标机选包，已有兼容 Node.js 时可省略。
- **远程托管运行时（Linux ARM64）** · [ssh-node-linux-arm64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-linux-arm64-1.0.0.devkit-plugin)<br>
  当 SSH 目标机缺少可用的 Node.js 时，提供远程服务所需的便携运行时。按目标机选包，已有兼容 Node.js 时可省略。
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
