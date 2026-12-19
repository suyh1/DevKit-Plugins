# Plugin recipes and common questions

[Back to the developer guide](../development.md) · [简体中文](recipes.zh-CN.md) · [Plugin API reference](interfaces.md) · [Testing and delivery](delivery.md)

## Find an entry from Overview and pass input to it

Suppose the user types `大写示例 hello`. The [demo-upper](../../examples/demo-upper/plugin.json) tool lists `大写示例` in `commands`, so the tool receives the argument `hello`. A workspace receives the full command in `seed.text`. For example, [source project archives](../../plugins/project-archive/plugin.json) uses it to select a compression level.

| Goal | Where to implement it | How to check it |
| --- | --- | --- |
| Open by name or alias | `desktop[].name`, `aliases` | Test exact aliases. Avoid common words that would obscure other entries. |
| Pass arguments | `commands` | Match a literal prefix followed by a space or tab and arguments. Check paths, spaces and mode selection. |
| Suggest queries to try | `examples` | Record matching inputs, similar inputs that should fail to match and expected entries in the [matching checklist](../overview-matching.md). |
| Prefill an entry when it opens | Use `sample` and `fields` for tools and `useInputSeed` for panels. | Remounting after a retry or cancellation should never apply the same input twice. |

Each entry accepts up to 32 `commands` and 32 `examples`. Each must be a nonempty single line of at most 120 UTF-16 code units. Use `aliases` for complete alternative names. Avoid broad single-character prefixes for commands that accept arguments.

The target plugin owns its direct commands and examples. [Offline smart search](../../plugins/task-search/client) handles content recognition, query interpretation and semantic ranking. Try the same inputs with the search provider enabled and disabled. Users must still be able to open the plugin through the catalog when semantic matching is unavailable. For an interactive check, run `npm run dev:plugins -- --desktop task-search mock-data` in the host checkout. Replace the last directory name with your target plugin.

Search maintainers can check the vector cache with `node plugins/task-search/index.mjs --check`. The host integration test in `tests/task-semantic-host.test.tsx` lists missing phrases from the active desktop catalog. Save those phrases in a JSON array of strings and run `node plugins/task-search/index.mjs --extend phrases.json` to embed only the additions. Run `node plugins/task-search/index.mjs --rebuild` only when needed, such as after changing the local model. This rewrites the vectors for existing phrases in [action-vectors.json](../../plugins/task-search/assets/action-vectors.json). Adding an entry does not require rebuilding the model each time. Include affected packages in the release.

## Extend a text tool to handle files and reports

Declare input and presentation options in `desktop` first. For a custom UI, set `client: true` in the manifest and use local tool IDs as keys in the `tools` object in `client/index.ts`. The worker processes data. The UI supplies arguments, displays previews and handles user actions.

| Goal | Fields or methods | Reference implementation |
| --- | --- | --- |
| Analyze two inputs and export a report | Use `analysis.ext`, `analysis.second` and `analysis.sampleTarget`. Set `largeFile` and the `table` fields `label`, `columns` and `details` as needed. | [Frontend performance](../../plugins/frontend-performance/plugin.json) |
| Keep options when switching modes | Set a field's `area` to `input`, `output` or `toolbar`. Use `hideWhen` to control visibility. Return updated options from `changeOption(previous,key,value,result)` and configure the current form with `reportOptions(options)`. | [Protobuf](../../plugins/protobuf/client/index.ts) |
| Customize results and hand off to another tool | `Report` receives `text`, `source` and `options`. List target tools in `destinations`. The receiver adapts parameters with `receive`. | [SQL reports](../../plugins/sql-analysis/client/index.ts), [receiving input and file options](../../plugins/code-format/client/index.ts) |
| Choose files and name exports | Use `file.accept`, `table`, `Fields`, `ResultFields`, `onPick` and `exportSuffix`. Text parsers can set defaults with `fileOptions(fileName)`. | [Workbooks](../../plugins/excel/client/index.ts), [Parquet](../../plugins/parquet/client/index.ts) |
| Compare images and show previews | Use `file.image`, `second`, `Header` and `Preview`. For custom styles set `styles: true` and supply `client/ui.css`. | [Images](../../plugins/image-tools/client/index.ts), [fonts](../../plugins/font-inspector/client/index.ts) |
| Draw in the browser | Handle `input` and `options` in `runClient`. Load `webAssets` through `assetUrl`, respond to `signal` and release cached data in `dispose`. | [Diagram client](../../plugins/mermaid/client/index.ts), [packaging dependencies and licenses](../../plugins/mermaid/build.mjs) |

