# Plugin categories and navigation

[Back to the developer guide](../development.md) · [简体中文](classification.zh-CN.md)

Start with a result the user can verify. For “compress a photo into a smaller file”, the result determines the category `task.transform` and the material determines the domains `["design", "files"]`. To place the tool under Colors and design on the desktop, register a tool entry and set `section: "color"`.

## 1. Choose one subcategory by outcome

Check each branch in order. Choose `task` when the user gets a business result or completes an operation. Choose `experience` for changes to DevKit itself. Choose `support` for requirements, capabilities or materials supplied only to other features. Set `category` to the full subcategory ID. Parent categories are for grouping only.

The following tables cover all three branches and fifteen subcategories in [vocabulary 1.0](../../registry/categories.json). Links open source manifests or test cases.

### User tasks · `task`

| Subcategory ID | Name | What the user gets | Example |
| --- | --- | --- | --- |
| `task.lookup` | Lookup | Existing content or structure to inspect | [Browse a workbook](../../plugins/excel/plugin.json) |
| `task.create` | Creation | New work or data generated from a description, rules or samples | [Generate test records](../../plugins/mock-data/plugin.json) |
| `task.transform` | Transformation | Existing material after formatting, compression, packaging or cleaning | [Package source code](../../plugins/project-archive/plugin.json) |
| `task.analyze` | Analysis | Measurements, differences, trends or causes | [Analyze a SQL query plan](../../plugins/sql-analysis/plugin.json) |
| `task.verify` | Verification | A check against a rule or a simulation for testing | [Check protocol compatibility](../../plugins/protobuf/plugin.json) |
| `task.connect` | Connectivity | A usable session, a transferred file or synchronized data | [Remote desktop](../../plugins/remote-desktop/plugin.json) |
| `task.manage` | Management | Objects, versions, progress or shared team state maintained over time | [Collaborate on documents](../../plugins/documents/plugin.json) |
| `task.run` | Execution | Job, device or service status and execution records | [Schedule a job](../../plugins/cron-jobs/plugin.json) |
| `task.protect` | Protection | Protected, backed up or restored assets, credentials or data | [Protect environment secrets](../../plugins/env-vault/plugin.json) |

### Experience · `experience`

| Subcategory ID | Name | What changes in DevKit | Example |
| --- | --- | --- | --- |
| `experience.theme` | Themes | Common colors, fonts, materials or other visual styles | [Nord](../../plugins/theme-nord/plugin.json) |
| `experience.layout` | Interface and layout | Arrangement or contents of common navigation, panels, cards and workbench areas | [Compact navigation](../../plugins/ui-side-navigation/plugin.json) |
| `experience.interaction` | Interaction | Search, input, screen reader support or other interactions | [Smart search](../../plugins/task-search/plugin.json) |

### Support · `support`

| Subcategory ID | Name | What a consumer receives | Example |
| --- | --- | --- | --- |
| `support.runtime` | Runtimes and drivers | An execution environment, device driver or platform adapter | [Serial driver](../../plugins/serial-driver/plugin.json) |
| `support.provider` | Providers | A callable algorithm, model, connector or service | [Recognition engine fixture](../../tests/taxonomy.test.mjs) |
| `support.resource` | Resources | Passive dictionaries, templates, rules, presets or other assets | [Dictionary fixture](../../tests/taxonomy.test.mjs) |

**Common choices**

- For the same configuration file, reading it is Lookup, explaining differences is Analysis, checking compliance is Verification and restoring a backup is Protection. Exporting a diagnosis as a PDF still belongs under Analysis.
- Opening a working session belongs under Connectivity. Scheduling a job through it belongs under Execution. Maintaining a shared plan belongs under Management.
- Classify a card that displays business metrics by its result. Changing the arrangement of all cards belongs under Interface and layout. The [Linux manual](../../plugins/linux-manual/plugin.json) uses `kind: "resource"`. Its category is `task.lookup` because users consult it directly.

## 2. Declare primary and secondary entries

Set the following fields in `plugins/<id>/plugin.json`. Use the [interface guide](interfaces.md) to choose `kind`, `capability` and `apiVersion`.

| Field | Rule |
| --- | --- |
| `logicalId` | A stable plugin ID for this publisher. Platform variants share the identity, primary entry and classifications. |
| `taxonomyVersion` | Use the string `"1.0"` for the current vocabulary. It has its own version independent of the package, manifest format and API. |
| `primaryEntry` | Choose a registered `group/local-id` that delivers the main outcome. For equally important outcomes use the default launch entry or designate a representative entry. |
| `category`, `outcome` | The primary entry's subcategory ID and a nonempty outcome statement of at most 512 UTF-16 code units. |
| `domains` | Choose one to three distinct IDs from the [domain vocabulary](../../registry/domains.json). Put the main domain first. The others support discovery across domains. |
| `tags` | Up to five distinct registered tags. The [tag vocabulary](../../registry/tags.json) is currently empty. Omit this field or use `[]`. Put commands, aliases and search examples in the relevant `desktop` item. |
| `entryOverrides` | Key overrides by registered secondary paths only. Each can replace `category`, `domains` or `outcome`. Omitted fields inherit plugin values. Supply the entire list when overriding domains. |

**Available domains**

| ID | Domain | ID | Domain | ID | Domain |
| --- | --- | --- | --- | --- | --- |
| `devkit` | DevKit | `code` | Code | `performance` | Performance |
| `collaboration` | Collaboration | `files` | Files | `data` | Data |
| `documents` | Documents | `geography` | Geography | `api` | API |
| `database` | Database | `design` | Design | `operations` | Operations |
| `network` | Network | `devices` | Devices | `security` | Security |

