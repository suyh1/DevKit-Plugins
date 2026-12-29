# Plugin API reference

[Back to the developer guide](../development.md) · [Recipes](recipes.md) · [简体中文](interfaces.zh-CN.md)

## Choose where the code runs

Start with the task. A worker can generate a CSV, a panel backed by a host service can manage shared data, and a declarative layout can change the look of a card. A package can combine several entries. The host selects an adapter by `kind`, `capability` and `apiVersion`. The store category describes the purpose.

| Task and example | `kind` | `capability` | `apiVersion` | Entry group and package files |
| --- | --- | --- | --- | --- |
| [Local computation](../../examples/demo-upper/plugin.json) | `tool` | `tool-worker-v1` | 3 | `tools` → `tool.js`, optionally with workspaces |
| [Workspace panel](../../examples/demo-panel/plugin.json) | `workspace` | `workspace-ui-v1` | 4 | `workspaces` → `ui.js`, or extend an existing surface |
| [Browser rendering](../../plugins/mermaid/plugin.json) | `renderer` | `mermaid-v1`¹ | 1 | `tools` → `client.js` and a rendering library |
| [Offline search](../../plugins/task-search/plugin.json) | `enhancement` | `task-search-v1` | 2 | `features` → `worker.js` and model assets |
| [Portable protocol](../../plugins/telnet/plugin.json) | `protocol` | `telnet-v1`¹ | 4 | `protocols` → `server/driver.mjs` |
| [Native driver](../../plugins/serial-driver/plugin.json) | `driver` | `serial-driver-v1`¹ | 4 | `protocols` → `server/driver.mjs` per host platform |
| [Remote runtime](../../plugins/ssh-node/plugin.json) | `runtime` | `ssh-node-v1` | 1 | `features` → `runtime.gz` and `LICENSE` per target platform |
| [Read-only content](../../plugins/linux-manual/plugin.json) | `resource` | `linux-manual-v1`¹ | 4 | `features` → files understood by the consumer |
| [Theme](../../plugins/theme-nord/plugin.json) | `theme` | `theme-v1` | 1 | `themes` → light and dark palette JSON |
| [UI extension](../../plugins/ui-right-frame/plugin.json) | `ui` | `ui-v1` | 1 | `ui` → layout JSON |

¹ These capability names belong to the examples. Choose a name that matches the protocol and its consumer. Copying a name alone does not connect a new implementation. Regular packages currently register through `tools`, `workspaces`, `protocols` and `features`. The SDK lists `resources` and `providers` but the host does not yet accept them as entry groups in regular packages.

Keep four version concepts separate. The plugin's `version` identifies a release. The [V3 catalog](../../sdk/plugin-catalog-v3.mjs) uses `schema: 3` for distribution. Each plugin archive keeps `format: 2`. The table's `apiVersion` identifies an adapter. The `devkit:v1/*` prefix versions public workspace modules. Use the pinned [SDK contract](../../sdk/plugin-contract-v2.mjs) and [builder](../../scripts/build.mjs). Refresh the SDK only for a platform API change.

## Tools and browser clients

In `plugins/<id>/tool.ts`, use [register](../../sdk/tool.ts) with the local IDs in the top-level `tools` list. If you specify `contributes.tools`, use the same IDs in the same order. This example uses the `count` field in [demo-upper](../../examples/demo-upper/tool.ts). Repeat form validation in the worker.

~~~ts
import { register } from '../../sdk/tool'

register(['demo-upper'], ({ input, options }) => {
  const count = Number(options?.count ?? 1)
  if (!Number.isInteger(count) || count < 1 || count > 5) {
    throw Error('重复次数须为 1 至 5')
  }
  return input.toUpperCase().repeat(count)
})
~~~

