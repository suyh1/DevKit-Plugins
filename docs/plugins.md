# Official plugin guide

Open **Official plugins** in the desktop sidebar on the host. Switch catalogs on this page. **Online installation** shows the official online catalog. **Offline installation** shows only verified plugins from your chosen folder. Both modes use the same cards, category filters and controls for enabling or disabling plugins.

Install and enable a plugin to display its tools, workspaces or extra features. Disabling or uninstalling a plugin hides its entries. Shared visitors also need permission for the corresponding workspace. The desktop command supports disable, enable, update and uninstall.

[Downloads and compatibility](../README.md) · [简体中文](plugins.zh-CN.md)

## Browse by category

- **User tasks**  [Lookup](#category-task.lookup) · [Creation](#category-task.create) · [Transformation](#category-task.transform) · [Analysis](#category-task.analyze) · [Verification](#category-task.verify) · [Connectivity](#category-task.connect) · [Management](#category-task.manage) · [Execution](#category-task.run) · [Protection](#category-task.protect)
- **Experience**  [Themes](#category-experience.theme) · [Interface and layout](#category-experience.layout) · [Interaction](#category-experience.interaction)
- **Support**  [Runtimes and drivers](#category-support.runtime)

## Install offline from a folder

1. Choose **Online installation → Download all plugins** and select a destination. Copy the entire `DevKit-Plugins` folder, including packages for every platform grouped by category and the signed catalog. For manual downloads, choose packages from the [download index](https://github.com/suyh1/DevKit-Plugins/releases/tag/plugin-catalog-v2) and include the matching [official-plugins.json](https://github.com/suyh1/DevKit-Plugins/releases/download/plugin-catalog-v2/official-plugins.json).
2. Open **Official plugins → Offline installation → Choose folder** on the offline computer. DevKit scans subfolders at any depth, groups verified packages by metadata and shows the highest compatible version of each plugin. You can mix files or rename folders. The latest packages include bilingual descriptions, categories and platforms in `plugin.json`.
3. Install one package or select several to install together. Installation stays offline and leaves the original files intact. After adding files, select **Rescan**.

### Offline commands

| Action | Command |
| --- | --- |
| Use the plugins folder in the current directory | `devkit plugin folder "./plugins"` |
| List offline packages and verification results | `devkit plugin offline` |
| Show the same results as JSON | `devkit plugin offline --json` |
| Install or update Excel from this folder only | `devkit plugin install excel --offline` |
| Forget the folder and keep the files and installed plugins | `devkit plugin folder --clear` |

## User tasks

<a name="category-task.lookup"></a>

### Lookup

#### Excel workbook inspector · v1.4.3

Inspect sheets, hidden tabs, merged cells, formulas and saved values without recalculating formulas. Compare two workbooks by address.

- **Open** Excel workbook inspector
- **Input** XLSX workbook
- **Result** Formula list and CSV data for the selected sheet
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install excel` · [excel-1.4.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/excel-1.4.3.devkit-plugin)

#### Font inspector · v1.4.2

Preview typefaces and inspect weights and glyph coverage. WOFF2 provides container details and preview. Use TTF, OTF or WOFF for full coverage.

- **Open** Font inspector
- **Input** TTF, OTF, TTC, WOFF or WOFF2
- **Result** Multi-size preview and metadata table
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install font-inspector` · [font-inspector-1.4.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/font-inspector-1.4.2.devkit-plugin)

#### JSON JMESPath Query · v1.0.3

Filter, project and sort JSON with JMESPath in a local worker.

- **Open** JSON JMESPath Query
- **Input** Local text or file
- **Result** Reviewable results
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install json-query` · [json-query-1.0.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/json-query-1.0.3.devkit-plugin)

#### Linux command reference · v1.3.1

Install or update and enable Knowledge base and developer docs first. Open Developer docs → Linux command reference to browse 23 offline chapters and save copies.

- **Open** Enable Knowledge base and developer docs on the host first, then open Developer docs → Linux command reference
- **Input** A command, a usage example or a Chinese keyword
- **Result** Read-only chapters open at the matching passage. Disabling the plugin keeps user documents and copies.
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install linux-manual` · [linux-manual-1.3.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261215-25f175f641a2/linux-manual-1.3.1.devkit-plugin)

#### Parquet viewer · v1.5.1

Inspect schema and null counts for a selected range of rows and columns.

- **Open** Parquet viewer
- **Input** Parquet or PQ file
- **Result** Column statistics and CSV for the selected range
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install parquet` · [parquet-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/parquet-1.5.1.devkit-plugin)

#### Offline SQLite viewer · v1.4.2

Browse tables, indexes and DDL in a local database and filter rows by keyword. No connection or writes are required.

- **Open** SQLite browser
- **Input** SQLite 3 database file
- **Result** Schema report, paged rows and CSV
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install sqlite-viewer` · [sqlite-viewer-1.4.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/sqlite-viewer-1.4.2.devkit-plugin)

<a name="category-task.create"></a>

### Creation

#### Mermaid diagrams · v1.4.2

Render flowcharts, sequence, state and entity relationship diagrams locally.

- **Open** Mermaid diagrams
- **Input** Mermaid source or an .mmd file
- **Result** Diagram preview and SVG
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install mermaid` · [mermaid-1.4.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/mermaid-1.4.2.devkit-plugin)

#### Mock data and APIs · v1.4.2

Generate test records from examples or schemas and simulate HTTP APIs with response scenarios and datasets in the shared workspace.

- **Open** Structured data → Mock Data Generator or shared workspace → Mock service. Install on the host for shared use.
- **Input** A JSON sample or schema, field rules, seed and count (1–1,000). API routes accept request conditions, delays, response templates or datasets.
- **Result** Reproducible Chinese test data as JSON or CSV. APIs use the host’s shared port and permissions, serve matching responses and log calls. Disabling pauses published URLs and keeps routes and datasets.
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install mock-data` · [mock-data-1.4.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/mock-data-1.4.2.devkit-plugin)

<a name="category-task.transform"></a>

### Transformation

#### Front-end code formatter · v1.5.1

Format JavaScript, JSX, TypeScript, TSX, CSS, SCSS and HTML locally with Prettier without running the code.

- **Open** Code and queries → Code Formatter
- **Input** Up to 200,000 characters of source code. Choose the language, two or four spaces and the JavaScript quote style.
- **Result** Formatted source ready to copy or export. Scripts and styles embedded in HTML are left unformatted.
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install code-format` · [code-format-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/code-format-1.5.1.devkit-plugin)

#### Image toolkit · v1.4.2

Compare compression levels, highlight changed pixels in screenshots or generate website and PWA icons. Save a re-encoded JPEG without the original metadata.

- **Open** Image compression, screenshot diff or site icons
- **Input** One image or two equal-size screenshots
- **Result** Compressed images, a heatmap or a ZIP containing PNGs, ICO, a manifest and sample links
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install image-tools` · [image-tools-1.4.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/image-tools-1.4.2.devkit-plugin)

#### PDF Page Organizer · v1.0.3

Extract, rotate and reorder pages from one or two static PDF files. Signed, encrypted and active documents are refused.

- **Open** PDF Page Organizer
- **Input** Local text or file
- **Result** Reviewable results
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install pdf-pages` · [pdf-pages-1.0.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/pdf-pages-1.0.3.devkit-plugin)

#### Source project archives · v1.6.0

Preview files in approved folders, apply exclusions and package projects together or separately.

- **Open** Source project archives, installed on the sharing host
- **Input** Authorized local or remote directories, projects, exclusions, archive format and destination
- **Result** A file and size preview, plus ZIP or tar.gz archives for saving or authorized download
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install project-archive` · [project-archive-1.6.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-1acd303d2832/project-archive-1.6.0.devkit-plugin)

#### Offline Screenshot OCR · v1.5.2

Select a screen region in DevKit 3.11.0 or later for automatic offline OCR in English and Simplified Chinese. DevKit 3.12.0 adds recognition from the screenshot editor. You can also paste or import an image, review the text, and copy or save the text and screenshot.

- **Open** Offline Screenshot OCR
- **Input** Local text or file
- **Result** Reviewable results
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install screenshot-ocr` · [screenshot-ocr-1.5.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/screenshot-ocr-1.5.2.devkit-plugin)

#### SVG optimizer · v1.4.2

Remove comments, simplify paths and colors, and retain titles, IDs and the viewBox.

- **Open** SVG optimizer
- **Input** SVG source
- **Result** Before and after previews and optimized SVG
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install svg-optimizer` · [svg-optimizer-1.4.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/svg-optimizer-1.4.2.devkit-plugin)

#### Table Value Clustering · v1.0.3

Cluster CSV or TSV values by selected rules and export only confirmed replacements.

- **Open** Table Value Clustering
- **Input** Local text or file
- **Result** Reviewable results
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install table-cluster` · [table-cluster-1.0.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/table-cluster-1.0.3.devkit-plugin)

#### XML JSON Conversion · v1.0.3

Convert between XML and JSON using an ordered node model or compact grouped values. DTDs are rejected.

- **Open** XML JSON Conversion
- **Input** Local text or file
- **Result** Reviewable results
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install xml-json` · [xml-json-1.0.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/xml-json-1.0.3.devkit-plugin)

<a name="category-task.analyze"></a>

### Analysis

#### CSV and Parquet Join · v1.0.3

Join two local CSV or Parquet tables. Inspect columns and cardinality, filter, count or summarize numeric values and export CSV.

- **Open** CSV and Parquet Join
- **Input** Local text or file
- **Result** Reviewable results
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install file-join` · [file-join-1.0.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/file-join-1.0.3.devkit-plugin)

#### Front-end performance analysis · v1.4.2

Locate stack frames with source maps, analyze V8 CPU profiles and compare the size of two front-end builds. Compare Lighthouse reports.

- **Open** Code and queries → Source Map Stacktrace, V8 CPU Profile or Webpack esbuild Stats
- **Input** Use a local source map and a stack trace, a V8 CPU profile or two webpack stats or esbuild metafiles. Large-file analysis accepts up to 128 MiB per file.
- **Result** Review source locations and excerpts, call stacks and timings, or byte changes by package or asset. Preview 500 rows for large files and export the full CSV.
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install frontend-performance` · [frontend-performance-1.4.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/frontend-performance-1.4.2.devkit-plugin)

#### Geography and coordinates · v1.6.1

Extract DMS coordinates with unusual symbols, flag uncertain entries, convert coordinates, calculate offsets, distances and bearings, and view GeoJSON offline.

- **Open** Geographic coordinates, coordinate conversion or GeoJSON viewer
- **Input** Coordinates, WKT, Polyline or GeoJSON
- **Result** Coordinate tables, converted geometry, maps and measurements
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install geography` · [geography-1.6.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-06ba54106d22/geography-1.6.1.devkit-plugin)

#### Incident review · v1.5.1

Organize events, logs and snapshots, export incident reports or save them to an editable team knowledge base.

- **Open** Incident review
- **Input** Incident time and related logs
- **Result** Event timeline and report
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install incident-blackbox` · [incident-blackbox-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/incident-blackbox-1.5.1.devkit-plugin)

#### IPv6 Range Calculator · v1.0.3

Calculate IPv6 network boundaries and exact address counts without network access.

- **Open** IPv6 Range Calculator
- **Input** Local text or file
- **Result** Reviewable results
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install ipv6-range` · [ipv6-range-1.0.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/ipv6-range-1.0.3.devkit-plugin)

#### Java and JVM diagnostics · v1.5.1

Inspect thread contention and GC pauses, trace Maven dependencies and read manifests and resources inside JAR and WAR archives.

- **Open** Code and queries → Java Thread Dump, JVM GC Pauses, Java Archive or Maven Dependency Tree
- **Input** Paste a thread dump, GC log or Maven dependency tree, or select a JAR, WAR or ZIP file up to 128 MiB.
- **Result** Review grouped stacks and lock owners, pause percentiles, dependency paths, manifests and duplicate resource names. Export CSV without starting a JVM.
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install java-diagnostics` · [java-diagnostics-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/java-diagnostics-1.5.1.devkit-plugin)

#### Error Pattern Comparison · v1.0.3

Compare error counts and normalized stack traces in two logs. Preserve status codes and mask common credentials.

- **Open** Error Pattern Comparison
- **Input** Local text or file
- **Result** Reviewable results
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install log-patterns` · [log-patterns-1.0.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/log-patterns-1.0.3.devkit-plugin)

#### Quartz Schedule Preview · v1.0.3

Preview six or seven field Quartz schedules in an IANA time zone, without scheduling jobs.

- **Open** Quartz Schedule Preview
- **Input** Local text or file
- **Result** Reviewable results
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install quartz-preview` · [quartz-preview-1.0.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/quartz-preview-1.0.3.devkit-plugin)

#### Advanced SQL analysis · v1.5.2

Reconstruct MyBatis queries, inspect PostgreSQL and MySQL plans, convert SQL dialects and review DDL risks without connecting to a database.

- **Open** Code and queries → MyBatis SQL, PostgreSQL EXPLAIN, SQL Dialect Converter or DDL Migration Impact Analyzer
- **Input** Paste MyBatis logs, EXPLAIN JSON or SQL. Include the original table definition for a more specific DDL review.
- **Result** Review reconstructed or converted SQL, an execution plan tree, a risk report or a rollback draft. Check generated statements before use.
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install sql-analysis` · [sql-analysis-1.5.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/sql-analysis-1.5.2.devkit-plugin)

#### Jaeger Trace Viewer · v1.0.3

Inspect Jaeger JSON traces offline, including parallel spans, parent references and estimated self times.

- **Open** Jaeger Trace Viewer
- **Input** Local text or file
- **Result** Reviewable results
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install trace-view` · [trace-view-1.0.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/trace-view-1.0.3.devkit-plugin)

<a name="category-task.verify"></a>

### Verification

#### Fleet baselines · v1.4.3

Compare snapshots and baseline changes for authorized hosts.

- **Open** Fleet baselines
- **Input** Host list and baseline snapshots
- **Result** Changes and exported reports
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install fleet-radar` · [fleet-radar-1.4.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/fleet-radar-1.4.3.devkit-plugin)

#### GraphQL Document Check · v1.0.3

Check GraphQL syntax and validate operations against optional local SDL without sending requests.

- **Open** GraphQL Document Check
- **Input** Local text or file
- **Result** Reviewable results
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install graphql-check` · [graphql-check-1.0.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/graphql-check-1.0.3.devkit-plugin)

#### OpenAPI Lint · v1.0.3

Lint a single OpenAPI 3.0 or 3.1 JSON or YAML document offline. External references are never fetched.

- **Open** OpenAPI Lint
- **Input** Local text or file
- **Result** Reviewable results
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install openapi-check` · [openapi-check-1.0.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/openapi-check-1.0.3.devkit-plugin)

#### Protobuf · v1.5.1

Compare Protobuf fields between schema versions or use a local message definition to encode and decode JSON and Base64.

- **Open** Code and queries → Protobuf Wire Compatibility
- **Input** Compare two .proto definitions. For encoding or decoding use a self-contained .proto or a Base64 FileDescriptorSet with dependencies, a full message name and JSON or Base64 data.
- **Result** Review field numbers, type changes and reserved ranges, or copy the Base64 payload or decoded JSON.
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install protobuf` · [protobuf-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/protobuf-1.5.1.devkit-plugin)

#### Protocol lab · v1.6.2

Test authorized network and serial connections. Desktop MQTT 3.1.1 supports TLS, exact topic subscriptions and manual publishing.

- **Open** Protocol lab
- **Input** Connection settings and test messages
- **Result** Connection status and message history
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install protocol-lab` · [protocol-lab-1.6.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/protocol-lab-1.6.2.devkit-plugin)

#### HTTP proxy and fault simulation · v1.4.3

Manage authorized local proxies, review traffic and rules, and save responses to an editable Mock service.

- **Open** HTTP proxy and fault simulation
- **Input** Proxy settings and test rules
- **Result** Session history, rule status and HAR exports
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install traffic-proxy` · [traffic-proxy-1.4.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/traffic-proxy-1.4.3.devkit-plugin)

#### Local XSD Validation · v1.0.3

Compile a self-contained XSD 1.0 and validate XML locally. External references and DTDs are disabled.

- **Open** Local XSD Validation
- **Input** Local text or file
- **Result** Reviewable results
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install xsd-check` · [xsd-check-1.0.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/xsd-check-1.0.3.devkit-plugin)

<a name="category-task.connect"></a>

### Connectivity

#### FTP and FTPS · v1.5.0

Manage FTP and FTPS transfers in the file panel. SFTP remains available separately.

- **Open** Hosts → FTP / FTPS
- **Input** Host, certificate settings and files
- **Result** Directory listings and transfer results
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install file-transfer` · [file-transfer-1.5.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-1acd303d2832/file-transfer-1.5.0.devkit-plugin)

#### Network relays · v1.5.1

Review and manage authorized forwarding jobs and gateway status.

- **Open** Network relays
- **Input** Authorized hosts and forwarding settings
- **Result** Job status, connection history and stop results
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install relay` · [relay-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/relay-1.5.1.devkit-plugin)

#### VNC and RDP remote desktop · v1.5.1

Use VNC or browser remote desktops in isolated sessions. Desktop RDP uses the system client.

- **Open** Hosts → Remote desktop
- **Input** A VNC or RDP connection from the host list
- **Result** Separate sessions and connection status
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install remote-desktop` · [remote-desktop-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/remote-desktop-1.5.1.devkit-plugin)

#### Telnet terminal · v1.4.1

Telnet sends data in plain text. Open this terminal on a trusted network and disconnect to release the session.

- **Open** Hosts → Telnet
- **Input** A saved Telnet connection
- **Result** Terminal output and connection state
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install telnet` · [telnet-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/telnet-1.4.1.devkit-plugin)

<a name="category-task.manage"></a>

### Management

#### Release requests · v1.4.2

Submit a versioned release request for independent approval or return and keep a record of revisions, releases and rollbacks.

- **Open** Release requests
- **Input** Release details and rollback plan
- **Result** Release record and approval history
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install audit-release` · [audit-release-1.4.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/audit-release-1.4.2.devkit-plugin)

#### Databases and caches · v1.6.2

Browse schemas, query data and inspect caches. Writes require a separate grant and confirmation.

- **Open** Databases and caches
- **Input** Connection settings, queries or cache keys
- **Result** Paged query results and exports
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install db-workbench` · [db-workbench-1.6.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/db-workbench-1.6.2.devkit-plugin)

#### Knowledge base and developer docs · v1.7.1

Write, search and restore pages in two separate libraries and optionally mount the Linux manual.

- **Open** Knowledge base / Developer docs
- **Input** Markdown, attachments, project links or revisions
- **Result** Articles, folders and revision history shared by permission
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install documents` · [documents-1.7.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/documents-1.7.1.devkit-plugin)

#### Git workbench · v1.5.1

Inspect history and diffs, review changes and manage repositories with the granted access.

- **Open** Git workbench
- **Input** Authorized repositories, branches and commits
- **Result** Commit graph, diff previews and operation results
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install git` · [git-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/git-1.5.1.devkit-plugin)

#### Batch Git remote editor · v1.3.1

Scan approved project folders, preview and change Git remote names and URLs, save rules and undo batches.

- **Open** Shared workspaces → Batch Git remote editor
- **Input** Host folder, remote rename or URL mapping
- **Result** Per-remote previews, results and undo history
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install git-remote-batch` · [git-remote-batch-1.3.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/git-remote-batch-1.3.1.devkit-plugin)

#### Todo lists · v1.4.3

Organize tasks, subtasks and recurring work and share lists with authorized browser users.

- **Open** Todo lists on the sharing host
- **Input** Task text, list files and completion status
- **Result** Editable lists with archiving and export
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install project-todos` · [project-todos-1.4.3.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/project-todos-1.4.3.devkit-plugin)

#### Batch File Rename · v1.1.1

Preview literal replacements and numbering from a list of names. On desktop, select a local folder, review changes, apply them without overwriting and undo verified results.

- **Open** Batch Rename Preview or Batch rename local files (desktop)
- **Input** One name per line or a single directory selected on desktop
- **Result** Preview, conflicts and local operation receipts
- **Compatibility** Plugin API 3 · All desktop platforms
- `devkit plugin install rename-preview` · [rename-preview-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/rename-preview-1.1.1.devkit-plugin)

#### Whiteboard · v1.4.4

Annotate screenshots together and save or export the canvas.

- **Open** Whiteboard
- **Input** Screenshots, text and marks
- **Result** Shared canvas and exported image
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install whiteboard` · [whiteboard-1.4.4.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/whiteboard-1.4.4.devkit-plugin)

<a name="category-task.run"></a>

### Execution

#### Containers and Compose · v1.4.2

Inspect container status, logs and Compose projects on authorized hosts.

- **Open** Containers and Compose
- **Input** Host, container or Compose file
- **Result** Runtime state, logs and control results
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install containers` · [containers-1.4.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/containers-1.4.2.devkit-plugin)

#### Scheduled jobs · v1.6.1

Manage schedules and run history. Disabling the plugin pauses scheduling. Enabling it resumes at the next scheduled time.

- **Open** Scheduled jobs
- **Input** Job, time zone and schedule
- **Result** Next run and job logs
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install cron-jobs` · [cron-jobs-1.6.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/cron-jobs-1.6.1.devkit-plugin)

#### Runbooks · v1.5.1

Edit scripts and parameters and review authorized runs and audit history.

- **Open** Runbooks
- **Input** Script, parameters and target host
- **Result** Run output, cancellation status and history
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install runbooks` · [runbooks-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/runbooks-1.5.1.devkit-plugin)

<a name="category-task.protect"></a>

### Protection

#### Environment secrets · v1.5.1

Manage environment variables and versions. The host retains secret protection and reveal permissions.

- **Open** Environment secrets
- **Input** Environment, variables and version
- **Result** Masked lists and details subject to access rights
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install env-vault` · [env-vault-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/env-vault-1.5.1.devkit-plugin)

## Experience

<a name="category-experience.theme"></a>

### Themes

#### Brutalist · v1.1.1

Apply the Brutalist palette in light and dark modes.

- **Open** Preferences → Appearance
- **Input** Install and select 新野兽派 on this device.
- **Result** Apply the Brutalist palette in light and dark modes.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install theme-brutalist` · [theme-brutalist-1.1.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/theme-brutalist-1.1.1.devkit-plugin)

#### Cyber terminal · v1.1.2

Apply the Cyber terminal palette in light and dark modes.

- **Open** Preferences → Appearance
- **Input** Install and select 赛博终端 on this device.
- **Result** Apply the Cyber terminal palette in light and dark modes.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install theme-cyber` · [theme-cyber-1.1.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/theme-cyber-1.1.2.devkit-plugin)

#### Editorial · v1.1.2

Apply the Editorial palette in light and dark modes.

- **Open** Preferences → Appearance
- **Input** Install and select 编辑杂志 on this device.
- **Result** Apply the Editorial palette in light and dark modes.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install theme-editorial` · [theme-editorial-1.1.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/theme-editorial-1.1.2.devkit-plugin)

#### Frosted glass · v1.1.2

Apply the Frosted glass palette in light and dark modes.

- **Open** Preferences → Appearance
- **Input** Install and select macOS 毛玻璃 on this device.
- **Result** Apply the Frosted glass palette in light and dark modes.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install theme-glass` · [theme-glass-1.1.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/theme-glass-1.1.2.devkit-plugin)

#### Gradient · v1.1.2

Apply the Gradient palette in light and dark modes.

- **Open** Preferences → Appearance
- **Input** Install and select 现代渐变 on this device.
- **Result** Apply the Gradient palette in light and dark modes.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install theme-gradient` · [theme-gradient-1.1.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/theme-gradient-1.1.2.devkit-plugin)

#### Minimal · v1.1.2

Apply the Minimal palette in light and dark modes.

- **Open** Preferences → Appearance
- **Input** Install and select 极简扁平 on this device.
- **Result** Apply the Minimal palette in light and dark modes.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install theme-minimal` · [theme-minimal-1.1.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/theme-minimal-1.1.2.devkit-plugin)

#### Nord · v1.1.2

Apply the Nord palette in light and dark modes.

- **Open** Preferences → Appearance
- **Input** Install and select 北欧极光 on this device.
- **Result** Apply the Nord palette in light and dark modes.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install theme-nord` · [theme-nord-1.1.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/theme-nord-1.1.2.devkit-plugin)

#### Organic · v1.1.2

Apply the Organic palette in light and dark modes.

- **Open** Preferences → Appearance
- **Input** Install and select 自然有机 on this device.
- **Result** Apply the Organic palette in light and dark modes.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install theme-organic` · [theme-organic-1.1.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/theme-organic-1.1.2.devkit-plugin)

#### Retro · v1.1.2

Apply the Retro palette in light and dark modes.

- **Open** Preferences → Appearance
- **Input** Install and select 复古怀旧 on this device.
- **Result** Apply the Retro palette in light and dark modes.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install theme-retro` · [theme-retro-1.1.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/theme-retro-1.1.2.devkit-plugin)

#### Soft · v1.1.2

Apply the Soft palette in light and dark modes.

- **Open** Preferences → Appearance
- **Input** Install and select 柔和界面 on this device.
- **Result** Apply the Soft palette in light and dark modes.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install theme-soft` · [theme-soft-1.1.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/theme-soft-1.1.2.devkit-plugin)

#### Sunset · v1.1.2

Apply the Sunset palette in light and dark modes.

- **Open** Preferences → Appearance
- **Input** Install and select 落日余晖 on this device.
- **Result** Apply the Sunset palette in light and dark modes.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install theme-sunset` · [theme-sunset-1.1.2.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/theme-sunset-1.1.2.devkit-plugin)

<a name="category-experience.layout"></a>

### Interface and layout

#### Accented cards · v1.0.1

Highlight the leading edge of tool cards while keeping keyboard focus visible in both views.

- **Open** Preferences → Appearance
- **Input** Install and select Accented cards on this device.
- **Result** Highlight the leading edge of tool cards while keeping keyboard focus visible in both views.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install ui-accent-card` · [ui-accent-card-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ui-accent-card-1.0.1.devkit-plugin)

#### Favorite shortcuts · v1.0.1

Show up to six available favorites with permission. Disabled tools stay saved. Remove the widget to revoke access.

- **Open** Preferences → Appearance
- **Input** Install and select Favorite shortcuts on this device.
- **Result** Show up to six available favorites with permission. Disabled tools stay saved. Remove the widget to revoke access.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install ui-favorites-widget` · [ui-favorites-widget-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ui-favorites-widget-1.0.1.devkit-plugin)

#### Recent tools · v1.0.1

Show four recently opened or restored tools with permission, without exposing input text.

- **Open** Preferences → Appearance
- **Input** Install and select Recent tools on this device.
- **Result** Show four recently opened or restored tools with permission, without exposing input text.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install ui-recent-widget` · [ui-recent-widget-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ui-recent-widget-1.0.1.devkit-plugin)

#### Right-hand workspace · v1.0.1

Move desktop navigation to the right with a keyboard shortcut to the main area. Narrow windows keep the drawer.

- **Open** Preferences → Appearance
- **Input** Install and select Right-hand workspace on this device.
- **Result** Move desktop navigation to the right with a keyboard shortcut to the main area. Narrow windows keep the drawer.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install ui-right-frame` · [ui-right-frame-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ui-right-frame-1.0.1.devkit-plugin)

#### Spacious navigation · v1.0.1

Use taller touch targets for desktop navigation and tool categories. Narrow windows keep the drawer.

- **Open** Preferences → Appearance
- **Input** Install and select Spacious navigation on this device.
- **Result** Use taller touch targets for desktop navigation and tool categories. Narrow windows keep the drawer.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install ui-roomy-navigation` · [ui-roomy-navigation-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ui-roomy-navigation-1.0.1.devkit-plugin)

#### Side navigation · v1.0.1

Use compact desktop navigation. The frame controls its side. Narrow screens use the drawer.

- **Open** Preferences → Appearance
- **Input** Install and select Side navigation on this device.
- **Result** Use compact desktop navigation. The frame controls its side. Narrow screens use the drawer.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install ui-side-navigation` · [ui-side-navigation-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ui-side-navigation-1.0.1.devkit-plugin)

#### Stacked overview · v1.0.1

Stack tools above shared workspaces in multi-column overviews. Single-column windows keep their layout.

- **Open** Preferences → Appearance
- **Input** Install and select Stacked overview on this device.
- **Result** Stack tools above shared workspaces in multi-column overviews. Single-column windows keep their layout.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install ui-stack-overview` · [ui-stack-overview-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ui-stack-overview-1.0.1.devkit-plugin)

#### Tab count · v1.0.1

Show the combined count of open tool tasks and workspace tabs in the status bar and jump to the tab strip.

- **Open** Preferences → Appearance
- **Input** Install and select Tab count on this device.
- **Result** Show the combined count of open tool tasks and workspace tabs in the status bar and jump to the tab strip.
- **Compatibility** Plugin API 1 · All desktop platforms
- `devkit plugin install ui-tab-counter` · [ui-tab-counter-1.0.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ui-tab-counter-1.0.1.devkit-plugin)

<a name="category-experience.interaction"></a>

### Interaction

#### Offline smart search · v1.7.0

Find actions from Chinese requests when keyword matching falls short. Basic search works without the plugin.

- **Open** Overview, tool library and global search
- **Input** A request in Chinese, such as “想让手机收到电脑里的这份文件”
- **Result** Suggested tools or shared actions
- **Compatibility** Plugin API 2 · All desktop platforms
- `devkit plugin install task-search` · [task-search-1.7.0.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-81e1226f7735/task-search-1.7.0.devkit-plugin)

#### Advanced terminal · v1.5.1

Use Enter or Shift+Enter to find matching lines in this session. Esc closes search. Save the current buffer separately.

- **Open** Hosts → Terminal → Advanced terminal
- **Input** Current terminal scrollback and search text
- **Result** Located lines and text ready to save
- **Compatibility** Plugin API 4 · All desktop platforms
- `devkit plugin install terminal-tools` · [terminal-tools-1.5.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261222-b203915e751a/terminal-tools-1.5.1.devkit-plugin)

## Support

<a name="category-support.runtime"></a>

### Runtimes and drivers

#### Serial driver · v1.4.1

Enable local serial ports in the terminal and protocol lab. Match the host platform.

- **Open** Hosts / Protocol lab → Serial
- **Input** Serial device and port settings
- **Result** Device list, serial sessions and message history
- **Compatibility** Plugin API 4 · Match the local host
- Windows x64 · `devkit plugin install serial-driver-win32-x64` · [serial-driver-win32-x64-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/serial-driver-win32-x64-1.4.1.devkit-plugin)
- Linux x64 · `devkit plugin install serial-driver-linux-x64` · [serial-driver-linux-x64-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/serial-driver-linux-x64-1.4.1.devkit-plugin)
- Linux ARM64 · `devkit plugin install serial-driver-linux-arm64` · [serial-driver-linux-arm64-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/serial-driver-linux-arm64-1.4.1.devkit-plugin)
- macOS Apple Silicon · `devkit plugin install serial-driver-darwin-arm64` · [serial-driver-darwin-arm64-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/serial-driver-darwin-arm64-1.4.1.devkit-plugin)

#### Remote Node.js runtime · v1.4.1

Supply a portable runtime when the SSH target lacks compatible Node.js. Windows x64, Linux x64 and Linux ARM64 are supported. macOS targets need an existing Node.js installation.

- **Open** Remote hosts → Remote hosting
- **Input** SSH target and hosting settings
- **Result** Node.js 24 runtime for the managed service
- **Compatibility** Plugin API 1 · Match the remote target
- Windows x64 · `devkit plugin install ssh-node-win32-x64` · [ssh-node-win32-x64-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ssh-node-win32-x64-1.4.1.devkit-plugin)
- Linux x64 · `devkit plugin install ssh-node-linux-x64` · [ssh-node-linux-x64-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ssh-node-linux-x64-1.4.1.devkit-plugin)
- Linux ARM64 · `devkit plugin install ssh-node-linux-arm64` · [ssh-node-linux-arm64-1.4.1.devkit-plugin](https://github.com/suyh1/DevKit-Plugins/releases/download/plugins-20261219-c4e81cfc9647/ssh-node-linux-arm64-1.4.1.devkit-plugin)