This excerpt from the [image toolkit](../../plugins/image-tools/plugin.json) shows three entries in one package. Compression is primary. Screenshot comparison and icon generation have their own categories.

~~~json
{
  "logicalId": "image-tools",
  "taxonomyVersion": "1.0",
  "tools": ["image-compress", "pixel-diff", "favicon-kit"],
  "primaryEntry": "tools/image-compress",
  "category": "task.transform",
  "domains": ["design", "files"],
  "outcome": "压缩图片",
  "entryOverrides": {
    "tools/pixel-diff": { "category": "task.analyze" },
    "tools/favicon-kit": { "category": "task.create" }
  }
}
~~~

This manifest overrides only the categories. Both secondary entries inherit the primary domains and outcome statement. When writing a new plugin with different outcomes, override `outcome` too so users can search for each result. Internal actions such as preview, save and cancel need no category.

## 3. Choose a registration group and navigation section

The [entry group vocabulary](../../registry/entry-groups.json) and [SDK](../../sdk/plugin-contract-v2.mjs) define eight groups. Packages also have to pass [host validation](https://github.com/suyh1/DevKit/blob/main/server/plugin-catalog.mjs).

| Group | Usage |
| --- | --- |
| `tools` | Local tools. The builder copies the top-level `tools` of a tool plugin into `contributes.tools`. If you set both lists, match their contents and order. |
| `workspaces` | Workspace plugins default to one entry named after the plugin ID. Tool plugins can add workspaces via `contributes.workspaces`. Visitors also need a service, permissions, declared operations and host authorization. |
| `protocols`, `features` | Connection protocols and feature entries respectively. Current resource plugins register through `features`. |
| `themes`, `ui` | Arrays of theme and interface extension objects respectively, managed in Settings → Appearance. |
| `providers`, `resources` | Defined in the vocabulary and SDK. The current host rejects packages using these contribution groups. Declare capability dependencies with `provides` and `requires`. |

Each group allows up to 128 entries. Start a local ID with a lowercase ASCII letter and use lowercase letters, digits and single hyphens between segments. The maximum length is 64 characters. Avoid `core`, object prototype names and [host-reserved entries](https://github.com/suyh1/DevKit/blob/main/shared/workspace-plugins.mjs). Local IDs must be unique within their group in one logical plugin. Use a full entry key such as `suyh1/image-tools/tools/pixel-diff` for persistence and cross-plugin references. Keep it stable when changing names and categories.

The optional `desktop` array accepts up to 128 items. Each `group` and `id` pair must match a declared tool or workspace and may appear only once. The `section` selects a location within that group.

| `group` | `section` and location | Fallback for new entries with a missing or unknown section |
| --- | --- | --- |
| `tools` | `data` Structured data, `code` Code and queries, `encode` Encoding and parsing, `text` Text and matching, `utility` Time and numbers, `security` Security and identifiers, `color` Colors and design | `text` |
| `workspaces` | `dev` Projects and development, `api-data` APIs and data, `ops` Operations and infrastructure, `collab` Collaboration and documents | `ops` |

For example, all three image toolkit entries use `color` in `tools`. Using `task.analyze` as the `section` would put a new tool under Text and matching. Check the location in the UI and refer to the [section definitions](https://github.com/suyh1/DevKit/blob/main/src/catalog.ts) and [registration logic](https://github.com/suyh1/DevKit/blob/main/src/desktop-entries.ts). Sections, categories and domains grant no access.

## 4. Check filters, downloads and vocabulary changes

- **The host catalog** groups platform variants by publisher and logical ID. Both primary and secondary entries can match. Category and domain must match on one entry. The image toolkit appears in three separate category searches and counts once in the combined result.
- **GitHub downloads** group packages by their `category` and order both levels by their respective `order` values. Platform variants have separate downloads. Secondary entries do not create duplicate listings. The [catalog release](https://github.com/suyh1/DevKit-Plugins/releases/tag/plugin-catalog-v3) links to README subcategories. Batch releases list changed packages. Large batches link to the full index. Empty groups are hidden. No current official plugin uses `support.provider` or `support.resource` as its primary category.
- **Vocabulary maintenance** starts with existing boundaries. New formats and technologies usually fit an existing category. If none fits, document the outcome, the two closest alternatives and why each falls short. Include names in both languages, definition, boundary, order, status, parent, positive examples and counterexamples. Preserve IDs on rename. Use `deprecated` and `replacements` for retired entries. Avoid cycles and never reuse IDs. Increment the vocabulary minor version for compatible additions and the major version for splits, removals and changes in meaning or hierarchy. See the [vocabulary change rules](../architecture-v3.1.md#55-新插件与词表演进).

Run these commands from the plugin repository root. The first resolves the three entries from source. Substitute your own plugin directory name for `image-tools` to inspect it. The second checks classification and download grouping.

~~~sh
node --input-type=module -e "import { descriptors } from './scripts/descriptors.mjs'; import { entries } from './sdk/plugin-contract-v2.mjs'; console.table(entries((await descriptors()).find(p => p.id === 'image-tools')))"
node --test tests/taxonomy.test.mjs tests/downloads.test.mjs
~~~

After changes, run `npm run docs:update` and `npm run test:docs` to refresh and check generated pages. The [classifier](../../scripts/taxonomy.mjs) rejects unknown, deprecated and incorrectly nested references. Categories and translations are embedded in packages. Follow the [delivery guide](delivery.md) to version changes to a published package.
