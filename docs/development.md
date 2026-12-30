# DevKit plugin developer guide

[简体中文](development.zh-CN.md) · [Repository home](../README.md) · [Plugin catalog](plugins.md) · [User guides](guides/README.md)

Use this guide to build, maintain and ship plugins in **DevKit-Plugins**. If this is your first plugin, [run the two examples](#first-run) and adapt one of them. To add sharing to an existing plugin, start with [a plugin that offers both entry types](#one-plugin-with-a-local-tool-and-a-shared-workspace).

| Question | Guide and examples |
| --- | --- |
| Which category, subcategory and navigation section should I use? | [Categories and navigation](developer/classification.md) |
| Which interface should I use, which services can I call and how do I declare permissions? | [Plugin API reference](developer/interfaces.md) |
| How do I handle files, search, drafts, sessions and complex interactions? | [Recipes and common questions](developer/recipes.md) |
| How do I test, integrate, sign, upgrade and recover a plugin? | [Testing and delivery](developer/delivery.md) |

## Development workflow

| Stage | What to do | How to check |
| --- | --- | --- |
| Design | Describe the user's input, desired result, entry location and who needs access | Every entry has a realistic example and clear access rules |
| Declare | Choose a category, interface and stable IDs. Write `plugin.json` | The primary entry and all secondary entries resolve |
| Implement | Write tools, components, services or appearance assets. Maintain help and matching rules | Business logic and dependencies stay in the plugin repository |
| Verify | Run standalone tests, development builds and relevant host integration checks | You can reproduce success, denial, cancellation and recovery |
| Deliver | Review the scope, prepare independent versions and release pins, and verify the signed catalog and downloads | Fresh installs, upgrades and recovery after failure have verifiable results |

Keep routine changes in this repository. Plugins define their own parameters, UI, business rules, permission declarations, documentation and regression tests. The host loads and validates plugins, dispatches requests and enforces permissions. Use only public interfaces and isolated integration checks across repositories. If a capability is missing, document the inputs, outputs and failure scenarios and propose a general API separately. Avoid importing private host code or adding plugin-specific branches to the host.

## First run

### Set up the environment

Use Node.js 24 and npm. Standalone development requires only the plugin repository. A full build also requires `tar`, plus `unzip` on Linux and macOS. Install locked dependencies in the plugin repository and run the isolated example tests. This step leaves `plugins/` untouched.

~~~sh
npm ci --ignore-scripts
node --test tests/dev-output.test.mjs tests/sdk-examples.test.mjs
~~~

To see the desktop results, run `npm ci --ignore-scripts` in a neighboring [DevKit](https://github.com/suyh1/DevKit) checkout as well. Run `npm rebuild electron` before first using Electron. If the checkouts are elsewhere, set `DEVKIT_HOST_REPO` to the absolute host path in the plugin repository and `DEVKIT_PLUGINS_REPO` to the absolute plugin path in the host repository. Only run trusted source. Build scripts and Node services run with your user privileges.

### Create and run your first plugin

From the root of a **separate development checkout** of the plugin repository, copy the [uppercase tool](../examples/demo-upper) and [greeting panel](../examples/demo-panel) into `plugins/`. The command stops if a destination already exists. Keep practice copies out of commits and release builds.

~~~sh
node -e "const fs=require('node:fs'); for (const id of ['demo-upper','demo-panel']) { const dest='plugins/'+id; if(fs.existsSync(dest))throw Error(dest+' already exists'); fs.cpSync('examples/'+id,dest,{recursive:true,force:false,errorOnExist:true}) }"
~~~

Build into a new or empty directory outside the checkout. Use an absolute path. Choose the command for your platform and a fresh output directory for each run.

~~~powershell
npm run build:dev -- "$env:TEMP\devkit-review-01" demo-upper demo-panel
~~~

~~~sh
npm run build:dev -- /tmp/devkit-review-01 demo-upper demo-panel
~~~

Expect `demo-upper-1.0.0.devkit-plugin`, `demo-panel-1.0.0.devkit-plugin` and an unsigned `dev-plugins.json`. The release lock stays unchanged. Switch to the **host repository** and run these commands. Integration checks rebuild from plugin source, sign with a temporary key, install the packages and clean up the test configuration afterward.

~~~sh
npm run dev:plugins -- demo-upper --run demo-upper hello
npm run dev:plugins -- --smoke demo-upper demo-panel
~~~

The first command should print `demo-upper → HELLO`. The second should run the tool, open a panel showing `Hello, DevKit!` and check both interfaces at widths of 390 and 1360 pixels. On headless Linux, prefix the second command with `xvfb-run -a`. For an interactive preview, replace `--smoke` with `--desktop`.

### Understand the examples

The [tool manifest](../examples/demo-upper/plugin.json) registers the entry in `tools` and declares the repeat count in `desktop[].fields`. Here is the complete [tool.ts](../examples/demo-upper/tool.ts). Validate inputs in the handler even when the form enforces a range.

~~~ts
import { register } from '../../sdk/tool';

register(['demo-upper'], ({ input, options }) => {
  const count = Number(options?.count ?? 1);
  if (!Number.isInteger(count) || count < 1 || count > 5) throw Error('重复次数须为 1 至 5');
  return input.toUpperCase().repeat(count);
});
~~~

Set the count to 2 and enter `hello`. Expect `HELLOHELLO`. Passing 0, 6 or a non-integer directly to the handler should raise an error. Include these cases in your tests when extending the behavior.

The [workspace manifest](../examples/demo-panel/plugin.json) declares `DemoPanel` in `components`. Its [src/DemoPanel.tsx](../examples/demo-panel/src/DemoPanel.tsx) imports only modules allowed by the SDK. This panel has no backend service or visitor grants.

~~~tsx
import { localFileTimestamp } from 'devkit:v1/timestamp';

export default function DemoPanel({ active }: { active: boolean }) {
  return active ? <section title={localFileTimestamp()}>Hello, DevKit!</section> : null;
}
~~~

### Adapt an example

1. Choose the closest template. Start with [demo-upper](../examples/demo-upper) for text processing, [demo-panel](../examples/demo-panel) for an interactive panel or [demo-wire](../examples/demo-wire) for a session protocol. For themes and layouts, see [theme-nord](../plugins/theme-nord) and the [UI extension list](plugins.md#category-experience.layout).
2. Create `plugins/<id>/`. Update the folder name, `id`, `logicalId`, entry declarations, handlers or components, `primaryEntry` and examples together. Entries can have distinct, meaningful local names. Use your folder name as the plugin argument in integration commands and the actual tool entry ID after `--run`.
3. For a production plugin with `components`, add `plugins/<id>` in sorted order to `rootDirs` in [tsconfig.json](../tsconfig.json). Keep `sdk/host` first. Match the component name and the case of `src/<name>.tsx`. Test mounting, interactions and permission changes.
4. Fill in the category and bilingual help as described below, then implement and test the plugin. New plugins can use `build:dev` before they have release pins. Keep the published versions and pins of existing plugins until release preparation.

### From a minimal example to a contribution

The examples above exercise loading and invocation. The full suite also checks help, types and interactions. Return to your regular checkout after the exercise and bring over only your own plugin. Choose files by feature. A basic text tool can run with just a manifest and a handler.

~~~text
plugins/<id>/
├── plugin.json
├── tool.ts
├── tool.test.ts
├── client/index.ts
├── src/<Component>.tsx
├── service/index.mjs
├── service/actions.json
└── build.mjs
~~~

| Applies to | Before committing |
| --- | --- |
| Every plugin | Provide bilingual help, classification, stable entries and the required implementation files. Omit `build.mjs` when a default builder handles the package |
| Each tool | Fill in `name`, `description`, `action` and a string `sample` in its `desktop` entry. Extract testable functions and cover output and boundary cases as in [tool.test.ts](../plugins/mock-data/tool.test.ts). Add `client/index.ts` only for a custom client |
| Each workspace | Set `desktop[].guide.id` to the entry ID. Describe the purpose, scenarios, prerequisites, steps, examples, permissions, storage, tips, related entries and keywords. See the [scheduled jobs manifest](../plugins/cron-jobs/plugin.json) and [help checks](../tests/workspace-guides.test.mjs) |
| Panels and services | Components must pass [strict type checks](../tests/workspace-types.test.mjs). Use the [mount tests](../tests/workspace-render.test.mjs) to cover activation, deactivation and reloading. A `service/index.mjs` implementation also needs an action policy and [operation tests](../tests/service-actions.test.mjs) |

After trimming, the help checks require at least 6 characters each in `tagline` and `storage` and 21 in `summary`. Include at least 2 items each in `scenarios` and `keywords`, 3 in `steps`, and 1 each in `prerequisites`, `playbooks`, `permissions` and `tips`. The `related` array may be empty and must exclude the entry itself. Use `guide.permissions` to explain access. Permission declarations, service policy and host grants enforce it.

## Categories and entry design

Start with the result users get, then identify what they work on. Set `category` to an active subcategory ID. Its parent determines the top-level category. Use `domains` for the objects being processed. Classification, domains, navigation, implementation type and access each serve a distinct purpose.

| Category | Purpose | Current subcategories |
| --- | --- | --- |
| User tasks `task` | Let users complete a task directly | Lookup, Creation, Transformation, Analysis, Verification, Connectivity, Management, Execution, Protection |
| Experience `experience` | Change visuals, layout or interactions | Themes, Interface and layout, Interaction |
| Support `support` | Supply runtime requirements, capabilities or content | Runtimes and drivers, Providers, Resources |

The release page groups plugins by primary category and may omit empty groups. See [Categories and navigation](developer/classification.md) for IDs, category boundaries, domains, tags and available `section` values. Use stable IDs in ID fields. Translated display names are for readers.

| Design question | Configuration | Example |
| --- | --- | --- |
| What does the user get? | `category`, `outcome` | `task.create`, generate test records |
| How is it implemented? | `kind`, `capability`, `apiVersion` | `tool`, `tool-worker-v1`, `3` |
| Which entries does the package contain? | `tools`, `contributes` | `tools/mock-data`, `workspaces/mock` |
| Where does the entry appear? | `desktop[].group`, `id`, `section` | The `data` section under `tools` |
| Who can perform each operation? | Service action table, permissions and actual host grants | Visitors with access can view. Saving also requires `edit` |

### One plugin with a local tool and a shared workspace

In [Mock data and APIs](../plugins/mock-data/plugin.json), a local tool generates data on the user's computer. A shared workspace on the host lets teammates use the same simulated APIs. Both features install together. This excerpt shows only entry and classification fields. Building the plugin requires the full manifest.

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

| Entry | Where users open it | Category and access |
| --- | --- | --- |
| `tools/mock-data` | Local tools → Structured data → Mock Data Generator | Primary entry, Creation. Runs locally |
| `workspaces/mock` | Shared workspaces → APIs and data → Mock service | Secondary entry, Verification. Visitors need access from the host |

The builder combines the top-level `tools` list with `contributes.workspaces`. Each `desktop` row must match the declared group and ID. The `section` field selects a position in that group. An `entryOverrides` record can adjust only a secondary entry's category, domains or outcome. Changing categories does not move entries or grant permissions.

See [tool.ts](../plugins/mock-data/tool.ts) for the local handler. For the shared workspace, register the [panel](../plugins/mock-data/src/MockService.tsx) in `components`, declare `service` and `permissions`, implement the [service](../plugins/mock-data/service/index.mjs) and specify the allowed surfaces and permissions in the [action table](../plugins/mock-data/service/actions.json). Once the host installs, enables and shares the workspace, visitors need basic workspace access for `list` and also need `edit` for `save`. The local tool stays on the desktop. Leave `publicRoute` off if only authorized visitors need access. The example uses it for anonymous calls.

Run `npm run dev:plugins -- --smoke mock-data` in the host repository to check both desktop entries. Separately test service requests from visitors with no grant, read-only access, edit access and revoked access. The desktop check alone does not exercise these permissions.

## Manifests and public interfaces

### Manifest requirements

See [demo-upper/plugin.json](../examples/demo-upper/plugin.json) for a complete example. The builder reads `plugins/<id>/plugin.json` and adds the publisher, format, translations and target platform information. The source manifest, packaged manifest and downloadable signed catalog represent different stages. Let the build and signing tools generate digests and signatures.

| Fields | Requirements |
| --- | --- |
| `id`, `logicalId` | Match `id` to the source directory. Start with a lowercase ASCII letter and use lowercase letters or digits with single hyphens between segments. Limit IDs to 64 characters. Avoid reserved words and system device names. Platform variants share a stable `logicalId` |
| `version` | Use an independent plugin version such as `1.0.0`. Start with a positive major version. Omit leading zeros in all three components |
| `kind`, `capability`, `apiVersion` | Choose a combination from the [API table](developer/interfaces.md). Workspace API 4, tool API 3 and signed catalog format 3 describe different contracts |
| `taxonomyVersion`, `category`, `domains`, `tags` | The current vocabulary version is `"1.0"`. Select one subcategory, one to three domains and up to five optional tags. Avoid duplicates in each list |
| `primaryEntry`, `outcome`, `entryOverrides` | Use a declared `group/local-id` as the primary entry. Describe the result the user gets. Secondary entries can override `category`, `domains` and `outcome` |
| `name`, `description`, `entry`, `input`, `output` | Supply an English version of each field using the `En` suffix. All ten values must be nonempty, single-line text. Use `entry` to tell users where to open the feature |
| `icon`, `desktop` | Choose a supported icon. Configure presentation, inputs, commands and examples per entry. Specify `component` for a workspace when needed |
| `components`, `client`, `service`, `permissions` | Declare fields as required by each interface. Appearance packages use restricted palette or layout assets and cannot load business scripts |

**Keep entry identity stable.** Use `tools/mock-data` inside a manifest. Use a full entry key such as `suyh1/mock-data/tools/mock-data` for cross-plugin references, persistent links and permission bindings. The four segments are publisher, logical plugin, entry group and local name. Different plugins can reuse non-exclusive local names. Resolve ambiguity with the full key. Keep IDs when renaming display labels. Before upgrading, check that existing links, drafts, user data and grants still belong to the original provider.

### Interfaces and file locations

| Feature | Starting point | Constraints |
| --- | --- | --- |
| Text and file processing | [sdk/tool.ts](../sdk/tool.ts) and `tool.ts` | Register tool IDs that match the manifest. Validate options and output size |
| Workspaces and interactions | [Public types](../sdk/host/workspace-v1.d.ts), [export list](../scripts/workspace-exports.json) and `src/` | Use public `devkit:v1/*` modules. Keep business types inside the plugin |
| Services and sharing | [Collection helpers](../sdk/collection.mjs), `service/index.mjs` and `service/actions.json` | Declare surfaces, permissions, read or write access, scope and input limit for each operation. Recheck grants before asynchronous writes |
| Protocols, drivers, resources, rendering and capabilities | [Plugin API reference](developer/interfaces.md) and the relevant `build.mjs` | Check supported platforms and interface combinations. Keep independent features available when optional dependencies are unavailable |
| Themes and UI extensions | [Appearance contract](../sdk/plugin-contract-v2.mjs) and `contributes.themes` or `contributes.ui` | Test light and dark modes, target surfaces, affected regions, undo and recovery from a single extension failure |

Use the repository's [SDK snapshot](../sdk). Sync from a trusted host checkout only for authorized platform contract changes. Routine plugin development does not require `sdk:update`. Check the [API reference](developer/interfaces.md) for combinations currently accepted by the build and installation paths. Some reserved vocabulary groups have no loader yet.

## Tests and documentation

Follow the [offline and LAN guidelines](../AGENTS.md#离线与局域网设计原则). Test shared workspaces without internet access on a non-loopback LAN IP over HTTP. Verify that `window.isSecureContext === false`, then repeat the checks over HTTPS. Detect available APIs for task IDs, file checks and clipboard access. Verify visitor permissions, cancellation, errors and safe alternatives. Never silently downgrade target authentication.

Run focused tests during development. Before committing, run the full checks in the **plugin repository** and verify which plugins were enabled. A full build updates generated documentation. Run `npm run docs:update` separately for documentation changes.

~~~sh
npm test
npm run build
npm run verify -- --development
npm run test:docs
~~~

The automatic `posttest` step detects only uncommitted changes under `plugins/`. If it skips a check, the changes are already committed or only shared code changed, specify the actual plugin directories explicitly in the host repository. Add `--smoke` for UI and interaction changes. With a trusted host available, run `npm run test:host` in the plugin repository after the full build. See [Testing and delivery](developer/delivery.md) for detailed commands, external dependencies and four-platform tests.

Before committing, check each applicable item.

- [ ] Verify ordinary, empty, boundary and invalid inputs, cancellation and retry. Find the actual files after saving or exporting.
- [ ] Test initial installation, disabling, re-enabling, failed upgrades, recovery and uninstallation. Check drafts, existing data and optional dependencies.
- [ ] For sharing, test access denial, read-only access, writes, revocation during a request and renewed grants. Direct visitor calls must enforce the same restrictions.
- [ ] Check narrow and desktop layouts, long paths, large datasets, keyboard navigation and different themes. Include the shared web UI and standalone transfer page where relevant.
- [ ] Verify that expected inputs find new entries and select the right mode. Update the [Overview matching checklist](overview-matching.md), tests and relevant [user guides](guides/README.md). Review both generated READMEs and plugin catalogs.
- [ ] Record actual platforms, commands, cases and outcomes. List checks blocked by missing environments. Keep separate evidence for Windows x64, Linux amd64, Linux ARM64 and macOS Apple Silicon.

## Change and publish

For ordinary source commits, keep the released versions and [registry/versions.json](../registry/versions.json) unchanged. Editing this guide alone creates no new plugin version. Changes to packaged help, categories or permissions may change the package digest. Include affected packages in the next release.

**For an explicitly requested release**, bump the affected plugins, run `npm run release:prepare`, then `node scripts/catalog-release.mjs --prepare`. Review both locks and the generated guides. Complete the [release checks](developer/delivery.md) before pushing. An ordinary manual run only verifies. Follow the [same-sequence recovery instructions](developer/delivery.md) for an interrupted official release.

After publication, verify the [download index](https://github.com/suyh1/DevKit-Plugins/releases/tag/plugin-catalog-v3) and installed versions. Retain referenced historical batches and restorable data backups. When troubleshooting, distinguish development packages, artifacts that passed strict verification and signed packages available online.

---

[Categories and navigation](developer/classification.md) · [Plugin API reference](developer/interfaces.md) · [Recipes](developer/recipes.md) · [Testing and delivery](developer/delivery.md) · [Host integration](https://github.com/suyh1/DevKit/blob/main/docs/plugin-development.md#english)
