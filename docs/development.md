# Plugin developer guide

Use `publisher/logical-id/group/local-id` to link to an entry. Two packages may reuse the same non-exclusive local name. An ambiguous short name cannot select a provider. Keep each permission tied to the publishing identity and the declared entry. Updating a catalog alone cannot grant access. Only signed format 2 packages can be activated.

[简体中文](development.zh-CN.md) · [Setup](../README.md)

## Workspace services and search

Declare `"service": {}` in `plugin.json` and export `open(context)` from `service/index.mjs`. The build emits one private Node module with its SHA-256 in the signed catalog and package manifest. It runs with the privileges of the host process. Only use trusted, reviewed code.

- Return a manager with `request` and optional `close`. Export `desktop`, `guest` or `shared` as needed. Check grants and revalidate sessions before committing shared writes. Hold leases for running work and release timers, connections and files when finished.
- Use `background` for automatic startup. Scheduled execution should supply `consent.enable` and `consent.disable` text. The `resources` handler returns entries visible to the current user. Never expose a server module to browsers.
- Tool editors, previews, validation and output merging can live in `client/index.ts`. Workspace panels use `createWorkspace(bindings)`. See geography, documents and project archive for examples.
- Declare literal commands and examples in the target plugin's `desktop` entries. Content analysis, natural language queries and ranking belong to `plugins/task-search/client/` and its worker. Tools remain accessible through the catalog with search disabled.

## Create a text tool

After installing dependencies, run `npm run plugin -- create my-tool` in the repository root. It creates a new directory and refuses to overwrite an existing one. Edit `my-tool/index.mjs` to remove empty and duplicate lines while preserving order.

```js
export function transform(text) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  return [...new Set(lines)].join('\n');
}
```

Return text or a promise resolving to text. Each invocation of `dev` loads the entry again. See [unique-lines](../examples/unique-lines) for the full example.

```sh
npm run plugin -- validate my-tool
npm run plugin -- dev my-tool "  hello  "
npm run plugin -- build my-tool
```

Expect `hello`, then check `my-tool/dist/my-tool-1.0.0.devkit-plugin` and the printed digest. Run `npm test` to cover duplicate lines, Unicode, Windows line endings, invalid descriptors and unsafe paths.

## Text tool SDK v1

| plugin.json field | Contract |
| --- | --- |
| id | Start with a lowercase letter. Use lowercase letters, digits and single separating hyphens. Maximum 64 characters. Official IDs are reserved. |
| name | Display name of 1 to 80 characters |
| version | Independent major, minor and patch numbers starting at 1.0.0 |
| apiVersion | Number 1 |
| kind | `text-tool` |
| entry | `index.mjs`, a self-contained ES module |
| permissions | Empty array |

Validation checks the descriptor and entry file. The development runner executes trusted local code with the current user's Node privileges and checks the return type. An empty permission list provides no sandbox. Only the two regular files above are packaged, each limited to 1 MiB. Bundle dependencies into the entry first. A local build does not register an official package.

## Test tools and workspaces before publishing

Use Node.js 24 and run `npm ci --ignore-scripts` in each checkout. Place DevKit and DevKit-Plugins in sibling directories or set `DEVKIT_PLUGINS_REPO` to the absolute path of the plugin checkout. Run only code you wrote or reviewed.

**Run `npm test` in the plugin checkout after adding or editing a plugin.** Once the tests pass, `posttest` runs `node scripts/dev-plugins.mjs --if-changed` in the host checkout. It builds, installs and checks registration without opening a window for staged, unstaged and new files under `plugins/`. It tries `../DevKit` and then `../toolkit`, accepting only a Git origin of `suyh1/DevKit` by default. Set `DEVKIT_HOST_REPO` to an absolute path for another location or a trusted fork. The hook sets `DEVKIT_PLUGINS_REPO` to the current plugin checkout.

If there are no pending plugin changes, or the host or its dependencies are unavailable, the hook prints the reason for skipping the check. It never downloads the host. An integration failure fails `npm test`. Check which plugins were activated before committing. If the host is unavailable, check the packages separately as described below and run the integration check when the host is ready.