- Requests include `id`, `input`, string-valued `options`, and optional `file`, `right` and `operation: "inverse"`. Return a string, a `FileReport`, or a result with `summary` and `files: [{ name, blob }]`, directly or via a promise. The wrapper limits each file to 128 MiB and string results to 4,000,000 characters. Error messages reach the UI, so omit raw input and credentials.
- `client: true` enables the [client/index.ts build](../../scripts/build-client.mjs). A tool can export editors and reports under `tools` by local ID. For browser rendering see [runClient](../../plugins/mermaid/client/index.ts). Resolve assets with `assetUrl`, handle cancellation and clear caches in `dispose`. The client, worker and host service run separately. Do not rely on shared memory.
- A tool client may set `directory`, for example `{ section: 'check', position: 25, purpose: 'Filter by a field' }`. The host looks up the section within the registered category. Native entries have positions 10, 20, 30 and so on. Ties keep registration order and unnumbered entries follow numbered ones. Describe the action in `purpose` and omit input and results. Earlier hosts ignore the hint.
- For panel props see [ToolClientViews](../../tool-ui/tool-types.ts) and the [file and text report guide](../../tool-ui/ReportPanels.md). A custom `Workbench` can set `inlineControls: true` alongside the component to put the optional `headingActions` menu in its own command bar. The host still provides the page title to assistive technology.
- In `Document`, use `renderOptions?.([key])` for individual groups of declared options. To move the sample button into the editor, use `onSample?.()` with `inlineSample` on `Frame`. This keeps host undo. Disable it while busy. If these props are absent, keep the default controls.
- When the host supplies `relatedWorkspaces`, look up an enabled workspace from the same plugin by its local `id`. Display its `name` and invoke `open()` only on user request. This navigation carries no task contents or file access. Omit the shortcut when the entry or prop is missing.

## Public workspace modules

List component names in `components`. Default-export each React component from `src/<Name>.tsx` and select it with `desktop[].component`. Add the new workspace plugin directory to `rootDirs` in [tsconfig.json](../../tsconfig.json). The [builder](../../scripts/build-workspace.mjs) emits `createWorkspace(bindings)` and a list of imports. A tool package can also declare `components` and `contributes.workspaces`, as in [mock-data](../../plugins/mock-data/plugin.json).

Use only host APIs covered by the [public types](../../sdk/host/workspace-v1.d.ts) and [runtime export list](../../scripts/workspace-exports.json). Define request and result types inside the plugin and validate external data. For example, [scheduled jobs](../../plugins/cron-jobs/src/CronJobsWorkspace.tsx) can read state because its [action table](../../plugins/cron-jobs/service/actions.json) includes `get`.

~~~ts
import { opsRequest } from 'devkit:v1/operations'

type JobList = { jobs: { id: string, name: string }[] }
const loadJobs = () => opsRequest<JobList>('cron-jobs', 'get')
~~~

| Task | Module and API |
| --- | --- |
| Request workspace data | `opsRequest` from `devkit:v1/operations` or `collab` from `devkit:v1/collaboration` for a collaboration panel |
| Choose a host or inspect workspace grants | `connectionSummaries()` from `devkit:v1/connections`, `visitorGrants(section)` from `devkit:v1/grants` |
| Read endpoint definitions or create a download URL | `readEndpoints()` from `devkit:v1/endpoints`, `workspaceUrl(section, action)` from `devkit:v1/remote` |
| Handle overview input and confirmations | `useInputSeed` from `devkit:v1/useInputSeed`, `useConfirmation` from `devkit:v1/Confirmation` |

Load data when `active` is true. On navigation, disablement or replacement, cancel requests or discard stale responses and remove timers and subscriptions. Recompute available actions when grants change. Use [session drafts](../../sdk/workspace-draft.ts) to retain edits across a replacement.

The host path picker accepts optional `purpose` and `hint` strings. Distinguish a source folder from a destination and describe where the output goes. These labels grant no access. Keep the authorized host, picker kind and server-side path checks in the request flow. Older hosts can ignore both labels.

## Host services and grants

### Minimal action table

Assume the panel already registers `workspaces/notes`. Start with these additional fields in `plugin.json`. Visitors with workspace access may list and read notes. Saving their own drafts also requires `review`, labeled “Save personal drafts” in the example.

~~~json
{
  "service": {},
  "permissions": [
    { "id": "review", "label": "保存个人草稿", "risk": "write" }
  ]
}
~~~

Then create `plugins/<id>/service/actions.json`. Use the local entry path. Group operations with spaces only when all rules match.

~~~json
{
  "workspaces/notes": {
    "list read": { "surfaces": ["desktop", "portal"], "permission": "enabled", "write": false, "scope": "shared", "maxBytes": 8192 },
    "save": { "surfaces": ["desktop", "portal"], "permission": "review", "write": true, "scope": "own", "maxBytes": 65536 }
  }
}
~~~

The two excerpts define policy only. Implement `service/index.mjs` and have the host install and enable the plugin and grant visitor access. Registering a workspace, setting `client` or choosing a `collaboration` panel does not grant web access.