Pin third-party dependencies in the plugin repository and retain licenses. The default [tool builder](../../scripts/build-tool.mjs) bundles the worker into a standalone module and uses `libraries` to collect dependency licenses and notices. Keep files in the current session and exclude original files from workspace exports. Test switching files, empty and oversized files, switching modes and back, disabled destination plugins, exported contents and narrow screens. For the full tool regression suite, run `node scripts/dev-regression.mjs tool-plugins` in the host checkout.

## Preserve drafts across plugin changes

Workspace editors can accept an optional `draftSession` prop. The host keeps editor state in memory separately for each session, plugin and workspace. Editors must still verify current permissions, the resource ID and the saved revision. The same visitor can resume editing after reauthentication if their grants are unchanged. Explicit sign-out, a different visitor, changed permissions or closing the page ends retention. Keep drafts out of local storage, logs and plugin packages.

- Use `useDraftEditor` from the [workspace draft API](../../sdk/workspace-draft.ts) for forms where `null` means closed. Set the value to `null` on cancellation or successful save. See [scheduled jobs](../../plugins/cron-jobs/src/CronJobsWorkspace.tsx).
- In a complex editor, read a compatible draft during initialization with `draftSession?.read<Draft>('review-v1')`. Call `useWorkspaceDraft` on every render with the same schema ID and an object containing `resource` and `data`. Keep the resource ID and original revision. Ask the user to review conflicts. If several drafts coexist, separate them by resource within `data`. Pass `null` when nothing has changed. Change the schema ID when the format becomes incompatible.
- If direct saving is safe, provide an asynchronous `save` callback. Return `true` only after a successful write. If the user chooses to save before a plugin change and saving fails, the host blocks that change. For actions that execute jobs or send data, omit the callback and allow the session to retain the input. If a plugin uses only `useBeforeUnload`, the host can prompt the user to cancel a change in plugin management and return to editing. After an external replacement, the host cannot restore data the plugin never provided.
- Use `useInputSeed` to accept text from Overview. Components handling input directly should call `seed.consume?.()` after processing it so canceling and remounting does not reopen the same input.

Run `node --test tests/workspace-draft.test.mjs tests/env-vault.test.mjs` to check component replacement, revocation, saving and retries. In the host checkout, run `node scripts/smoke-portal.mjs --plugins-only` to check the shared page on slow connections, disconnection, reauthentication and plugin deactivation.

## Describe configuration files and recovery

Store persistent data in the directory supplied to the service. Keep the installed package intact and host-specific absolute paths out of the manifest. To explain files to users, add `configGuide` to `plugin.json`. See the [traffic proxy](../../plugins/traffic-proxy/plugin.json). Use `folder` and `title` to identify a directory and its purpose. Map file names to descriptions in `files`. If restoring settings may restart tasks or affect connections, use `restoreNotice` to explain what users should check first.

A plugin can document 1 to 8 distinct directories with 1 to 24 file descriptions each. Limit the title to 80 characters and each description and recovery notice to 240. Omit the field if there is nothing to describe. These descriptions confer no read or write access.

Before upgrading, copy previous data into an isolated directory. Test reads, migration, repeated startup, interrupted writes and recovery. Preserve the data version and a copy from before migration. If the format is unknown, leave the original files intact and give users a recovery path. Services must still check current grants after restoration.

## Give visitors access to a workspace