You can also run the following commands in the **DevKit host checkout**. Use `--smoke` for Electron regression tests after desktop UI or interaction changes, or `--desktop` for an interactive preview. For Electron, run `npm rebuild electron` in the host checkout first. Prefix the regression command with `xvfb-run -a` on headless Linux.

```sh
npm run dev:plugins -- cron-jobs protobuf
npm run dev:plugins -- --changed
npm run dev:plugins -- --smoke cron-jobs protobuf
npm run dev:plugins -- --desktop cron-jobs protobuf
```

Use `--changed` to detect new and modified plugin files under `plugins/` before committing. Specify the plugin IDs explicitly for committed changes. For shared SDK or build changes, select representative affected plugins such as the `cron-jobs` workspace and `protobuf` tool above.

To inspect the packages alone, run this command in the **plugin checkout**. It creates two `.devkit-plugin` files and an unsigned `dev-plugins.json` at the specified absolute path and prints the output paths. Use a fresh or empty directory outside the checkout each time. The script rejects relative paths, directory links as destinations and nonempty folders. It leaves `dist/`, the official catalog, version pins and guides untouched and skips signing and publishing.

```sh
node scripts/build.mjs --dev-output /tmp/devkit-review-01 cron-jobs protobuf
```

On Windows PowerShell, use `npm run build:dev -- "$env:TEMP\devkit-review-01" cron-jobs protobuf`. Specify at least one distinct directory name from `plugins/`. Selecting `serial-driver` or `ssh-node` builds all targets for that plugin. The catalog uses the same metadata format as a release. Integration tests read local files, and the URLs do not imply availability online. Regular installations still require a trusted signed catalog.

### Add an unpublished entry

Try the [tool example](../examples/demo-upper) and [workspace example](../examples/demo-panel) in a separate development checkout. These cross-platform commands create two plugin directories and stop on a file collision. No initial entry in `registry/versions.json` is needed.

```sh
node -e "const fs=require('node:fs'); for (const id of ['demo-upper','demo-panel']) fs.cpSync('examples/'+id,'plugins/'+id,{recursive:true,force:false,errorOnExist:true})"
npm run build:dev -- /tmp/devkit-review-02 demo-upper demo-panel
```

For Windows PowerShell, replace the second command's path with `"$env:TEMP\devkit-review-02"`. The `demo-upper` worker converts `hello` to `HELLO`. The workspace factory exports `DemoPanel`, which displays `Hello, DevKit!` when active. Run `node --test tests/dev-output.test.mjs` to verify both examples in an isolated copy without adding them to your checkout.

In the host checkout, run `npm run dev:plugins -- demo-upper --run demo-upper hello` to check the text output. Run `npm run dev:plugins -- --smoke demo-upper demo-panel` to exercise the temporary tool card and workspace. Each run rebuilds from current source, so you can retry without bumping the version. Preview and installation share the same registration logic. Desktop entries grant no sharing permissions.