| Field | Rules |
| --- | --- |
| `surfaces` | Select by caller from `desktop`, `portal`, `service`, `plugin` and `cli`. Restrict `command` to `cli` and declare every action it dispatches. |
| `permission` | `enabled` means basic workspace access. Declare other grants in `permissions`. An array requires all grants. A nonempty `anyPermission` adds a requirement to hold at least one listed grant. |
| `write`, `scope` | Web and cross-plugin writes require a specific permission. Use `shared` for shared data and `own` for personal data. Check ownership against the authenticated identity in the service. Treat owner fields in requests as untrusted. |
| `maxBytes` | Set an input limit from 1 to 16,100,000 bytes. Transport limits also apply. Inline manifest `actions` allow at most 1 MiB each and cannot override existing rules. |
| `methods` | Defaults to `POST`. For a read-only download, add `GET` and export its action name as `download` from the service. Regular writes cannot use `GET`. |

Set `risk` to `read`, `write` or `destructive`. Only `write` permissions that declare `presets` participate in editing or collaboration presets. Choose `["edit"]` or `["edit","collab"]` as appropriate. For collaboration also enable `collaborationPreset` on the workspace entry.

For deliberately anonymous service only, set `service.publicRoute` and declare a separate `public` action per workspace. Use `anonymous` as its sole surface, list HTTP methods explicitly, and use `enabled` and `shared`. Keep ordinary visitor requests behind sign-in and grants.

The [policy validator](../../sdk/plugin-contract-v2.mjs) requires rules for every service workspace and display protocol, with at most 512 expanded operations per package. The builder writes compact JSON to private `server/actions.json` with a 128 KiB limit and records `service.actionsDigest`. All platform variants of a logical plugin share one signed receipt of at most 192 KiB. For the other limits see [Testing and delivery](delivery.md). Duplicate operations, unknown rule fields and undeclared grants fail validation.

### Loading, requests and cleanup

1. **Load** the service by exporting `open(context)` from [service/index.mjs](../../plugins/mock-data/service/index.mjs). Return a manager with `request` and optional `close`. Workspace context includes local `section`, full `entryKey`, storage `directory`, package reader `plugins` and scoped `managers`. Set `service.background` only for automatic startup. Describe scheduled work in `service.consent.enable` and `disable`.
2. **Dispatch** routine requests through the manager. For desktop-specific behavior export `desktop(manager, action, input, context)` and return `{ data }`. See the [scheduler](../../plugins/cron-jobs/service/index.mjs) for file selection with `context.dialog`. Export `shared(manager, action, input, context)` for custom shared JSON requests or [guest](../../plugins/project-todos/service/index.mjs) for custom HTTP responses. A resource index requires `service.resources`, the `workspace-resources` action and a `resources` function. Return only entries visible to the current user.
3. **Commit** only after validating inputs and current grants. In a shared operation, recheck `context.access.authorize()` after asynchronous work immediately before writing. In a custom `guest` handler use `ensureCurrentSession()`. See [openCollection](../../sdk/collection.mjs) for revalidation before file replacement. Keep payloads, keys and session tokens out of logs.
4. **Release** leases on completion, cancellation, disconnect and failure. In `close`, stop timers and close connections and files. Host services are trusted Node code with process privileges. The [builder](../../scripts/build-service.mjs) permits external bindings to `devkit:service` and `node:*`. Keep service code and host credentials out of browser assets.

### Cross-workspace calls and capability dependencies

The [traffic proxy](../../plugins/traffic-proxy/service/index.mjs) uses the target's full entry key and an explicit operation list when saving a request as a mock API.

~~~js
const target = 'suyh1/mock-data/workspaces/mock'
export const dependencies = { [target]: ['create'] }
~~~

The target [action table](../../plugins/mock-data/service/actions.json) must allow the `plugin` surface. The UI can use `workspaceGranted(target, 'edit')` for button visibility. In a shared service check `requireTargetPermission(target, 'edit', label)` before calling `managers.service(target).request(...)`. The target rechecks before commit. Never substitute another provider when an entry is disabled, ambiguous or revoked.

Declare package-level dependencies separately in `plugin.json` to control activation. A provider could declare `"provides": [{"id":"palette","version":3}]`. This consumer's secondary tool `tools/preview` can use capability versions 2 through 3.