Start with the [minimal action table](interfaces.md#minimal-action-table) to decide which surfaces may call each operation. Check these cases before enabling access.

- **Permission changes** affect the entries and editable resources a component receives. Show only currently authorized actions. The host must recheck each request. Try submitting a save directly as a read-only visitor. In a separate test, revoke write access while a save is pending. Verify that both files and database records remain unchanged.
- **Related actions** belong in the destination workspace's `shortcuts`. Specify `from`, `action` and `label`. For `create`, reference a `permission` on the destination entry. For `open`, you may set a fixed `prefix`. The shortcut appears only when both workspaces are accessible. Each `invitePaths` rule accepts a fixed path prefix and a type of `uuid` or `ipv4`. See the [mock service](../../plugins/mock-data/plugin.json).
- **Standalone service** settings for shareable workspaces in signed declarations use `DEVKIT_SHARE_<WORKSPACE>` and `DEVKIT_<WORKSPACE>_<PERMISSION>`. Uppercase both names, replace `-` with `_` and replace `/` with `__`. For example, `DEVKIT_PROJECT_ARCHIVE_CREATE` and `DEVKIT_PROJECT_ARCHIVE_DOWNLOAD` control creation and download respectively. Name collisions are rejected. Check the host's registered workspaces and grants before reusing configuration from an earlier provider.
- **Sessions and protocols** use `sessionProfiles` for names, ports, `tips` and field ranges. Use field keys as CSV headers. Changes to fields marked `identity` require fresh credentials. In a display protocol, `secondary.platform` selects the additional session target and `displayPort` holds a user-specified port. See the [connection guide in Chinese](../connections.zh-CN.md) and [remote desktop](../../plugins/remote-desktop/plugin.json).
- **Protocol grants** use `portalAccess` to associate a registered `features` or `protocols` entry with its source workspace, `grants` and `routes`. Connection protocols use `lan-hosts`. Declare additional grants in `permissions` and align the action table, `localRoutes` and portal operations. Check the caller's identity and authorization for the requested resource independently of routing. See the [protocol integration tests](../../tests/protocols.host.mjs). Run `node scripts/dev-regression.mjs sessions` in the host checkout to check desktop sessions.

## Troubleshoot development issues

| Symptom | What to check first |
| --- | --- |
| `invalid primaryEntry` | Compare the merged `contributes` with `group/local-id`. A full entry key or display name is invalid here. |
| `unregistered categories` | Choose an active subcategory. Check overrides and domains against the [vocabulary](classification.md) too. |
| `Desktop entry must belong to its plugin` | Compare `group` and `id` with the tool list and workspace contributions in this package. |
| A workspace opens locally but visitors cannot see it | Check the enabled revision, service, `portal` surface in the action table, visitor's workspace grants and current session. Keep anonymous routes closed during troubleshooting. |
| Local packaging succeeds but type checking fails | Check `components` file names, `rootDirs`, the [public types](../../sdk/host/workspace-v1.d.ts) and the [allowed exports](../../scripts/workspace-exports.json). |
| Automatic integration missed a plugin | In the host checkout run `npm run dev:plugins -- mock-data`, replacing the example with your actual directory name. Check environment variables and dependencies, then complete the checks in the [delivery guide](delivery.md). |

When platform maintainers need to update the public API, set `DEVKIT_HOST_REPO` to the absolute path of a trusted checkout. Run `npm run sdk:update` in the plugin repository, inspect each SDK change, then run a full build and `npm run test:host`. Use `npm run audit:host` for a strict host coupling check. Keep exemptions and test baselines intact.

## Appendix · Practice text transformation locally

Use this SDK 1 exercise to test a plain text algorithm. Its package cannot be installed directly as an official signed plugin. For a desktop entry, follow the [tool API 3 walkthrough](../development.md#first-run) and connect the transformation to `register`.

After installing dependencies as described in the README, run this command in the repository root. It creates `my-tool/` in the current directory and stops if the directory already exists to protect your source.

```sh
npm run plugin -- create my-tool
```

Edit `my-tool/index.mjs` to trim each line, remove empty lines and keep the first occurrence of each remaining line.

```js
export function transform(text) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  return [...new Set(lines)].join('\n');
}
```

`transform(text)` accepts a string and returns a string or a promise resolving to one. Each invocation of `dev` reloads the entry. See [examples/unique-lines](../../examples/unique-lines) for the full example.

```sh
npm run plugin -- validate my-tool
npm run plugin -- dev my-tool "  hello  "
npm run plugin -- build my-tool
```

Expect `hello`. After building, check `my-tool/dist/my-tool-1.0.0.devkit-plugin` and the SHA-256 printed in the terminal. Run `npm test` to cover Chinese text, duplicate lines, Windows line endings, manifest errors and prohibited package paths.

### Local text tool fields

| plugin.json field | Contract |
| --- | --- |
| id | Start with a lowercase ASCII letter. Use lowercase letters, digits and single separating hyphens. Maximum 64 characters. Official IDs are reserved. |
| name | Display name of 1 to 80 characters |
| version | Independent major, minor and patch numbers starting at 1.0.0 |
| apiVersion | Number 1 |
| kind | `text-tool` |
| entry | `index.mjs`, a self-contained ES module |
| permissions | Empty array |

`validate` checks the manifest and entry file. `dev` executes code and checks the return value. The empty permissions array describes the interface only. Development commands run with the current user's Node.js privileges and provide no sandbox. Run only reviewed source. The packager reads just these two regular files, each limited to 1 MiB. Bundle dependencies on other local files into one entry first. Development packages never enter the official catalog automatically.
