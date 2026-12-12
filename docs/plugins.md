# Official plugin guide

Open **Official plugins** in the desktop sidebar on the host. Older versions have this entry in Preferences. Switch catalogs on this page. **Online installation** shows the official online catalog. **Offline installation** shows only verified plugins from your chosen folder. Both modes use the same cards, category filters and controls for enabling or disabling plugins.

Existing developer tools keep their original entries. Select a file or enter text in the tool, then run it after installation. The desktop command also supports disable, enable, update and uninstall.

[Downloads and compatibility](../README.md) · [简体中文](plugins.zh-CN.md)

## Install offline from a folder

1. Download the `.devkit-plugin` files you need from the [official release](https://github.com/suyh1/DevKit-Plugins/releases/tag/official-plugins). Keep them together at the top level of one folder. DevKit verifies packages against its built-in or cached signed catalog. For newer packages, include the matching [official-plugins.json](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/official-plugins.json) in the same folder.
2. Copy the folder to the offline computer. In the desktop sidebar, open **Official plugins → Offline installation → Choose folder**. DevKit remembers the folder without installing anything. Each scan checks up to 512 packages at the top level and shows the highest compatible version of each verified plugin.
3. Install one package or select several to install together. Installation stays offline and leaves the original files intact. After adding files, select **Rescan**.

DevKit 3.5.0 requires **Offline import** for each file. Folder installation requires a newer desktop version. You can still import individual files after upgrading.

### Offline commands

| Action | Command |
| --- | --- |
| Use the plugins folder in the current directory | `devkit plugin folder "./plugins"` |
| List offline packages and verification results | `devkit plugin offline` |
| Show the same results as JSON | `devkit plugin offline --json` |
| Install or update Excel from this folder only | `devkit plugin install excel --offline` |
| Forget the folder and keep the files and installed plugins | `devkit plugin folder --clear` |

## Intelligence

### Offline smart search · v1.0.0

Find actions from Chinese requests when keyword matching falls short. Basic search works without the plugin.

- **Open** Overview, tool library and global search
- **Input** A request in Chinese, such as “想让手机收到电脑里的这份文件”
- **Result** Suggested tools or shared actions
- **Compatibility** Plugin API 2 · All desktop platforms
- `devkit plugin install task-search` · [task-search-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/task-search-1.0.0.devkit-plugin)

## Development

### Front-end code formatter · v1.0.0

Format JavaScript, JSX, TypeScript, TSX, CSS, SCSS and HTML locally with Prettier without running the code.

- **Open** Code and queries → Code Formatter
- **Input** Up to 200,000 characters of source code. Choose the language, two or four spaces and the JavaScript quote style.
- **Result** Formatted source ready to copy or export. Scripts and styles embedded in HTML are left unformatted.
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install code-format` · [code-format-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/code-format-1.0.0.devkit-plugin)

## Data processing

### Excel workbook inspector · v1.0.0

Inspect sheets, hidden tabs, merged cells, formulas and saved values without recalculating formulas.

- **Open** Excel workbook inspector
- **Input** XLSX workbook
- **Result** Formula list and CSV data for the selected sheet
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install excel` · [excel-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/excel-1.0.0.devkit-plugin)

### Geography and coordinates · v1.0.0

Extract coordinates, convert DMS and coordinate systems, calculate offsets, distances and bearings, and view GeoJSON offline.

- **Open** Geographic coordinates, coordinate conversion or GeoJSON viewer
- **Input** Coordinates, WKT, Polyline or GeoJSON
- **Result** Coordinate tables, converted geometry, maps and measurements
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install geography` · [geography-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/geography-1.0.0.devkit-plugin)

### Parquet viewer · v1.0.0

Inspect schema and null counts for a selected range of rows and columns.

- **Open** Parquet viewer
- **Input** Parquet or PQ file
- **Result** Column statistics and CSV for the selected range
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install parquet` · [parquet-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/parquet-1.0.0.devkit-plugin)

## Databases

### Offline SQLite viewer · v1.0.0

Browse tables, indexes and DDL in a local database and filter rows by keyword. No connection or writes are required.

- **Open** SQLite browser
- **Input** SQLite 3 database file
- **Result** Schema report, paged rows and CSV
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install sqlite-viewer` · [sqlite-viewer-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/sqlite-viewer-1.0.0.devkit-plugin)

## Graphics and design

### Font inspector · v1.0.0

Preview typefaces and inspect weights and glyph coverage. WOFF2 provides container details and preview. Use TTF, OTF or WOFF for full coverage.

- **Open** Font inspector
- **Input** TTF, OTF, TTC, WOFF or WOFF2
- **Result** Multi-size preview and metadata table
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install font-inspector` · [font-inspector-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/font-inspector-1.0.0.devkit-plugin)

### Image toolkit · v1.0.0

Compare compression levels, highlight changed pixels in screenshots or generate website and PWA icons.

- **Open** Image compression, screenshot diff or site icons
- **Input** One image or two equal-size screenshots
- **Result** Compressed images, a heatmap or a ZIP containing PNGs, ICO, a manifest and sample links
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install image-tools` · [image-tools-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/image-tools-1.0.0.devkit-plugin)

### Mermaid diagrams · v1.0.0

Render flowcharts, sequence, state and entity relationship diagrams locally.

- **Open** Mermaid diagrams
- **Input** Mermaid source or an .mmd file
- **Result** Diagram preview and SVG
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install mermaid` · [mermaid-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/mermaid-1.0.0.devkit-plugin)

### SVG optimizer · v1.0.0

Remove comments, simplify paths and colors, and retain titles, IDs and the viewBox.

- **Open** SVG optimizer
- **Input** SVG source
- **Result** Before and after previews and optimized SVG
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install svg-optimizer` · [svg-optimizer-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/svg-optimizer-1.0.0.devkit-plugin)

## Documents and collaboration

### Todo lists · v1.0.0

Organize tasks, subtasks and recurring work and share lists with authorized browser users.

- **Open** Todo lists on the sharing host
- **Input** Task text, list files and completion status
- **Result** Editable lists with archiving and export
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install project-todos` · [project-todos-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/project-todos-1.0.0.devkit-plugin)

## Runtimes and drivers

### Remote Node.js runtime · v1.0.0

Supply a portable runtime when the SSH target lacks compatible Node.js. Choose the target platform. Skip this if Node.js is already available.

- **Open** Remote hosts → Remote hosting
- **Input** SSH target and hosting settings
- **Result** Node.js 24 runtime for the managed service
- **Compatibility** Plugin API 1 · Match the remote target
- Windows x64 · `devkit plugin install ssh-node-win32-x64` · [ssh-node-win32-x64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-win32-x64-1.0.0.devkit-plugin)
- Linux x64 · `devkit plugin install ssh-node-linux-x64` · [ssh-node-linux-x64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-linux-x64-1.0.0.devkit-plugin)
- Linux ARM64 · `devkit plugin install ssh-node-linux-arm64` · [ssh-node-linux-arm64-1.0.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-linux-arm64-1.0.0.devkit-plugin)