~~~json
{
  "requires": [
    { "id": "palette", "min": 2, "max": 3, "optional": true, "entries": ["tools/preview"] }
  ]
}
~~~

Use integer versions from 1 to 65535. Optional dependencies can gate only secondary tools and workspaces in the same package. They disappear when the provider becomes unavailable. For required dependencies use `optional: false` and omit `entries`. Missing or incompatible providers, conflicts and cycles block activation. Matching a capability does not grant operation permissions.

## Protocols, runtimes, resources and search

Use the default builders for ordinary tools and panels. For custom builds export `buildPlugin(target)` from the plugin's `build.mjs`, returning a map of package-relative paths to file contents. Optional `prepare()` and `requiredFiles(platform)` hooks prepare and check artifacts. Retain third-party licenses. For non-appearance packages the builder generates `assets.files` from up to 149 asset files. Explicitly list extra browser resources in `webAssets`. Exclude `server/`, `package.json`, native modules and paths outside the package.

- **Protocols and drivers** export `sessionKind` and `openSession(host, options)` as in the [in-memory echo example](../../examples/demo-wire/driver.mjs). Use `terminal` for terminals, `device` with `listDevices` for local devices and `files` with `transferFile` for file sessions. Release resources after session closure and transfer completion. [Display protocols](../../plugins/remote-desktop/plugin.json) use workspace panels and services. Align `sessionProfiles.localRoutes`, `portalAccess` and the action table.
- **Platform variants** select a [native driver](../../plugins/serial-driver/build.mjs) for the running host and a [remote Node runtime](../../plugins/ssh-node/build.mjs) for the remote target. For a runtime, return `nodeVersion` and `nodeSha256` from `runtimeInfo(target)`. Declare `win32-x64`, `linux-x64`, `linux-arm64` and `darwin-arm64` in `targets`. Share the logical identity, entries and grants across variants. Test missing packages, disablement and incompatible targets.
- **Resources and feature extensions** supply [read-only files](../../plugins/linux-manual/build.mjs) in the format expected by the consumer. Services use the package reader for their own signed files or public resource data. Set `workspaces: []` to extend an existing surface, as [terminal tools](../../plugins/terminal-tools/plugin.json) do with `features` and `featureViews` at `terminal.toolbar`.
- **Offline search** uses direct commands and examples declared by business entries. The [search client](../../plugins/task-search/client/index.ts) handles recognition and matching. The [semantic worker](../../plugins/task-search/task-semantic.worker.ts) loads actions and vectors from the `catalog` message and returns the query ID and selection. Keep entries accessible from the catalog when search is unavailable.

### Protocol fields and session controls

Use `choices[].short` for optional labels up to 24 characters. A `summary.format` of up to 160 characters can reference numeric values and choices as `{fieldName}`. If a field cannot be resolved, the host lists the parameters. Paths, user names and passwords never enter the caption. Short enumerations with a `portOverride` can appear above the address. An explicitly entered port takes precedence.

A display component may receive `name`, `endpoint`, `fullscreen` and a `summaryTarget` element for the active session's input mode. Keep the mode in the toolbar when there is no target. Terminal tools may call `view.cells` to convert offsets within a line to terminal columns, `view.mark` to highlight matches in view, `view.hint` for key hints and `view.focus` to return keyboard focus. Call the unsubscribe function returned by `view.watch`, clear marks and remove hints on unmount. Older hosts can still search by line using `lines` and `reveal`.

These presentation fields add no IPC or sharing permissions. The desktop can offer runtime preparation after a failed probe identifies a compatible package for the target architecture. Plugin Manager handles confirmation and installation. Recheck the host after returning to verify the environment.

### Dual-pane file sessions

A file driver can export `fileWorkbench = true` to enable the shared two-pane interface and transfer queue on compatible hosts. Older drivers retain the basic panel. The host serializes calls to `transferFile(session, action, value, file, control)` within a session.

- Return `directory`, `parent` and `entries` for `file-list`. Each entry includes `name`, `path`, `kind` and optionally `size` in bytes and `modified` in milliseconds. Return all children for `complete: true` so recursive copies include every file.
- Return the directory path for `file-mkdir` and reuse existing directories only for `merge: true`. Validate child names for `file-rename` and `file-remove`. Avoid following links during recursion.
- Accept desktop paths or web streams for `file-upload` and `file-download`. Honor the requested name. Report conflicts with status 409 and “目标已有同名文件” unless `overwrite: true` confirms replacement. When available, use `control.signal` for cancellation and `control.progress(bytes)` for the cumulative byte count of the current file.

