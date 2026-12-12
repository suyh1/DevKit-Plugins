# 官方插件功能与使用指南

在提供功能的主机上，从桌面端侧栏打开 **官方插件**（旧版入口在偏好设置中）。在同一页切换插件库。**在线安装** 显示官方在线库，**离线安装** 只显示指定文件夹中通过校验的插件。两种模式共用插件卡片、分类筛选和启用、停用操作。

已有工具保留原入口。在工具内选好文件或输入内容，安装后即可执行。桌面命令也支持停用、启用、更新和卸载。

[下载与兼容性](../README.zh-CN.md) · [English](plugins.md)

## 从文件夹离线安装

1. 从[官方发布页](https://github.com/suyh1/DevKit-Plugins/releases/tag/official-plugins)下载所需的 `.devkit-plugin` 文件，直接放在同一文件夹下。DevKit 使用内置或已缓存的签名清单校验插件。若下载的版本较新，请把配套的 [official-plugins.json](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/official-plugins.json) 也放在该文件夹下。
2. 把文件夹复制到离线电脑，从桌面端侧栏打开 **官方插件 → 离线安装 → 选择文件夹**。DevKit 会记住文件夹，不自动安装。每次只扫描当前层，最多检查 512 个包。同一插件有多个版本时只显示最高可用版本。
3. 可以单独安装，也可以勾选多个插件一起安装。安装过程无需联网，原文件保持不变。添加新包后点击 **重新扫描**。

DevKit 3.5.0 请用 **离线导入** 逐个安装。使用文件夹安装需升级桌面端，升级后仍可单独导入一个文件。

### 离线管理命令

| 操作 | 命令 |
| --- | --- |
| 将当前目录下的 plugins 文件夹设为离线来源 | `devkit plugin folder "./plugins"` |
| 查看离线插件库和校验结果 | `devkit plugin offline` |
| 以 JSON 输出扫描结果 | `devkit plugin offline --json` |
| 只从该文件夹安装或更新 Excel 插件 | `devkit plugin install excel --offline` |
| 忘记文件夹，保留原文件和已安装的插件 | `devkit plugin folder --clear` |

## 智能增强

### 离线智能搜索 · v1.0.0

在设备上理解中文问句，补充关键词未匹配到的操作。普通搜索无需安装。

- **入口** 总览、工具库、全局搜索
- **输入** 想做的事情，例如“想让手机收到电脑里的这份文件”
- **结果** 匹配的工具或共享操作
- **兼容性** 插件接口 2 · 通用包，适用于全部桌面平台
- `devkit plugin install task-search` · [task-search-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/task-search-1.0.0.devkit-plugin)

## 开发工具

### 前端代码格式化 · v1.0.0

使用本地 Prettier 整理 JavaScript、JSX、TypeScript、TSX、CSS、SCSS 和 HTML，不执行代码。

- **入口** 代码与查询 → 前端代码格式化
- **输入** 最多 200,000 字符的源码。选择语言、2 或 4 空格缩进和 JS 引号偏好。
- **结果** 可复制或导出的格式化源码。HTML 内嵌脚本和样式不单独格式化。
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install code-format` · [code-format-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/code-format-1.0.0.devkit-plugin)

## 数据处理

### Excel 工作簿检查 · v1.0.0

切换工作表，查看隐藏表、合并区域、公式和上次保存的计算结果。不会重新计算公式。

- **入口** Excel 工作簿检查
- **输入** XLSX 工作簿
- **结果** 公式清单、当前表的 CSV 数据
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install excel` · [excel-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/excel-1.0.0.devkit-plugin)

### 地理与坐标 · v1.0.0

提取经纬度，转换度分秒和坐标系，计算圆周点、两点距离与方位，离线查看 GeoJSON。

- **入口** 经纬度工具、多坐标系离线转换、GeoJSON 离线地图
- **输入** 坐标文本、WKT、Polyline 或 GeoJSON
- **结果** 坐标表、转换后的几何数据、地图和测量报告
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install geography` · [geography-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/geography-1.0.0.devkit-plugin)

### Parquet 数据查看 · v1.0.0

先看字段和类型，再选择列、起始行和行数，检查缺失值。

- **入口** Parquet 数据查看
- **输入** Parquet 或 PQ 文件
- **结果** 字段统计、所选行列的 CSV
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install parquet` · [parquet-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/parquet-1.0.0.devkit-plugin)

## 数据库

### SQLite 离线查看器 · v1.0.0

只读查看本地数据库的表、索引和建表语句，按关键字筛选记录。无需配置数据库连接。

- **入口** SQLite 数据库离线查看器
- **输入** SQLite 3 数据库文件
- **结果** 结构清单、分页记录和 CSV
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install sqlite-viewer` · [sqlite-viewer-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/sqlite-viewer-1.0.0.devkit-plugin)

## 图形与设计

### 字体检查 · v1.0.0

预览字体，核对字重和字符覆盖。WOFF2 提供容器信息与预览，完整覆盖统计请用 TTF、OTF 或 WOFF。

- **入口** 字体文件检查器
- **输入** TTF、OTF、TTC、WOFF 或 WOFF2
- **结果** 多字号预览和元数据表
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install font-inspector` · [font-inspector-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/font-inspector-1.0.0.devkit-plugin)

### 图片处理工具箱 · v1.0.0

比较不同压缩质量，找出两张截图的像素差异，或生成网站和 PWA 所需的图标。

- **入口** 图片压缩对照、截图像素对比、站点图标包
- **输入** 一张图片或两张同尺寸截图
- **结果** 压缩图片、差异热图或包含 PNG、ICO、清单和链接示例的 ZIP
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install image-tools` · [image-tools-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/image-tools-1.0.0.devkit-plugin)

### Mermaid 绘图 · v1.0.0

把流程、时序、状态和实体关系图的定义渲染为可导出的图形。

- **入口** Mermaid 离线绘图
- **输入** Mermaid 源码或 .mmd 文件
- **结果** 图形预览和 SVG
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install mermaid` · [mermaid-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/mermaid-1.0.0.devkit-plugin)

### SVG 图像优化 · v1.0.0

清理注释和冗余属性，精简路径与颜色，保留标题、ID 和视口。

- **入口** SVG 图像优化
- **输入** SVG 源码
- **结果** 优化前后预览和 SVG 源码
- **兼容性** 插件接口 3 · 通用包，适用于全部桌面平台
- `devkit plugin install svg-optimizer` · [svg-optimizer-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/svg-optimizer-1.0.0.devkit-plugin)

## 文档与协作

### 待办清单 · v1.0.0

记录任务、子任务和重复事项，按权限与浏览器访客共同维护清单。

- **入口** 待办清单，在提供共享服务的主机上安装
- **输入** 任务文本、清单文件、完成状态
- **结果** 可编辑、归档和导出的清单
- **兼容性** 插件接口 1 · 通用包，适用于全部桌面平台
- `devkit plugin install project-todos` · [project-todos-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/project-todos-1.0.0.devkit-plugin)

## 运行时与驱动

### 远程托管运行时 · v1.0.0

当 SSH 目标机缺少可用的 Node.js 时，提供远程服务所需的便携运行时。按目标机选包，已有兼容 Node.js 时可省略。

- **入口** 远程主机 → 远程托管
- **输入** SSH 目标机与托管配置
- **结果** 供远程托管服务使用的 Node.js 24 运行环境
- **兼容性** 插件接口 1 · 按远程目标机选择
- Windows x64 · `devkit plugin install ssh-node-win32-x64` · [ssh-node-win32-x64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-win32-x64-1.0.0.devkit-plugin)
- Linux x64 · `devkit plugin install ssh-node-linux-x64` · [ssh-node-linux-x64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-linux-x64-1.0.0.devkit-plugin)
- Linux ARM64 · `devkit plugin install ssh-node-linux-arm64` · [ssh-node-linux-arm64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-linux-arm64-1.0.0.devkit-plugin)
