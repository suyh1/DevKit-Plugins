# DevKit Plugins

[简体中文](README.zh-CN.md) · [Developer guide](docs/development.md) · [开发手册](docs/development.zh-CN.md) · [Downloads](https://github.com/suyh1/DevKit-Plugins/releases/tag/plugin-catalog-v2)

Build DevKit's official plugins without a desktop checkout. This repository contains the source, package builder, development examples and independent GitHub Actions workflow. The initial five packages reproduce the SHA-256 digests shipped by [DevKit](https://github.com/suyh1/DevKit) at commit [4cac55e](https://github.com/suyh1/DevKit/commit/4cac55e).

<!-- downloads -->
[What each plugin does, with inputs, results and commands](docs/plugins.md)

## Downloads by category

[Lookup](#category-task.lookup) · [Creation](#category-task.create) · [Transformation](#category-task.transform) · [Analysis](#category-task.analyze) · [Verification](#category-task.verify) · [Connectivity](#category-task.connect) · [Management](#category-task.manage) · [Execution](#category-task.run) · [Protection](#category-task.protect) · [Themes](#category-experience.theme) · [Interface and layout](#category-experience.layout) · [Interaction](#category-experience.interaction) · [Runtimes and drivers](#category-support.runtime)

- **Choose individual plugins** from a category and save the packages with the latest [signed catalog](https://github.com/suyh1/DevKit-Plugins/releases/download/plugin-catalog-v2/official-plugins.json) in one folder.
- **Get the whole library** in DevKit under **Official plugins → Online installation → Download all plugins**. Choose a destination and copy the entire `DevKit-Plugins` folder. It includes all platforms, category folders and the signed catalog.
- **Install offline** under **Official plugins → Offline installation → Choose folder**. Install and enable the plugin to display its entries.

For remote hosting, match the SSH target platform. Search requires API 2, tools require API 3 and workspace extensions and drivers require API 4. Choose serial drivers for the local host.

<a name="category-task.lookup"></a>

### Lookup

- **Excel workbook inspector** · [excel-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/excel-1.2.0.devkit-plugin)<br>
  Inspect sheets, hidden tabs, merged cells, formulas and saved values without recalculating formulas.
- **Font inspector** · [font-inspector-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/font-inspector-1.2.0.devkit-plugin)<br>
  Preview typefaces and inspect weights and glyph coverage. WOFF2 provides container details and preview. Use TTF, OTF or WOFF for full coverage.
- **Linux command reference** · [linux-manual-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/linux-manual-1.2.0.devkit-plugin)<br>
  Browse Linux commands and examples offline in 23 Chinese chapters. Edit your own copy of a chapter.
- **Parquet viewer** · [parquet-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/parquet-1.2.0.devkit-plugin)<br>
  Inspect schema and null counts for a selected range of rows and columns.
- **Offline SQLite viewer** · [sqlite-viewer-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/sqlite-viewer-1.2.0.devkit-plugin)<br>
  Browse tables, indexes and DDL in a local database and filter rows by keyword. No connection or writes are required.

<a name="category-task.create"></a>

### Creation

- **Mermaid diagrams** · [mermaid-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/mermaid-1.2.0.devkit-plugin)<br>
  Render flowcharts, sequence, state and entity relationship diagrams locally.
- **Mock data and APIs** · [mock-data-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/mock-data-1.2.0.devkit-plugin)<br>
  Generate test records from examples or schemas and simulate HTTP APIs with response scenarios and datasets in the shared workspace.

<a name="category-task.transform"></a>

### Transformation

- **Front-end code formatter** · [code-format-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/code-format-1.2.0.devkit-plugin)<br>
  Format JavaScript, JSX, TypeScript, TSX, CSS, SCSS and HTML locally with Prettier without running the code.
- **Image toolkit** · [image-tools-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/image-tools-1.2.0.devkit-plugin)<br>
  Compare compression levels, highlight changed pixels in screenshots or generate website and PWA icons.
- **Source project archives** · [project-archive-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/project-archive-1.2.0.devkit-plugin)<br>
  Preview files in approved folders, apply exclusions and package projects together or separately.
- **SVG optimizer** · [svg-optimizer-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/svg-optimizer-1.2.0.devkit-plugin)<br>
  Remove comments, simplify paths and colors, and retain titles, IDs and the viewBox.

<a name="category-task.analyze"></a>

### Analysis

- **Front-end performance analysis** · [frontend-performance-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/frontend-performance-1.2.0.devkit-plugin)<br>
  Locate stack frames with source maps, analyze V8 CPU profiles and compare the size of two front-end builds.
- **Geography and coordinates** · [geography-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/geography-1.2.0.devkit-plugin)<br>
  Extract coordinates, convert DMS and coordinate systems, calculate offsets, distances and bearings, and view GeoJSON offline.
- **Incident review** · [incident-blackbox-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/incident-blackbox-1.2.0.devkit-plugin)<br>
  Organize events, logs and snapshots, export incident reports or save them to an editable team knowledge base.
- **Java and JVM diagnostics** · [java-diagnostics-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/java-diagnostics-1.2.0.devkit-plugin)<br>
  Inspect thread contention and GC pauses, trace Maven dependencies and read manifests and resources inside JAR and WAR archives.
- **Advanced SQL analysis** · [sql-analysis-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/sql-analysis-1.2.0.devkit-plugin)<br>
  Reconstruct MyBatis queries, inspect PostgreSQL plans, convert SQL dialects and review DDL risks without connecting to a database.

<a name="category-task.verify"></a>

### Verification

- **Fleet baselines** · [fleet-radar-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/fleet-radar-1.2.0.devkit-plugin)<br>
  Compare snapshots and baseline changes for authorized hosts.
- **Protobuf** · [protobuf-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/protobuf-1.2.0.devkit-plugin)<br>
  Compare Protobuf fields between schema versions or use a local message definition to encode and decode JSON and Base64.
- **Protocol lab** · [protocol-lab-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/protocol-lab-1.2.0.devkit-plugin)<br>
  Review messages in authorized test sessions. Serial connections also require the serial driver.
- **HTTP proxy and fault simulation** · [traffic-proxy-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/traffic-proxy-1.2.0.devkit-plugin)<br>
  Manage authorized local proxies, review traffic and rules, and save responses to an editable Mock service.

<a name="category-task.connect"></a>

### Connectivity

- **FTP and FTPS** · [file-transfer-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/file-transfer-1.2.0.devkit-plugin)<br>
  Manage FTP and FTPS transfers in the file panel. SFTP remains available separately.
- **Network relays** · [relay-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/relay-1.2.0.devkit-plugin)<br>
  Review and manage authorized forwarding jobs and gateway status.
- **VNC and RDP remote desktop** · [remote-desktop-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/remote-desktop-1.2.0.devkit-plugin)<br>
  Use VNC or browser remote desktops in isolated sessions. Desktop RDP uses the system client.
- **Telnet terminal** · [telnet-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/telnet-1.2.0.devkit-plugin)<br>
  Open a separate Telnet terminal from the host list and release it on disconnect.

<a name="category-task.manage"></a>

### Management

- **Release requests** · [audit-release-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/audit-release-1.2.0.devkit-plugin)<br>
  Record release requests, approvals, execution status and rollback details.
- **Databases and caches** · [db-workbench-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/db-workbench-1.2.0.devkit-plugin)<br>
  Browse schemas, query data and inspect caches. Writes require a separate grant and confirmation.
- **Knowledge base and developer docs** · [documents-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/documents-1.2.0.devkit-plugin)<br>
  Write, search and restore pages in two separate libraries and optionally mount the Linux manual.
- **Git workbench** · [git-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/git-1.2.0.devkit-plugin)<br>
  Inspect history and diffs, review changes and manage repositories with the granted access.
- **Todo lists** · [project-todos-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/project-todos-1.2.0.devkit-plugin)<br>
  Organize tasks, subtasks and recurring work and share lists with authorized browser users.
- **Whiteboard** · [whiteboard-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/whiteboard-1.2.0.devkit-plugin)<br>
  Annotate screenshots together and save or export the canvas.

<a name="category-task.run"></a>

### Execution

- **Containers and Compose** · [containers-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/containers-1.2.0.devkit-plugin)<br>
  Inspect container status, logs and Compose projects on authorized hosts.
- **Scheduled jobs** · [cron-jobs-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/cron-jobs-1.2.0.devkit-plugin)<br>
  Manage schedules and run history. Disabling the plugin pauses scheduling. Enabling it resumes at the next scheduled time.
- **Runbooks** · [runbooks-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/runbooks-1.2.0.devkit-plugin)<br>
  Edit scripts and parameters and review authorized runs and audit history.

<a name="category-task.protect"></a>

### Protection

- **Environment secrets** · [env-vault-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/env-vault-1.2.0.devkit-plugin)<br>
  Manage environment variables and versions. The host retains secret protection and reveal permissions.

<a name="category-experience.theme"></a>

### Themes

- **Brutalist** · In development · not yet published<br>
  Apply the Brutalist palette in light and dark modes.
- **Cyber terminal** · In development · not yet published<br>
  Apply the Cyber terminal palette in light and dark modes.
- **Editorial** · In development · not yet published<br>
  Apply the Editorial palette in light and dark modes.
- **Frosted glass** · In development · not yet published<br>
  Apply the Frosted glass palette in light and dark modes.
- **Gradient** · In development · not yet published<br>
  Apply the Gradient palette in light and dark modes.
- **Minimal** · In development · not yet published<br>
  Apply the Minimal palette in light and dark modes.
- **Nord** · In development · not yet published<br>
  Apply the Nord palette in light and dark modes.
- **Organic** · In development · not yet published<br>
  Apply the Organic palette in light and dark modes.
- **Retro** · In development · not yet published<br>
  Apply the Retro palette in light and dark modes.
- **Soft** · In development · not yet published<br>
  Apply the Soft palette in light and dark modes.
- **Sunset** · In development · not yet published<br>
  Apply the Sunset palette in light and dark modes.

<a name="category-experience.layout"></a>

### Interface and layout

- **Accented cards** · In development · not yet published<br>
  Mark tool cards with the active accent color.
- **Favorite shortcuts** · In development · not yet published<br>
  Show up to six available favorites with your permission.
- **Recent tools** · In development · not yet published<br>
  Show up to four available recent tools with your permission.
- **Right-hand workspace** · In development · not yet published<br>
  Move navigation to the right with a drawer on narrow screens.
- **Spacious navigation** · In development · not yet published<br>
  Increase navigation spacing for touch.
- **Side navigation** · In development · not yet published<br>
  Use compact, collapsible navigation.
- **Stacked overview** · In development · not yet published<br>
  Stack tools and shared sections below search.
- **Tab count** · In development · not yet published<br>
  Show the open tab count in the status menu.

<a name="category-experience.interaction"></a>

### Interaction

- **Offline smart search** · [task-search-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/task-search-1.2.0.devkit-plugin)<br>
  Find actions from Chinese requests when keyword matching falls short. Basic search works without the plugin.
- **Advanced terminal** · [terminal-tools-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/terminal-tools-1.2.0.devkit-plugin)<br>
  Find previous output, jump to matching lines or save the current terminal buffer.

<a name="category-support.runtime"></a>

### Runtimes and drivers

- **Serial driver (Windows x64)** · [serial-driver-win32-x64-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/serial-driver-win32-x64-1.2.0.devkit-plugin)<br>
  Enable local serial ports in the terminal and protocol lab. Match the host platform.
- **Serial driver (Linux x64)** · [serial-driver-linux-x64-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/serial-driver-linux-x64-1.2.0.devkit-plugin)<br>
  Enable local serial ports in the terminal and protocol lab. Match the host platform.
- **Serial driver (Linux ARM64)** · [serial-driver-linux-arm64-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/serial-driver-linux-arm64-1.2.0.devkit-plugin)<br>
  Enable local serial ports in the terminal and protocol lab. Match the host platform.
- **Serial driver (macOS Apple Silicon)** · [serial-driver-darwin-arm64-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/serial-driver-darwin-arm64-1.2.0.devkit-plugin)<br>
  Enable local serial ports in the terminal and protocol lab. Match the host platform.
- **Remote Node.js runtime (Windows x64)** · [ssh-node-win32-x64-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/ssh-node-win32-x64-1.2.0.devkit-plugin)<br>
  Supply a portable runtime when the SSH target lacks compatible Node.js. Choose the target platform. Skip this if Node.js is already available.
- **Remote Node.js runtime (Linux x64)** · [ssh-node-linux-x64-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/ssh-node-linux-x64-1.2.0.devkit-plugin)<br>
  Supply a portable runtime when the SSH target lacks compatible Node.js. Choose the target platform. Skip this if Node.js is already available.
- **Remote Node.js runtime (Linux ARM64)** · [ssh-node-linux-arm64-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261213-5e4afb488162/ssh-node-linux-arm64-1.2.0.devkit-plugin)<br>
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

The sample runs as local Node.js code. Run only your own or reviewed source. SDK text tools are development examples. Desktop DevKit currently accepts only compatible official packages from a signed catalog. To install an official package offline, match its filename to `devkit plugin list --json` and run `devkit plugin import "./mermaid-1.2.0.devkit-plugin"` from the download folder.

## License

See [LICENSE](LICENSE) for the DevKit terms and earlier notices. Third-party components retain their own licenses.
