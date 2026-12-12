# Official plugin guide

Open **Official plugins** in the desktop sidebar on the host. Older versions have this entry in Preferences. Switch catalogs on this page. **Online installation** shows the official online catalog. **Offline installation** shows only verified plugins from your chosen folder. Both modes use the same cards, category filters and controls for enabling or disabling plugins.

Existing developer tools keep their original entries. Select a file or enter text in the tool, then run it after installation. The desktop command also supports disable, enable, update and uninstall.

[Downloads and compatibility](../README.md) · [简体中文](plugins.zh-CN.md)

## Browse by category

[Intelligence](#category-intelligence) · [Development](#category-development) · [Data processing](#category-data) · [Databases](#category-databases) · [Graphics and design](#category-graphics) · [Documents and collaboration](#category-collaboration) · [Networking](#category-network) · [Operations and deployment](#category-operations) · [Security and auditing](#category-security) · [Runtimes and drivers](#category-runtime)

## Install offline from a folder

1. Choose **Online installation → Download all plugins** and select a destination. Copy the entire `DevKit-Plugins` folder, including packages for every platform grouped by category and the signed catalog. For manual downloads, choose packages from the [download index](https://github.com/suyh1/DevKit-Plugins/releases/tag/plugin-catalog) and include the matching [official-plugins.json](https://github.com/suyh1/DevKit-Plugins/releases/download/plugin-catalog/official-plugins.json).
2. Open **Official plugins → Offline installation → Choose folder** on the offline computer. DevKit scans subfolders at any depth, groups verified packages by metadata and shows the highest compatible version of each plugin. You can mix files or rename folders. The latest packages include bilingual descriptions, categories and platforms in `plugin.json`.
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

<a name="category-intelligence"></a>

## Intelligence

### Offline smart search · v1.0.1

Find actions from Chinese requests when keyword matching falls short. Basic search works without the plugin.

- **Open** Overview, tool library and global search
- **Input** A request in Chinese, such as “想让手机收到电脑里的这份文件”
- **Result** Suggested tools or shared actions
- **Compatibility** Plugin API 2 · All desktop platforms
- `devkit plugin install task-search` · [task-search-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/task-search-1.0.1.devkit-plugin)

<a name="category-development"></a>

## Development

### Front-end code formatter · v1.0.1

Format JavaScript, JSX, TypeScript, TSX, CSS, SCSS and HTML locally with Prettier without running the code.

- **Open** Code and queries → Code Formatter
- **Input** Up to 200,000 characters of source code. Choose the language, two or four spaces and the JavaScript quote style.
- **Result** Formatted source ready to copy or export. Scripts and styles embedded in HTML are left unformatted.
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install code-format` · [code-format-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/code-format-1.0.1.devkit-plugin)

### Front-end performance analysis · v1.0.1

Locate stack frames with source maps, analyze V8 CPU profiles and compare the size of two front-end builds.

- **Open** Code and queries → Source Map Stacktrace, V8 CPU Profile or Webpack esbuild Stats
- **Input** Use a local source map and a stack trace, a V8 CPU profile or two webpack stats or esbuild metafiles. Large-file analysis accepts up to 128 MiB per file.
- **Result** Review source locations and excerpts, call stacks and timings, or byte changes by package or asset. Preview 500 rows for large files and export the full CSV.
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install frontend-performance` · [frontend-performance-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/frontend-performance-1.0.1.devkit-plugin)

### Git workbench · v1.0.3

Inspect history and diffs, review changes and manage repositories with the granted access.

- **Open** Git workbench
- **Input** Authorized repositories, branches and commits
- **Result** Commit graph, diff previews and operation results
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install git` · [git-1.0.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/git-1.0.3.devkit-plugin)

### Java and JVM diagnostics · v1.0.1

Inspect thread contention and GC pauses, trace Maven dependencies and read manifests and resources inside JAR and WAR archives.

- **Open** Code and queries → Java Thread Dump, JVM GC Pauses, Java Archive or Maven Dependency Tree
- **Input** Paste a thread dump, GC log or Maven dependency tree, or select a JAR, WAR or ZIP file up to 128 MiB.
- **Result** Review grouped stacks and lock owners, pause percentiles, dependency paths, manifests and duplicate resource names. Export CSV without starting a JVM.
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install java-diagnostics` · [java-diagnostics-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/java-diagnostics-1.0.1.devkit-plugin)

### Source project archives · v1.0.1

Preview files in approved folders, apply exclusions and package projects together or separately.

- **Open** Source project archives, installed on the sharing host
- **Input** Authorized local or remote directories, projects, exclusions, archive format and destination
- **Result** A file and size preview, plus ZIP or tar.gz archives for saving or authorized download
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install project-archive` · [project-archive-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/project-archive-1.0.1.devkit-plugin)

### Protobuf · v1.0.1

Compare Protobuf fields between schema versions or use a local message definition to encode and decode JSON and Base64.

- **Open** Code and queries → Protobuf Wire Compatibility
- **Input** Compare two .proto definitions. For encoding or decoding use a self-contained .proto or a Base64 FileDescriptorSet with dependencies, a full message name and JSON or Base64 data.
- **Result** Review field numbers, type changes and reserved ranges, or copy the Base64 payload or decoded JSON.
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install protobuf` · [protobuf-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/protobuf-1.0.1.devkit-plugin)

<a name="category-data"></a>

## Data processing

### Excel workbook inspector · v1.0.1

Inspect sheets, hidden tabs, merged cells, formulas and saved values without recalculating formulas.

- **Open** Excel workbook inspector
- **Input** XLSX workbook
- **Result** Formula list and CSV data for the selected sheet
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install excel` · [excel-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/excel-1.0.1.devkit-plugin)

### Geography and coordinates · v1.0.1

Extract coordinates, convert DMS and coordinate systems, calculate offsets, distances and bearings, and view GeoJSON offline.

- **Open** Geographic coordinates, coordinate conversion or GeoJSON viewer
- **Input** Coordinates, WKT, Polyline or GeoJSON
- **Result** Coordinate tables, converted geometry, maps and measurements
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install geography` · [geography-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/geography-1.0.1.devkit-plugin)

### Mock data and APIs · v1.0.1

Generate test records from examples or schemas and simulate HTTP APIs with response scenarios and datasets in the shared workspace.

- **Open** Structured data → Mock Data Generator or shared workspace → Mock service. Install on the host for shared use.
- **Input** A JSON sample or schema, field rules, seed and count (1–1,000). API routes accept request conditions, delays, response templates or datasets.
- **Result** Reproducible Chinese test data as JSON or CSV. APIs use the host’s shared port and permissions, serve matching responses and log calls. Disabling pauses published URLs and keeps routes and datasets.
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install mock-data` · [mock-data-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/mock-data-1.0.1.devkit-plugin)

### Parquet viewer · v1.0.1

Inspect schema and null counts for a selected range of rows and columns.

- **Open** Parquet viewer
- **Input** Parquet or PQ file
- **Result** Column statistics and CSV for the selected range
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install parquet` · [parquet-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/parquet-1.0.1.devkit-plugin)

<a name="category-databases"></a>

## Databases

### Databases and caches · v1.0.2

Browse schemas, query data and inspect caches. Writes require a separate grant and confirmation.

- **Open** Databases and caches
- **Input** Connection settings, queries or cache keys
- **Result** Paged query results and exports
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install db-workbench` · [db-workbench-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/db-workbench-1.0.2.devkit-plugin)

### Advanced SQL analysis · v1.0.1

Reconstruct MyBatis queries, inspect PostgreSQL plans, convert SQL dialects and review DDL risks without connecting to a database.

- **Open** Code and queries → MyBatis SQL, PostgreSQL EXPLAIN, SQL Dialect Converter or DDL Migration Impact Analyzer
- **Input** Paste MyBatis logs, EXPLAIN JSON or SQL. Include the original table definition for a more specific DDL review.
- **Result** Review reconstructed or converted SQL, an execution plan tree, a risk report or a rollback draft. Check generated statements before use.
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install sql-analysis` · [sql-analysis-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/sql-analysis-1.0.1.devkit-plugin)

### Offline SQLite viewer · v1.0.1

Browse tables, indexes and DDL in a local database and filter rows by keyword. No connection or writes are required.

- **Open** SQLite browser
- **Input** SQLite 3 database file
- **Result** Schema report, paged rows and CSV
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install sqlite-viewer` · [sqlite-viewer-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/sqlite-viewer-1.0.1.devkit-plugin)

<a name="category-graphics"></a>

## Graphics and design

### Font inspector · v1.0.1

Preview typefaces and inspect weights and glyph coverage. WOFF2 provides container details and preview. Use TTF, OTF or WOFF for full coverage.

- **Open** Font inspector
- **Input** TTF, OTF, TTC, WOFF or WOFF2
- **Result** Multi-size preview and metadata table
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install font-inspector` · [font-inspector-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/font-inspector-1.0.1.devkit-plugin)

### Image toolkit · v1.0.1

Compare compression levels, highlight changed pixels in screenshots or generate website and PWA icons.

- **Open** Image compression, screenshot diff or site icons
- **Input** One image or two equal-size screenshots
- **Result** Compressed images, a heatmap or a ZIP containing PNGs, ICO, a manifest and sample links
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install image-tools` · [image-tools-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/image-tools-1.0.1.devkit-plugin)

### Mermaid diagrams · v1.0.1

Render flowcharts, sequence, state and entity relationship diagrams locally.

- **Open** Mermaid diagrams
- **Input** Mermaid source or an .mmd file
- **Result** Diagram preview and SVG
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install mermaid` · [mermaid-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/mermaid-1.0.1.devkit-plugin)

### SVG optimizer · v1.0.1

Remove comments, simplify paths and colors, and retain titles, IDs and the viewBox.

- **Open** SVG optimizer
- **Input** SVG source
- **Result** Before and after previews and optimized SVG
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install svg-optimizer` · [svg-optimizer-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/svg-optimizer-1.0.1.devkit-plugin)

<a name="category-collaboration"></a>

## Documents and collaboration

### Knowledge base and developer docs · v1.0.3

Write, search and restore pages in two separate libraries and optionally mount the Linux manual.

- **Open** Knowledge base / Developer docs
- **Input** Markdown, attachments, project links or revisions
- **Result** Articles, folders and revision history shared by permission
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install documents` · [documents-1.0.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/documents-1.0.3.devkit-plugin)

### Linux command reference · v1.0.1

Browse Linux commands and examples offline in 23 Chinese chapters. Edit your own copy of a chapter.

- **Open** Developer documentation → Linux commands, installed on the documentation host
- **Input** A command, a usage example or a Chinese keyword
- **Result** Read-only chapters open at the matching passage. Disabling the plugin keeps user documents and copies.
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install linux-manual` · [linux-manual-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/linux-manual-1.0.1.devkit-plugin)

### Todo lists · v1.0.1

Organize tasks, subtasks and recurring work and share lists with authorized browser users.

- **Open** Todo lists on the sharing host
- **Input** Task text, list files and completion status
- **Result** Editable lists with archiving and export
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install project-todos` · [project-todos-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/project-todos-1.0.1.devkit-plugin)

### Whiteboard · v1.0.2

Annotate screenshots together and save or export the canvas.

- **Open** Whiteboard
- **Input** Screenshots, text and marks
- **Result** Shared canvas and exported image
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install whiteboard` · [whiteboard-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/whiteboard-1.0.2.devkit-plugin)

<a name="category-network"></a>

## Networking

### FTP and FTPS · v1.0.1

Manage FTP and FTPS transfers in the file panel. SFTP remains available separately.

- **Open** Hosts → FTP / FTPS
- **Input** Host, certificate settings and files
- **Result** Directory listings and transfer results
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install file-transfer` · [file-transfer-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/file-transfer-1.0.1.devkit-plugin)

### Protocol lab · v1.0.2

Review messages in authorized test sessions. Serial connections also require the serial driver.

- **Open** Protocol lab
- **Input** Connection settings and test messages
- **Result** Connection status and message history
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install protocol-lab` · [protocol-lab-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/protocol-lab-1.0.2.devkit-plugin)

### Network relays · v1.0.2

Review and manage authorized forwarding jobs and gateway status.

- **Open** Network relays
- **Input** Authorized hosts and forwarding settings
- **Result** Job status, connection history and stop results
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install relay` · [relay-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/relay-1.0.2.devkit-plugin)

### VNC and RDP remote desktop · v1.0.2

Use VNC or browser remote desktops in isolated sessions. Desktop RDP uses the system client.

- **Open** Hosts → Remote desktop
- **Input** A VNC or RDP connection from the host list
- **Result** Separate sessions and connection status
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install remote-desktop` · [remote-desktop-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/remote-desktop-1.0.2.devkit-plugin)

### Telnet terminal · v1.0.1

Open a separate Telnet terminal from the host list and release it on disconnect.

- **Open** Hosts → Telnet
- **Input** A saved Telnet connection
- **Result** Terminal output and connection state
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install telnet` · [telnet-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/telnet-1.0.1.devkit-plugin)

### HTTP proxy and fault simulation · v1.0.2

Manage an authorized local debugging proxy and review traffic and simulation rules.

- **Open** HTTP proxy and fault simulation
- **Input** Proxy settings and test rules
- **Result** Session history, rule status and HAR exports
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install traffic-proxy` · [traffic-proxy-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/traffic-proxy-1.0.2.devkit-plugin)

<a name="category-operations"></a>

## Operations and deployment

### Release requests · v1.0.2

Record release requests, approvals, execution status and rollback details.

- **Open** Release requests
- **Input** Release details and rollback plan
- **Result** Release record and approval history
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install audit-release` · [audit-release-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/audit-release-1.0.2.devkit-plugin)

### Containers and Compose · v1.0.2

Inspect container status, logs and Compose projects on authorized hosts.

- **Open** Containers and Compose
- **Input** Host, container or Compose file
- **Result** Runtime state, logs and control results
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install containers` · [containers-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/containers-1.0.2.devkit-plugin)

### Scheduled jobs · v1.0.2

Manage schedules and run history. Disabling the plugin pauses scheduling. Enabling it resumes at the next scheduled time.

- **Open** Scheduled jobs
- **Input** Job, time zone and schedule
- **Result** Next run and job logs
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install cron-jobs` · [cron-jobs-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/cron-jobs-1.0.2.devkit-plugin)

### Incident review · v1.0.2

Organize events, logs and snapshots and export incident reports.

- **Open** Incident review
- **Input** Incident time and related logs
- **Result** Event timeline and report
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install incident-blackbox` · [incident-blackbox-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/incident-blackbox-1.0.2.devkit-plugin)

### Runbooks · v1.0.2

Edit scripts and parameters and review authorized runs and audit history.

- **Open** Runbooks
- **Input** Script, parameters and target host
- **Result** Run output, cancellation status and history
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install runbooks` · [runbooks-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/runbooks-1.0.2.devkit-plugin)

### Advanced terminal · v1.0.2

Find previous output, jump to matching lines or save the current terminal buffer.

- **Open** Hosts → Terminal → Advanced terminal
- **Input** Current terminal scrollback and search text
- **Result** Located lines and text ready to save
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install terminal-tools` · [terminal-tools-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/terminal-tools-1.0.2.devkit-plugin)

<a name="category-security"></a>

## Security and auditing

### Environment secrets · v1.0.2

Manage environment variables and versions. The host retains secret protection and reveal permissions.

- **Open** Environment secrets
- **Input** Environment, variables and version
- **Result** Masked lists and details subject to access rights
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install env-vault` · [env-vault-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/env-vault-1.0.2.devkit-plugin)

### Fleet baselines · v1.0.2

Compare snapshots and baseline changes for authorized hosts.

- **Open** Fleet baselines
- **Input** Host list and baseline snapshots
- **Result** Changes and exported reports
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install fleet-radar` · [fleet-radar-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/fleet-radar-1.0.2.devkit-plugin)

<a name="category-runtime"></a>

## Runtimes and drivers

### Serial driver · v1.0.1

Enable local serial ports in the terminal and protocol lab. Match the host platform.

- **Open** Hosts / Protocol lab → Serial
- **Input** Serial device and port settings
- **Result** Device list, serial sessions and message history
- **Compatibility** Plugin API 4 · Match the local host
- Windows x64 · `devkit plugin install serial-driver-win32-x64` · [serial-driver-win32-x64-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/serial-driver-win32-x64-1.0.1.devkit-plugin)
- Linux x64 · `devkit plugin install serial-driver-linux-x64` · [serial-driver-linux-x64-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/serial-driver-linux-x64-1.0.1.devkit-plugin)
- Linux ARM64 · `devkit plugin install serial-driver-linux-arm64` · [serial-driver-linux-arm64-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/serial-driver-linux-arm64-1.0.1.devkit-plugin)
- macOS Apple Silicon · `devkit plugin install serial-driver-darwin-arm64` · [serial-driver-darwin-arm64-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/serial-driver-darwin-arm64-1.0.1.devkit-plugin)

### Remote Node.js runtime · v1.0.1

Supply a portable runtime when the SSH target lacks compatible Node.js. Choose the target platform. Skip this if Node.js is already available.

- **Open** Remote hosts → Remote hosting
- **Input** SSH target and hosting settings
- **Result** Node.js 24 runtime for the managed service
- **Compatibility** Plugin API 1 · Match the remote target
- Windows x64 · `devkit plugin install ssh-node-win32-x64` · [ssh-node-win32-x64-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-win32-x64-1.0.1.devkit-plugin)
- Linux x64 · `devkit plugin install ssh-node-linux-x64` · [ssh-node-linux-x64-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-linux-x64-1.0.1.devkit-plugin)
- Linux ARM64 · `devkit plugin install ssh-node-linux-arm64` · [ssh-node-linux-arm64-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/ssh-node-linux-arm64-1.0.1.devkit-plugin)
