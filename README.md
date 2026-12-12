# DevKit Plugins

[简体中文](README.zh-CN.md) · [Developer guide](docs/development.md) · [开发手册](docs/development.zh-CN.md) · [Downloads](https://github.com/suyh1/DevKit-Plugins/releases/tag/official-plugins)

Build DevKit's official plugins without a desktop checkout. This repository contains the source, package builder, development examples and independent GitHub Actions workflow. The initial five packages reproduce the SHA-256 digests shipped by [DevKit](https://github.com/suyh1/DevKit) at commit [4cac55e](https://github.com/suyh1/DevKit/commit/4cac55e).

<!-- downloads -->
[What each plugin does, with inputs, results and commands](docs/plugins.md)

For remote hosting, match the SSH target platform. Search requires plugin API 2 and optional tools require API 3. DevKit 3.5.0 includes these features.

To install offline, save the packages and [signed catalog](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/official-plugins.json) in one folder. In **Official plugins**, choose **Offline installation → Choose folder**. DevKit 3.5.0 supports **Offline import** for one package at a time.

### Intelligence

- **Offline smart search** · [task-search-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/task-search-1.0.0.devkit-plugin)<br>
  Find actions from Chinese requests when keyword matching falls short. Basic search works without the plugin.

### Development

- **Front-end code formatter** · [code-format-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/code-format-1.0.0.devkit-plugin)<br>
  Format JavaScript, JSX, TypeScript, TSX, CSS, SCSS and HTML locally with Prettier without running the code.

### Data processing

- **Excel workbook inspector** · [excel-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/excel-1.0.0.devkit-plugin)<br>
  Inspect sheets, hidden tabs, merged cells, formulas and saved values without recalculating formulas.
- **Geography and coordinates** · [geography-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/geography-1.0.0.devkit-plugin)<br>
  Extract coordinates, convert DMS and coordinate systems, calculate offsets, distances and bearings, and view GeoJSON offline.
- **Parquet viewer** · [parquet-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/parquet-1.0.0.devkit-plugin)<br>
  Inspect schema and null counts for a selected range of rows and columns.

### Databases

- **Offline SQLite viewer** · [sqlite-viewer-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/sqlite-viewer-1.0.0.devkit-plugin)<br>
  Browse tables, indexes and DDL in a local database and filter rows by keyword. No connection or writes are required.

### Graphics and design

- **Font inspector** · [font-inspector-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/font-inspector-1.0.0.devkit-plugin)<br>
  Preview typefaces and inspect weights and glyph coverage. WOFF2 provides container details and preview. Use TTF, OTF or WOFF for full coverage.
- **Image toolkit** · [image-tools-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/image-tools-1.0.0.devkit-plugin)<br>
  Compare compression levels, highlight changed pixels in screenshots or generate website and PWA icons.
- **Mermaid diagrams** · [mermaid-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/mermaid-1.0.0.devkit-plugin)<br>
  Render flowcharts, sequence, state and entity relationship diagrams locally.
- **SVG optimizer** · [svg-optimizer-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/svg-optimizer-1.0.0.devkit-plugin)<br>
  Remove comments, simplify paths and colors, and retain titles, IDs and the viewBox.

### Documents and collaboration

- **Todo lists** · [project-todos-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/project-todos-1.0.0.devkit-plugin)<br>
  Organize tasks, subtasks and recurring work and share lists with authorized browser users.

### Runtimes and drivers

- **Remote Node.js runtime (Windows x64)** · [ssh-node-win32-x64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-win32-x64-1.0.0.devkit-plugin)<br>
  Supply a portable runtime when the SSH target lacks compatible Node.js. Choose the target platform. Skip this if Node.js is already available.
- **Remote Node.js runtime (Linux x64)** · [ssh-node-linux-x64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-linux-x64-1.0.0.devkit-plugin)<br>
  Supply a portable runtime when the SSH target lacks compatible Node.js. Choose the target platform. Skip this if Node.js is already available.
- **Remote Node.js runtime (Linux ARM64)** · [ssh-node-linux-arm64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-linux-arm64-1.0.0.devkit-plugin)<br>
  Supply a portable runtime when the SSH target lacks compatible Node.js. Choose the target platform. Skip this if Node.js is already available.
<!-- end downloads -->

## Build

Use Node.js 24 and npm. Full builds also need tar and, on Linux and macOS, unzip.

```sh
git clone https://github.com/suyh1/DevKit-Plugins.git
cd DevKit-Plugins
npm ci --ignore-scripts
npm test
npm run build
npm run verify
```

Find the archives and `official-plugins.json` in `dist/`. To build only one plugin, run `npm run build -- mermaid`. A partial build leaves the catalog untouched.

## Try the SDK

```sh
npm run plugin -- create my-tool
npm run plugin -- validate my-tool
npm run plugin -- dev my-tool "  Hello  "
npm run plugin -- build my-tool
```

The sample runs as local Node.js code. Run only your own or reviewed source. SDK text tools are development examples. Desktop DevKit currently accepts only compatible official packages from a signed catalog. To install an official package offline, match its filename to `devkit plugin list --json` and run `devkit plugin import "./mermaid-1.0.0.devkit-plugin"` from the download folder.

## License

See [LICENSE](LICENSE) for the DevKit terms and earlier notices. Third-party components retain their own licenses.
