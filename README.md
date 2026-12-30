# DevKit Plugins

[简体中文](README.zh-CN.md) · [Developer guide](docs/development.md) · [开发手册](docs/development.zh-CN.md) · [Downloads](https://github.com/suyh1/DevKit-Plugins/releases/tag/plugin-catalog-v3)

Build DevKit's official plugins without a desktop checkout. This repository contains the source, package builder, development examples and independent GitHub Actions workflow. The initial five packages reproduce the SHA-256 digests shipped by [DevKit](https://github.com/suyh1/DevKit) at commit [4cac55e](https://github.com/suyh1/DevKit/commit/4cac55e).

<!-- downloads -->
[What each plugin does, with inputs, results and commands](docs/plugins.md)

## Downloads by category

- **User tasks**  [Lookup](#category-task.lookup) · [Creation](#category-task.create) · [Transformation](#category-task.transform) · [Analysis](#category-task.analyze) · [Verification](#category-task.verify) · [Connectivity](#category-task.connect) · [Management](#category-task.manage) · [Execution](#category-task.run) · [Protection](#category-task.protect)
- **Experience**  [Themes](#category-experience.theme) · [Interface and layout](#category-experience.layout) · [Interaction](#category-experience.interaction)
- **Support**  [Runtimes and drivers](#category-support.runtime)

- **Use DevKit 4.0 or later** for this catalog. In **Official plugins**, check for updates. Reinstall any plugin marked incompatible from a verified source.
- To select host folders directly in the shared web interface, use DevKit 4.2.0 or later on the host and update the relevant plugin. You need full remote administrator access and permission for the action in that workspace. For a shared password, use DevKit 4.2.1 or later and enable full remote management for that password on the host. Named visitors retain their own permissions.
- **Choose individual plugins** from a category. Save the packages and [plugin-catalog-v3.json](https://github.com/suyh1/DevKit-Plugins/releases/download/catalog-v3-snapshot-6/plugin-catalog-v3.json) together. This file contains the matching signed receipts. Keep its original filename.
- **Get the whole library** in DevKit under **Official plugins → Online installation → Download all plugins**. Choose a destination and copy the entire `DevKit-Plugins` folder. It includes all platforms, category folders and the offline signatures.
- **Install offline** under **Official plugins → Offline installation → Choose folder**. Install and enable the plugin to display its entries.

For remote hosting, match the SSH target platform. Search requires API 2, tools require API 3 and workspace extensions and drivers require API 4. Choose serial drivers for the local host.

### User tasks

<a name="category-task.lookup"></a>

#### Lookup

- **Excel workbook inspector** · [excel-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/excel-1.6.0.devkit-plugin)<br>
  Inspect sheets, hidden tabs, merged cells, formulas and saved values without recalculating formulas. Compare two workbooks by address.
- **Font inspector** · [font-inspector-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/font-inspector-1.5.1.devkit-plugin)<br>
  Preview typefaces and inspect weights and glyph coverage. WOFF2 provides container details and preview. Use TTF, OTF or WOFF for full coverage.
- **JSON JMESPath Query** · [json-query-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/json-query-1.1.1.devkit-plugin)<br>
  Filter, project and sort JSON with JMESPath in a local worker.
- **Linux command reference** · [linux-manual-1.3.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261215-25f175f641a2/linux-manual-1.3.1.devkit-plugin)<br>
  Install or update and enable Knowledge base and developer docs first. Open Developer docs → Linux command reference to browse 23 offline chapters and save copies.
- **Parquet viewer** · [parquet-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/parquet-1.7.0.devkit-plugin)<br>
  Inspect schema and null counts for a selected range of rows and columns.
- **Offline SQLite viewer** · [sqlite-viewer-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/sqlite-viewer-1.6.0.devkit-plugin)<br>
  Browse tables, indexes and DDL in a local database and filter rows by keyword. No connection or writes are required.

<a name="category-task.create"></a>

#### Creation

- **Mermaid diagrams** · [mermaid-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/mermaid-1.5.1.devkit-plugin)<br>
  Render flowcharts, sequence, state and entity relationship diagrams locally.
- **Mock data and APIs** · [mock-data-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/mock-data-1.5.1.devkit-plugin)<br>
  Generate test records from examples or schemas and simulate HTTP APIs with response scenarios and datasets in the shared workspace.

<a name="category-task.transform"></a>

#### Transformation

- **Front-end code formatter** · [code-format-1.6.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/code-format-1.6.1.devkit-plugin)<br>
  Format JavaScript, JSX, TypeScript, TSX, CSS, SCSS and HTML locally with Prettier without running the code.
- **Image toolkit** · [image-tools-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/image-tools-1.6.0.devkit-plugin)<br>
  Compare compression levels, highlight changed pixels in screenshots or generate website and PWA icons. Save a re-encoded JPEG without the original metadata.
- **PDF Page Organizer** · [pdf-pages-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/pdf-pages-1.2.0.devkit-plugin)<br>
  Extract, rotate and reorder pages from one or two static PDF files. Signed, encrypted and active documents are refused.
- **Source project archives** · [project-archive-1.9.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-247727b77a0b/project-archive-1.9.1.devkit-plugin)<br>
  Preview files in approved folders, apply exclusions and package projects together or separately.
- **Offline Screenshot OCR** · [screenshot-ocr-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/screenshot-ocr-1.7.0.devkit-plugin)<br>
  Select a screen region in DevKit 3.11.0 or later for automatic offline OCR in English and Simplified Chinese. DevKit 3.12.0 adds recognition from the screenshot editor. You can also paste or import an image, review the text, and copy or save the text and screenshot.
- **SVG optimizer** · [svg-optimizer-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/svg-optimizer-1.5.1.devkit-plugin)<br>
  Remove comments, simplify paths and colors, and retain titles, IDs and the viewBox.
- **Table Value Clustering** · [table-cluster-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/table-cluster-1.2.0.devkit-plugin)<br>
  Cluster CSV or TSV values by selected rules and export only confirmed replacements.
- **XML JSON Conversion** · [xml-json-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/xml-json-1.1.1.devkit-plugin)<br>
  Convert between XML and JSON using an ordered node model or compact grouped values. DTDs are rejected.

<a name="category-task.analyze"></a>

#### Analysis

- **CSV and Parquet Join** · [file-join-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/file-join-1.2.0.devkit-plugin)<br>
  Join two local CSV or Parquet tables. Inspect columns and cardinality, filter, count or summarize numeric values and export CSV.
- **Front-end performance analysis** · [frontend-performance-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/frontend-performance-1.5.1.devkit-plugin)<br>
  Locate stack frames with source maps, analyze V8 CPU profiles and compare the size of two front-end builds. Compare Lighthouse reports.
- **Geography and coordinates** · [geography-1.7.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/geography-1.7.1.devkit-plugin)<br>
  Extract DMS coordinates with unusual symbols, flag uncertain entries, convert coordinates, calculate offsets, distances and bearings, and view GeoJSON offline.
- **Incident review** · [incident-blackbox-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/incident-blackbox-1.7.0.devkit-plugin)<br>
  Organize events, logs and snapshots, export incident reports or save them to an editable team knowledge base.
- **IPv6 Range Calculator** · [ipv6-range-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/ipv6-range-1.1.1.devkit-plugin)<br>
  Calculate IPv6 network boundaries and exact address counts without network access.
- **Java and JVM diagnostics** · [java-diagnostics-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/java-diagnostics-1.7.0.devkit-plugin)<br>
  Inspect thread contention and GC pauses, trace Maven dependencies and read manifests and resources inside JAR and WAR archives.
- **Error Pattern Comparison** · [log-patterns-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/log-patterns-1.2.0.devkit-plugin)<br>
  Compare error counts and normalized stack traces in two logs. Preserve status codes and mask common credentials.
- **Quartz Schedule Preview** · [quartz-preview-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/quartz-preview-1.1.1.devkit-plugin)<br>
  Preview six or seven field Quartz schedules in an IANA time zone, without scheduling jobs.
- **Advanced SQL analysis** · [sql-analysis-1.6.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/sql-analysis-1.6.1.devkit-plugin)<br>
  Reconstruct MyBatis queries, inspect PostgreSQL and MySQL plans, convert SQL dialects and review DDL risks without connecting to a database.
- **Jaeger Trace Viewer** · [trace-view-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/trace-view-1.2.0.devkit-plugin)<br>
  Inspect Jaeger JSON traces offline, including parallel spans, parent references and estimated self times.

<a name="category-task.verify"></a>

#### Verification

- **Fleet baselines** · [fleet-radar-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/fleet-radar-1.6.0.devkit-plugin)<br>
  Compare snapshots and baseline changes for authorized hosts.
- **GraphQL Document Check** · [graphql-check-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/graphql-check-1.1.1.devkit-plugin)<br>
  Check GraphQL syntax and validate operations against optional local SDL without sending requests.
- **OpenAPI Lint** · [openapi-check-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/openapi-check-1.1.1.devkit-plugin)<br>
  Lint a single OpenAPI 3.0 or 3.1 JSON or YAML document offline. External references are never fetched.
- **Protobuf** · [protobuf-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/protobuf-1.7.0.devkit-plugin)<br>
  Compare Protobuf fields between schema versions or use a local message definition to encode and decode JSON and Base64.
- **Protocol lab** · [protocol-lab-1.8.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/protocol-lab-1.8.0.devkit-plugin)<br>
  Test authorized network and serial connections. Desktop MQTT 3.1.1 supports TLS, exact topic subscriptions and manual publishing.
- **HTTP proxy and fault simulation** · [traffic-proxy-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/traffic-proxy-1.6.0.devkit-plugin)<br>
  Manage authorized local proxies, review traffic and rules, and save responses to an editable Mock service.
- **Local XSD Validation** · [xsd-check-1.2.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/xsd-check-1.2.0.devkit-plugin)<br>
  Compile a self-contained XSD 1.0 and validate XML locally. External references and DTDs are disabled.

<a name="category-task.connect"></a>

#### Connectivity

- **FTP and FTPS** · [file-transfer-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/file-transfer-1.6.0.devkit-plugin)<br>
  Manage FTP and FTPS transfers in the file panel. SFTP remains available separately.
- **Network relays** · [relay-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/relay-1.6.0.devkit-plugin)<br>
  Review and manage authorized forwarding jobs and gateway status.
- **VNC and RDP remote desktop** · [remote-desktop-1.7.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-53f6ae99e815/remote-desktop-1.7.1.devkit-plugin)<br>
  Open isolated VNC or web RDP sessions. Transfer text manually or download a PNG in the browser. Desktop RDP uses the system client.
- **Telnet terminal** · [telnet-1.4.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/telnet-1.4.2.devkit-plugin)<br>
  Telnet sends data in plain text. Open this terminal on a trusted network and disconnect to release the session.

<a name="category-task.manage"></a>

#### Management

- **Release requests** · [audit-release-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/audit-release-1.6.0.devkit-plugin)<br>
  Submit a versioned release request for independent approval or return and keep a record of revisions, releases and rollbacks.
- **Databases and caches** · [db-workbench-1.9.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-a0eefd8e6f83/db-workbench-1.9.0.devkit-plugin)<br>
  Browse schemas, query data and inspect caches. Writes require a separate grant and confirmation.
- **Knowledge base and developer docs** · [documents-1.8.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/documents-1.8.0.devkit-plugin)<br>
  Write, search and restore pages in two separate libraries and optionally mount the Linux manual.
- **Git workbench** · [git-1.7.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-247727b77a0b/git-1.7.1.devkit-plugin)<br>
  Inspect history and diffs, review changes and manage repositories with the granted access.
- **Batch Git remote editor** · [git-remote-batch-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-247727b77a0b/git-remote-batch-1.5.1.devkit-plugin)<br>
  Scan approved project folders, preview and change Git remote names and URLs, save rules and undo batches.
- **Todo lists** · [project-todos-1.5.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/project-todos-1.5.0.devkit-plugin)<br>
  Organize tasks, subtasks and recurring work and share lists with authorized browser users.
- **Batch File Rename** · [rename-preview-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-247727b77a0b/rename-preview-1.4.1.devkit-plugin)<br>
  Preview literal replacements and numbering from a list of names. On desktop or as a full remote administrator with rename permission, select a host folder, review changes, apply them without overwriting and undo verified results.
- **Whiteboard** · [whiteboard-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/whiteboard-1.5.1.devkit-plugin)<br>
  Annotate screenshots together and save or export the canvas.

<a name="category-task.run"></a>

#### Execution

- **Containers and Compose** · [containers-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-a0eefd8e6f83/containers-1.6.0.devkit-plugin)<br>
  Inspect container status, logs and Compose projects on authorized hosts.
- **Scheduled jobs** · [cron-jobs-1.9.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-a0eefd8e6f83/cron-jobs-1.9.0.devkit-plugin)<br>
  Manage schedules and run history. Disabling the plugin pauses scheduling. Enabling it resumes at the next scheduled time.
- **Runbooks** · [runbooks-1.6.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-53f6ae99e815/runbooks-1.6.2.devkit-plugin)<br>
  Edit scripts and parameters and review authorized runs and audit history.

<a name="category-task.protect"></a>

#### Protection

- **Environment secrets** · [env-vault-1.6.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/env-vault-1.6.1.devkit-plugin)<br>
  Manage environment variables and versions. The host retains secret protection and reveal permissions.

### Experience

<a name="category-experience.theme"></a>

#### Themes

- **Brutalist** · [theme-brutalist-1.1.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-brutalist-1.1.2.devkit-plugin)<br>
  Apply the Brutalist palette in light and dark modes.
- **Cyber terminal** · [theme-cyber-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-cyber-1.1.3.devkit-plugin)<br>
  Apply the Cyber terminal palette in light and dark modes.
- **Editorial** · [theme-editorial-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-editorial-1.1.3.devkit-plugin)<br>
  Apply the Editorial palette in light and dark modes.
- **Frosted glass** · [theme-glass-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-glass-1.1.3.devkit-plugin)<br>
  Apply the Frosted glass palette in light and dark modes.
- **Gradient** · [theme-gradient-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-gradient-1.1.3.devkit-plugin)<br>
  Apply the Gradient palette in light and dark modes.
- **Minimal** · [theme-minimal-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-minimal-1.1.3.devkit-plugin)<br>
  Apply the Minimal palette in light and dark modes.
- **Nord** · [theme-nord-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-nord-1.1.3.devkit-plugin)<br>
  Apply the Nord palette in light and dark modes.
- **Organic** · [theme-organic-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-organic-1.1.3.devkit-plugin)<br>
  Apply the Organic palette in light and dark modes.
- **Retro** · [theme-retro-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-retro-1.1.3.devkit-plugin)<br>
  Apply the Retro palette in light and dark modes.
- **Soft** · [theme-soft-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-soft-1.1.3.devkit-plugin)<br>
  Apply the Soft palette in light and dark modes.
- **Sunset** · [theme-sunset-1.1.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/theme-sunset-1.1.3.devkit-plugin)<br>
  Apply the Sunset palette in light and dark modes.

<a name="category-experience.layout"></a>

#### Interface and layout

- **Accented cards** · [ui-accent-card-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-accent-card-1.0.2.devkit-plugin)<br>
  Mark the current tool with a leading accent. Keyboard focus stays visible in both views.
- **Favorite shortcuts** · [ui-favorites-widget-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-favorites-widget-1.0.2.devkit-plugin)<br>
  Show up to six available favorites. Disabled tools stay saved. Remove the widget to revoke access.
- **Recent tools** · [ui-recent-widget-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-recent-widget-1.0.2.devkit-plugin)<br>
  Show up to four recently opened or restored tools with permission. Inputs stay private.
- **Right-hand workspace** · [ui-right-frame-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-right-frame-1.0.2.devkit-plugin)<br>
  Place the sidebar and drawer on the right. Use the keyboard to jump to the main area.
- **Spacious navigation** · [ui-roomy-navigation-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-roomy-navigation-1.0.2.devkit-plugin)<br>
  Use taller navigation and tool rows without moving or widening the sidebar.
- **Compact navigation** · [ui-side-navigation-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-side-navigation-1.0.2.devkit-plugin)<br>
  Use closer navigation rows. The frame controls the side.
- **Stacked overview** · [ui-stack-overview-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-stack-overview-1.0.2.devkit-plugin)<br>
  Stack tools above shared workspaces. Use the keyboard to jump between groups.
- **Tab count** · [ui-tab-counter-1.0.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/ui-tab-counter-1.0.2.devkit-plugin)<br>
  Show task and workspace counts in the status bar. Select the total to focus a tab.

<a name="category-experience.interaction"></a>

#### Interaction

- **Offline smart search** · [task-search-1.9.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261230-247727b77a0b/task-search-1.9.1.devkit-plugin)<br>
  Find actions from Chinese requests when keyword matching falls short. Basic search works without the plugin.
- **Advanced terminal** · [terminal-tools-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261229-584284fb4b37/terminal-tools-1.7.0.devkit-plugin)<br>
  Use Enter or Shift+Enter to find matching lines in this session. Esc closes search. Save the current buffer separately.

### Support

<a name="category-support.runtime"></a>

#### Runtimes and drivers

- **Serial driver (Windows x64)** · [serial-driver-win32-x64-1.5.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/serial-driver-win32-x64-1.5.0.devkit-plugin)<br>
  Host serial driver for Terminal and Protocol Lab. Match your OS.
- **Serial driver (Linux x64)** · [serial-driver-linux-x64-1.5.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/serial-driver-linux-x64-1.5.0.devkit-plugin)<br>
  Host serial driver for Terminal and Protocol Lab. Match your OS.
- **Serial driver (Linux ARM64)** · [serial-driver-linux-arm64-1.5.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/serial-driver-linux-arm64-1.5.0.devkit-plugin)<br>
  Host serial driver for Terminal and Protocol Lab. Match your OS.
- **Serial driver (macOS Apple Silicon)** · [serial-driver-darwin-arm64-1.5.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261228-27a895e98b03/serial-driver-darwin-arm64-1.5.0.devkit-plugin)<br>
  Host serial driver for Terminal and Protocol Lab. Match your OS.
- **Remote Node.js runtime (Windows x64)** · [ssh-node-win32-x64-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ssh-node-win32-x64-1.4.1.devkit-plugin)<br>
  Supply a portable runtime when the SSH target lacks compatible Node.js. Windows x64, Linux x64 and Linux ARM64 are supported. macOS targets need an existing Node.js installation.
- **Remote Node.js runtime (Linux x64)** · [ssh-node-linux-x64-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ssh-node-linux-x64-1.4.1.devkit-plugin)<br>
  Supply a portable runtime when the SSH target lacks compatible Node.js. Windows x64, Linux x64 and Linux ARM64 are supported. macOS targets need an existing Node.js installation.
- **Remote Node.js runtime (Linux ARM64)** · [ssh-node-linux-arm64-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ssh-node-linux-arm64-1.4.1.devkit-plugin)<br>
  Supply a portable runtime when the SSH target lacks compatible Node.js. Windows x64, Linux x64 and Linux ARM64 are supported. macOS targets need an existing Node.js installation.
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

Find the archives and unsigned build inventory `catalog-candidate.json` in `dist/`. Keep this inventory out of offline installations. To build only one plugin, run `npm run build -- mermaid`. A partial build leaves the catalog untouched.

## Develop a plugin

Start by [running a local tool and a workspace](docs/development.md#first-run). For an existing plugin, see [categories and navigation](docs/developer/classification.md), [public interfaces](docs/developer/interfaces.md), [implementation examples](docs/developer/recipes.md) and [testing and delivery](docs/developer/delivery.md).

Use `npm run verify -- --development` after a full development build. The `npm run verify` command above requires the exact release pins. Desktop DevKit accepts compatible packages from a signed catalog. For offline installation, check the filename with `devkit plugin list --json`, then run `devkit plugin import "./<filename>.devkit-plugin"` in the download directory with the actual package name.

## License

See [LICENSE](LICENSE) for the DevKit terms and earlier notices. Third-party components retain their own licenses.