On hosts with dynamic registration, ship text tools and desktop panels independently. Keep their metadata, commands, guides and tests in the plugin repository. Keep trial examples out of production builds. See the [host integration guide](https://github.com/suyh1/DevKit/blob/main/docs/plugin-development.md#english) and follow the versioning steps below for release.

## Official adapters

The official adapters share the [packager](../sdk/package.mjs). Early manifests contained only the ID and version. Current manifests carry bilingual metadata and target information. Keep ZIP member order, timestamps and line endings deterministic.

- [Mermaid](../plugins/mermaid/build.mjs) extracts a browser script and license from the locked dependency. The plugin and library have separate versions.
- [Todo Lists](../plugins/project-todos/build.mjs) exposes `createWorkspace(bindings)`. Reuse the [host bindings](../plugins/project-todos/src/todo-plugin-api.d.ts) for forms, confirmations, file handling, navigation and shared requests. The service exposes `createTodoLists(directory)`, `request` and `close`. Visitors can only read published lists, writes require an edit grant and saves carry a revision.
- [SSH Node](../plugins/ssh-node/runtimes.mjs) targets Windows x64, Linux x64 and Linux ARM64. macOS can manage these targets. On first build the script downloads Node.js distributions and verifies the archives, binaries and licenses. For offline builds point `DEVKIT_SSH_NODE_DIST_DIR` at a directory containing the three original archives.

## Change and publish

For a source-only change, keep the published versions and digests. Run `npm run build` and `npm run verify -- --development`. The release workflow uses this repository's SDK. Run `npm run test:host` with a trusted checkout or use the [compatibility workflow](../.github/workflows/compatibility.yml) to target a specific host revision independently. Development verification checks archive contents, file digests, entry points and the host contract, and reports packages that differ from their published versions. Source-only pushes run checks. Pushes changing `registry/versions.json` and manual release runs require the full `npm run verify` before upload, signing or publication.

1. Bump the affected version in `plugins/<name>/plugin.json`. Use patch for fixes and minor for backward-compatible features. Coordinate host support for breaking changes before bumping major. Verify that existing data is readable.
2. Run `npm run release:prepare` for a full build. Review the version, SHA-256 and release tag in [registry/versions.json](../registry/versions.json) and the generated guides. The batch tag uses the local preparation date and 12 hex digits derived from the new filenames and hashes. All targets of one plugin share a version and release. Unchanged versions keep their URLs and cannot change bytes.
3. Run `npm test`, `npm run build` and `npm run verify`. Include changes, test inputs, permissions and migration notes in the pull request. Pull requests only test and build.
4. Merge to main in the upstream plugin repository or run the [workflow](../.github/workflows/plugins.yml) manually on main. It attests artifacts, publishes changed packages in versioned batches and verifies every referenced asset before refreshing the [download index](https://github.com/suyh1/DevKit-Plugins/releases/tag/plugin-catalog-v2). Documentation changes alone create no batch. Reusing a published filename with different bytes fails. Verify provenance in the download folder with `gh attestation verify mermaid-1.3.0.devkit-plugin --repo suyh1/DevKit-Plugins`. See [GitHub artifact attestations](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations).

## Independent updates

DevKit reads `official-plugins.json` from the `plugin-catalog-v2` release. Keep every batch referenced by this signed catalog available. Only retire an older release once the replacement catalog and all its downloads have been verified on GitHub. For offline upgrades, distribute the matching signed catalog alongside the packages.

CI signs the UTF-8 JSON of `{schema, plugins}` with Ed25519 before attestation. The private key is stored only in the `DEVKIT_CATALOG_SIGNING_KEY` Actions secret. Changing the verification key requires coordinating a host update.

## Official catalog and search

Declare the user-facing `category` from `registry/categories.json`, technical `kind`, host `capability`, built-in `icon` and both names in each descriptor. The builder expands targets and marks portable packages as `all`. After a full build run `npm run docs:update` and `npm run test:docs`. Commit both READMEs. The workflow generates grouped downloads from this same catalog.

Offline smart search uses plugin API 2 and ships the model, tokenizer, cached vectors, WASM and module worker. The host supplies action phrases. The worker computes missing embeddings locally, checks subject and score separation, then returns an action index or no match. The host validates the index and permissions. Legacy callers still receive scores. Older hosts ignore this plugin.

Run `node plugins/task-search/index.mjs --check` to validate cached vectors. After changing the model, use `node plugins/task-search/index.mjs --rebuild` to recompute the existing phrases in `plugins/task-search/assets/action-vectors.json`. Bump the plugin version and digest when the index changes.

## Keeping the guide current

The build embeds the public metadata for each target in the archive’s `plugin.json`, including the category, platform and bilingual guide. Verification compares it with the catalog before signing. Changes to embedded fields require a new plugin version.

Each plugin.json declares name, description, entry, input and output in Chinese and with an En suffix in English. Update the fields with the behavior. Every build regenerates both READMEs and the [plugin guide](plugins.md). For template-only changes run `npm run docs:update`. CI validates required fields and syncs generated changes to main after publishing.

API 3 tool plugins declare kind tool, capability tool-worker-v1 and a list of supported tool IDs. Register a handler in tool.ts via sdk/tool.ts. The host handles file selection, previews, cancellation and saving. Modules run in workers and return text, file reports or images. Use the default text form or build a custom workspace panel.

## Declaring plugin entries

Add optional `desktop` entries to `plugin.json`. Each entry has a `group` of `tools` or `workspaces` and an `id` contributed in that group. Optional fields include `name`, `description`, `examples` and `commands`. Text tools support `sample`, `input`, `output` and `action`. Panels can specify an exported `component`. See [demo-upper](../examples/demo-upper/plugin.json) and [demo-panel](../examples/demo-panel/plugin.json).

A literal command prefix must be followed by a space or tab and arguments. Workers receive the arguments. Panels receive the full command in `seed.text` and call `seed.consume?.()` once. See [source project archives](../plugins/project-archive/README.md). Each entry accepts up to 32 commands and 32 examples, each at most 120 characters. Choose distinctive phrases. Offline search can use the examples. Built-in and reserved entries stay protected. Older clients may ignore new declarations.

Official plugins can override the defaults in the `contributes` field of their source `plugin.json`. The builder writes the complete declaration to both the package and the catalog that CI signs. Every package must provide at least one entry. Each field is an array of host-supported IDs. Names and translations do not affect registration. IDs must be unique within a group in one logical plugin. Different plugins can reuse non-exclusive local names. Use full entry keys across plugins. All platform builds of a driver share a declaration.

| Field | Default when omitted | Example |
| --- | --- | --- |
| `workspaces` | The plugin ID for workspace plugins, otherwise empty | Documents provides `["knowledge", "dev-docs"]`. Use `[]` for a workspace plugin that only extends another workspace |
| `tools` | The top-level `tools` list | The Mermaid renderer provides `["mermaid-diagram"]`. Workers keep their tool lists at the top level |
| `protocols` | Empty | Remote desktop provides `["vnc", "rdp"]` |
| `features` | The `capability` for enhancement and runtime plugins, otherwise empty | The Linux manual provides `["linux-manual"]` |

Hosts update component props when plugins or visitor permissions change. The `workspaces`, `tools` and `protocols` maps associate available entry IDs with providers. The `editableWorkspaces` list identifies writable workspaces. An empty or missing map means no entries are available. Check availability and edit access before offering a cross-workspace write. The host still checks every request.

### One plugin with a local tool and a shared workspace

Choose an entry for each task. In [Mock data and APIs](../plugins/mock-data/plugin.json), a local tool generates test records on the user's computer. A shared workspace lets teammates use the same simulated APIs on the host. Both ship in one package.

This excerpt from `plugin.json` shows only the entry and category fields. Follow the link above for the full manifest.

~~~json
{
  "kind": "tool",
  "capability": "tool-worker-v1",
  "apiVersion": 3,
  "tools": ["mock-data"],
  "contributes": { "workspaces": ["mock"] },
  "desktop": [
    { "group": "tools", "id": "mock-data", "section": "data", "name": "批量 Mock 数据" },
    { "group": "workspaces", "id": "mock", "section": "api-data", "name": "接口模拟服务" }
  ],
  "primaryEntry": "tools/mock-data",
  "category": "task.create",
  "entryOverrides": { "workspaces/mock": { "category": "task.verify" } }
}
~~~

- **Register entries** using the top-level `tools` list and `contributes.workspaces`. The builder combines both lists. Each `desktop` entry must match a declared `group` and `id`.
- **Choose a location** with `section`. Here `data` places the generator under Structured data in local tools. The `api-data` section places the mock service under APIs and data in shared workspaces.
- **Classify entries** in the catalog. The plugin's `primaryEntry` is the generator and the plugin falls under Creation. The `entryOverrides` field puts the mock service under Verification. Changing categories does not move entries or grant access.

Register the local handler in [tool.ts](../plugins/mock-data/tool.ts). For sharing, list the [panel](../plugins/mock-data/src/MockService.tsx) in `components`, declare `service` and `permissions`, implement the [service](../plugins/mock-data/service/index.mjs) and specify the `portal` surface and required permission for each visitor operation in the [action table](../plugins/mock-data/service/actions.json). Once the host installs and enables the plugin, visitors with workspace access can list the APIs. Saving also requires `edit`. The local tool stays on the desktop. Leave `publicRoute` off for ordinary visitor access. This example uses it for anonymous API calls.

Run `npm run dev:plugins -- --smoke mock-data` in the host repository to exercise the local tool and open the shared workspace.

## Workspaces, resources and drivers

API 4 workspace packages declare their React entry points in `components`. Keep the source in the plugin's src directory. The workspace builder bundles local modules and libraries, collects notices and exposes a factory with explicit imports. The renderer supplies React, UI controls and authorized data services through a fixed set of named bindings. A new binding needs compatible releases of both repositories. Run `node --test tests/workspace.test.mjs` to check every factory without a host checkout.

`npm test` checks TypeScript sources in every plugin's `src` directory and mounts each declared workspace component in a simulated browser. When adding a `workspace-ui-v1` plugin, add its folder to `rootDirs` in `tsconfig.json`. The tests compare that list with the descriptors and verify the files TypeScript actually loads. Keep the tool IDs in `contributes.tools` unique and in the exact order of `tools`.

Import only the named `devkit:v1/*` modules in the [public workspace contract](../sdk/host/workspace-v1.d.ts). The [export list](../scripts/workspace-exports.json) also limits the runtime values supplied to `createWorkspace`. Keep implementation types and business-specific request payloads in the owning plugin. Use `connectionSummaries()` for a host picker, `visitorGrants(section)` for this workspace's desktop permissions, `readEndpoints()` for request definitions and `workspaceUrl(section, action)` for a download. The host resolves the local entry against the active provider and current grants. Use the file picker's `dialog.showOpenDialog(options)` or `dialog.showSaveDialog(options)` in the desktop service. The host selects the parent window.

The offline SDK is pinned in this repository. For a platform API change, run `npm run sdk:update` with a trusted `../DevKit` checkout or `DEVKIT_HOST_REPO`, review the public contract and snapshot changes, then run `npm run test:host` after a full build. The sync command reads only the host's versioned public files. Routine plugin development needs no host source. `node --test tests/sdk-examples.test.mjs` builds the [worker](../examples/demo-upper), [workspace](../examples/demo-panel) and [in-memory terminal](../examples/demo-wire) in isolation, including a second worker with the same local key. It checks that private types and unlisted exports fail. The host suite signs test packages with a disposable key, exercises both providers and loads an independent search adapter and Node runtime. It leaves production keys, release pins and packages untouched.

A signed service's `open` receives its local `section`, stable `entryKey`, storage directory, package reader and restricted service adapters. Export `dependencies` as a mapping from target workspaces to allowed request operations. Check the current visitor's permissions before each cross-workspace call and again before committing a write. A service may read its own signed assets and data-only resource packages. It cannot use the reader to administer installations or read another service's private module. The protocol driver receives the selected endpoint fields and its own session options. Never log session credentials. Signed Node services remain trusted code with operating-system access.

### Declaring service operations

Put the operation table in `plugins/<id>/service/actions.json`. A workspace called `notes` with a `review` permission can expose these three operations.

~~~json
{
  "workspaces/notes": {
    "list read": { "surfaces": ["desktop", "portal"], "permission": "enabled", "write": false, "scope": "shared", "maxBytes": 8192 },
    "save": { "surfaces": ["desktop", "portal"], "permission": "review", "write": true, "scope": "own", "maxBytes": 65536 }
  }
}
~~~

The builder signs a private `server/actions.json` member through the package inventory and `service.actionsDigest`. Its compact JSON may occupy up to 128 KiB. The catalog limit stays at 256 KiB. The host verifies the digest, exact entry and complete policy before activation. The signed manifest may also add distinct `actions` under its existing 1 MiB input limit. Duplicate operations and missing permissions stop the build or installation.

Use a space between operation names only when all their rules match. `permission` accepts one declared grant, a list requiring every grant, or `enabled` for the base access check. `anyPermission` adds a requirement to hold at least one listed grant. A portal or cross-plugin write always requires a specific grant. Set `scope` to `own` for per-user data or `shared` for shared data. The plugin checks resource ownership using the authenticated principal. `maxBytes` limits each input to 1–16,100,000 bytes. Bound uploads separately through the host transfer API.

Choose the smallest set of `surfaces` from `desktop`, `portal`, `service`, `plugin` and `cli`. Sign `command` and each delegated CLI operation. The default HTTP method is POST. Declare `methods` with both POST and GET only for a read-only download. An anonymous handler needs `service.publicRoute` and a separate `public` rule with only the `anonymous` surface, explicit HTTP methods and shared scope. A display protocol also declares local operations in `sessionProfiles` and browser operations in `portalAccess`. Keep its limits and grants consistent across the two declarations.

Use full entry keys in `dependencies`. The target must sign the `plugin` surface. In a shared service call `requireTargetPermission(key, permission, label)` before writing across packages. Check `access.authorize()` again immediately before replacing files or committing an asynchronous operation. A panel can query `workspaceGranted(key, permission)` to decide whether to offer the operation. Host authorization still runs on every request. Never log payloads, URL keys or access tokens. Run `node --test tests/service-actions.test.mjs` and the host integration suite after a policy change.

Only approved UI assets are available to signed-in visitors with the corresponding workspace grant. Keep data, credentials and scheduler state in host storage. Private server modules and native binaries are never browser assets. Use a lease for a running operation and release it on completion, failure, cancellation and disconnect. The two document libraries use one editor package with separate grants. The optional Linux manual is read-only. The Mock tool and service share one generator.

Specialized adapters export `buildPlugin(target)` from build.mjs. It returns a map of package paths to bytes. For a serial driver, select the platform of the running host, including Apple Silicon, and verify the native module in an isolated process. SSH runtimes follow the remote machine instead. Check that an uninstalled, disabled or incompatible driver leaves SSH and SFTP available.

Run the [shared workspace and live services workflow](../.github/workflows/shared-services.yml) manually with a 40-character host commit SHA in `host_ref`. It exercises Redis, MySQL, PostgreSQL and an Nginx container on an isolated Linux runner, and Electron and shared web flows on all four platforms. Set `DEVKIT_LIVE_SERVICES=1` only in a disposable test environment.

### Keeping drafts during plugin changes

Workspace editors can accept the optional `draftSession` prop. The host keeps editor state in memory, separately for each session, plugin and workspace. Check access, resource IDs and saved versions in the editor. The same visitor can sign in again with the same permissions and resume editing. Logging out, switching visitors, changing permissions or closing the page ends recovery. Keep drafts out of local storage, logs and plugin packages.

- Use [the workspace draft SDK](../sdk/workspace-draft.ts) and its `useDraftEditor` hook for forms where `null` means closed. Set the value to `null` after cancelling or saving successfully. See [scheduled jobs](../plugins/cron-jobs/src/CronJobsWorkspace.tsx).
- For complex editors, initialize state with `draftSession?.read<Draft>('review-v1')`. Call `useWorkspaceDraft` on every render with the same schema identifier and an object containing `resource` and `data`. Store the resource ID and original version so the user can review conflicts. Key concurrent drafts by resource inside `data`. Pass `null` when clean. Change the schema identifier when the format becomes incompatible.
- When direct saving is appropriate, supply an asynchronous `save` callback returning `true` only after a successful write. A failed save blocks the requested plugin change. Omit the callback for actions such as running a task or sending data so users can retain input for the session. For older plugins using only `useBeforeUnload`, the manager can prompt the user to cancel and return to editing. The host cannot recover undisclosed editor state after an external replacement.
- Use `useInputSeed` for text from Overview. Components handling input themselves should call `seed.consume?.()` after receiving it so remounting cannot replay a cancelled selection.

Run `node --test tests/workspace-draft.test.mjs tests/env-vault.test.mjs` to check replacement, revocation, saving and retry. Run `node scripts/smoke-portal.mjs --plugins-only` in the host checkout to verify slow connections, outages, reauthentication and plugin deactivation on the shared page.

### Tool editors and reports

Set analysis.ext, second and sampleTarget on a desktop tool to specify the export extension, second editor label and second sample. Enable large files with analysis.largeFile. The label, columns and details in analysis.table configure the table caption, visible columns and detail columns. Set field area to input, output or toolbar and use hideWhen to respond to another field in the same entry.

Export a Report component and reportOptions(options) from the entry in client/index.ts tools. Report receives text, source and options. Return the new mode's draft options from changeOption(previous,key,value,result). Declare destinations for tool handoffs and map incoming parameters with receive on the recipient. Exercise disabled destinations, mode round trips, narrow views and sample exports.

### Files, renderers and shared workspaces

Use the file descriptor under tools to set accept, table, image, second, Fields, ResultFields, Preview, Header, onPick and exportSuffix. Source files stay in the session and are excluded from workspace exports. A text tool can return initial parameters from fileOptions(fileName) without smart search. Renderer runClient receives input, options, assetUrl and signal. List browser resources in webAssets, release caches in dispose and enable styles to ship client/ui.css.

Set section, icon, hint, badge and relatedFrom on workspace desktop entries. Use aliases for literal keywords and reserve commands for phrases accepting parameters. Update the [matching checklist](overview-matching.md) and cross-repository cases in tests. Build first, then run npm run test:host. Run node scripts/dev-regression.mjs tool-plugins in DevKit for the full tool interaction suite.

### Visitor access and contextual actions

Each portalAccess rule binds a registered features or protocols slot to a source section, required grants and routes. Permission to see one slot does not expose other slots in the same package. Routes hold the provider revision during a request. The service must still authorize each user, operation and resource.

Use shortcuts with from, action and label on the target workspace. A create action requires a declared permission. An open action may use a fixed prefix. Both workspaces must be visible. Restrict invitePaths to fixed prefixes and uuid or ipv4 values. Run npm run test:host to check signed packages, login, disable, reactivation and denied access.

Session drivers expose sessionKind (terminal, device or files) and openSession(host, options). A device driver supplies listDevices and stays local. A file driver supplies transferFile. Open sessions hold their plugin lease until pending transfers settle. Run node scripts/dev-regression.mjs sessions from the host for desktop verification.

The signed sessionProfiles array binds each form to a contributed protocol slot. Declare its kind, name, port, labels and bounded fields. CSV headers use field keys. Only the declared options reach the driver. Identity fields reset saved credentials when they change. The device kind is desktop-only. Display providers declare their local actions and their tab or dialog components. See tests/protocols.host.mjs for real signed driver, import and revocation scenarios.

## Theme palettes and store previews

Use `kind: theme`, `capability: theme-v1` and `apiVersion: 1`. Each entry in `contributes.themes` declares a local ID, a name, `tokensVersion: 1`, two package JSON paths in `light` and `dark`, and supported `surfaces`. Use `desktop`, `portal` and `transfer` for the desktop, shared portal and standalone transfer page. Retain existing theme IDs so earlier preferences can resolve after installation. Keep the publisher, logical ID and entry ID stable across upgrades.

During `npm run build`, the builder checks semantic colors, contrast and supported finishes, then extracts `themePreviews` from both palettes. Each record includes the entry ID and two sets of colors for the store’s built-in samples. Keep scripts, arbitrary CSS and remote resources out of theme packages. Rebuild after color changes and run `npm run verify -- --development` to compare candidate metadata and preview colors against the packaged assets. Development checks use isolated test materials.

Try, cancel, apply and restore the theme in the isolated desktop preview. Assign different themes with **Light only** and **Dark only**, then follow the system appearance. Portal and transfer access is granted separately for each entry, surface and installed revision. Renew access after upgrades. When withdrawing a grant, check that the other mode retains its palette.

## Session permissions and help

Use sessionProfiles.tips for instructions. Display providers can set secondary.platform to use the declared port on matching hosts. A custom port is saved as displayPort. Resolve saved targets with displayTarget(id, slot). Stored credentials belong to the original provider.

Bind protocol slots to lan-hosts through portalAccess. Declare additional grants used by the session or its operations in permissions with a label, detail and risk. The host binds each grant to one publisher and logical plugin. See the [connection guide in Chinese](connections.zh-CN.md).

Run `npm run test:services` with a prepared DevKit checkout in DEVKIT_HOST_REPO for service regressions. Use `npm run test:git` or `npm run test:archive` to select a suite. The live and privileged network fixtures belong on disposable CI runners.

[Plugin guides](guides/README.md) describe package features, permissions and setup.

Only signed write permissions that opt into `presets` are included when the host operator selects a bulk preset. Use `["edit"]` for editing and `["edit","collab"]` for both presets in a workspace that also declares `collaborationPreset`. Omit this field to keep a permission off in both presets. A permission name alone never opts in.