## Themes and UI extensions

These packages contain declarations and JSON files only. Keep services, client scripts, arbitrary CSS and remote assets out of them. Set `id`, `name` and `surfaces` on each entry. Themes can target the desktop (`desktop`), shared web portal (`portal`) and standalone transfer page (`transfer`). Declare only supported and tested surfaces. The six layout slots currently work on the desktop only.

**Palettes.** Declare `tokensVersion: 1` and the [light](../../plugins/theme-nord/tokens/light.json) and [dark](../../plugins/theme-nord/tokens/dark.json) paths in `contributes.themes`. Both files require `bg`, `surface`, `line`, `muted`, `text`, `accent` and `accent-ink` in `#RRGGBB` form. Each of these pairs requires a contrast ratio of at least 4.5 to 1.

- `bg` / `text`
- `surface` / `text`
- `surface` / `muted`
- `accent` / `accent-ink`

The bundled palettes also use `line-strong` for input edges, `focus` for keyboard outlines, `selection` for selected text and `syntax-*` for code. The desktop draft card uses the active package's dark colors in both modes. Verify ink and disabled labels at 4.5∶1 or better on each surface, and input edges at 3∶1. Run `node --test tests/theme-ui.test.mjs tests/appearance.test.mjs`. For gradients or translucent navigation, also sample the rendered background under the text, including reduced transparency and performance modes.

The optional `finish` and `heading` values describe materials and page titles. The host applies hard shadows to the primary intake and open overlays, keeps gradients outside editors and leaves ordinary tool cards on solid backgrounds. A serif heading leaves controls, table labels and file paths in their usual fonts.

Let the builder extract `themePreviews`. Keep entry IDs stable. Test store previews, cancellation, application, missing themes, separate light and dark choices and system mode. Check grants per entry, surface and installed version on shared surfaces. Test reauthorization after upgrade and verify that revoking one theme preserves the other mode.

**Layouts.** Set `slot`, `mode`, `layoutVersion: 1` and the `layout` path in `contributes.ui`. Use the exact `children` order in the table. Only `overview.widgets` takes an entry-level `read` field. Match it to the layout's `variant` and set an integer `limit` from 1 to 8 in the layout.

| `slot` | `mode` | `component` | `variant` | `children` |
| --- | --- | --- | --- | --- |
| `shell.layout` | `replace` | `frame` | `left`, `right` | `navigation`, `content`, `status` |
| `shell.navigation` | `replace` | `navigation` | `compact`, `spacious`, `top`, `floating` | `entries` |
| `overview.layout` | `replace` | `overview` | `columns`, `stack` | `search`, `actions` |
| `overview.widgets` | `append` | `toolLinks` | `history`, `favorites` | `title`, `links` |
| `tool.card` | `replace` | `card` | `accent`, `plain` | `icon`, `title`, `description`, `actions` |
| `shell.status` | `append` | `counter` | `opened`, `running` | `label`, `value` |

Compare the [favorites entry](../../plugins/ui-favorites-widget/plugin.json) with its [layout file](../../plugins/ui-favorites-widget/layouts/favorites-widget.json). Verify that it reads no favorites before authorization and shows only available entries afterwards. Combine several regions, then replace, undo and disable one at a time. Check that other regions stay intact. Simulate failure of one extension and verify local fallback and retry.

For a combined preview, declare multiple regions in the same package's `contributes.ui`. Each replacement slot accepts one entry. Append slots can hold multiple entries. Check that users can keep an existing region and that entries cannot read history or favorites before consent. Reactivating a disabled package should restore its selection. Uninstalling it should clear the local selection and consent.

The frame controls the side of the navigation. The compact and spacious variants change the row spacing independently. Try both on the right as well as the left and check focus at the last category. The bundled favorites and history widgets show up to six and four available tools respectively. History must never display input. The opened counter includes tool tasks and shared workspaces, excluding Home.

## Focused checks

Run these commands in the plugin repository to check offline SDK imports, workspace factories, service policies and draft recovery. Each covers its own contract. See the [developer guide](../development.md) for full builds, host integration and release checks.

~~~sh
node --test tests/sdk-examples.test.mjs tests/workspace.test.mjs
node --test tests/service-actions.test.mjs tests/workspace-draft.test.mjs
~~~
