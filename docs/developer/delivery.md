# Testing, integrating and releasing plugins

[Back to the developer guide](../development.md) · [简体中文](delivery.zh-CN.md)

DevKit-Plugins owns plugin source, tests, builds and release records. Run commands from the plugin repository root unless marked **DevKit**. Host checks use isolated profiles and require no changes to host source.

## 1. Choose a workflow

| Goal | Version and file handling | Evidence |
| --- | --- | --- |
| Try a new plugin | Set an initial version such as `1.0.0` under `plugins/<id>/`. Leave the release lock untouched | An isolated build succeeds. The host installs, enables and runs the new entries |
| Change a published plugin | Keep its current version and release lock during development. Update bilingual descriptions, help, examples, the matching checklist and tests | Development verification lists changed packages. Existing data and grants behave as intended |
| Edit the guide or the download page layout | Keep package contents, versions and release lock unchanged. Regenerate the files if the generator changes | Documentation checks pass. An ordinary push leaves existing GitHub Release descriptions unchanged |
| Prepare an explicitly requested release | Test the candidate first, then bump affected plugins and prepare the release lock. New plugins keep their initial version | Record strict verification, the release run, the published downloads and actual installation results |

**Check what goes into the package.** The packaged `plugin.json` includes category, platform and bilingual metadata. Even a wording change can alter a digest. After changes to the shared SDK, dependencies or taxonomy, review every change from a full build before deciding which versions to bump.

## 2. Build and check in the plugin repository

Use Node.js 24 and run `npm ci --ignore-scripts` on first setup. Build scripts, tools and services can run local code. Only run trusted source. Start with selected plugins in an empty directory, then check the complete catalog.

**PowerShell**

```powershell
$out = Join-Path $env:TEMP ("devkit-" + [guid]::NewGuid())
npm run build:dev -- "$out" cron-jobs protobuf
```

**Linux / macOS**

```sh
out=$(mktemp -d)
npm run build:dev -- "$out" cron-jobs protobuf
```

Specify at least one distinct directory name under `plugins/`. Use an absolute path to a new or empty directory outside the checkout. The destination itself cannot be a link. The example produces two `.devkit-plugin` files and an unsigned `dev-plugins.json`. Check the paths and SHA-256 values in the output. The command leaves `dist/`, the release lock and guides untouched. A URL in the development catalog does not establish that a file is online.

Run the full checks in order. Resolve any failure before continuing.

```sh
npm test
npm run build
npm run verify -- --development
npm run test:docs
git status --short
```

- `npm test` runs TypeScript checks, Node tests and plugin Vitest cases. Check the automatic host integration output at the end as described below.
- A [full build](../../scripts/build.mjs) with no arguments writes `dist/<package-id>-<version>.devkit-plugin` and unsigned `dist/official-plugins.json`. It updates both READMEs and both `docs/plugins*.md` guides. To regenerate just the guides and README sections, run `npm run docs:update`. Review the diff before committing. A build with selected plugin names does not refresh the full catalog.
- [Development verification](../../scripts/catalog.mjs) checks the search index, versions, sizes, SHA-256, ZIP integrity, entries, assets, service policies and embedded manifests. New packages may have no pin. Existing packages must match the pinned version. A different digest at the same version is allowed and reported as `Development only`. Strict verification requires every package to match the complete release lock.
- The [packager](../../sdk/package.mjs) keeps ZIP member order and timestamps stable. Pin dependencies and normalize line endings in custom builders. Each package allows up to 150 entries, 160 MiB uncompressed and 80 MiB compressed. The signed catalog limit is 256 KiB.

Selecting `serial-driver` or `ssh-node` builds every target of that plugin. The serial driver covers all four host platforms. [SSH Node](../../plugins/ssh-node/runtimes.mjs) packages remote runtimes for Windows x64, Linux amd64 and Linux ARM64. macOS can manage those targets. The first build obtains and verifies the Node.js archives, binaries and licenses. For an offline build, set `DEVKIT_SSH_NODE_DIST_DIR` to a directory containing the three original archives.

## 3. Test real behavior in DevKit

On first setup, also run `npm ci --ignore-scripts` in **DevKit**. The plugin repository's [posttest](../../scripts/test-devkit.mjs) looks for checkouts of `suyh1/DevKit` in `../DevKit` and then `../toolkit`. It checks new, staged and unstaged files under `plugins/` without opening windows. Integration failures fail the test command. Missing checkouts, dependencies or changes can cause a skip. Disabling npm lifecycle scripts also bypasses this step. Check the actual plugin IDs, versions, digests and activation results in the output.

An explicit `npm run test:host` looks in `../DevKit` by default. If the host directory is named `toolkit` or the repositories are elsewhere, set trusted absolute paths. For example, in one PowerShell session, use the following variables.

```powershell
$env:DEVKIT_HOST_REPO = 'D:\code\toolkit'
$env:DEVKIT_PLUGINS_REPO = 'D:\code\DevKit-Plugins'
```

**Run in DevKit.** Each integration run rebuilds from current source. Select plugins by logical directory name, omitting platform suffixes. Choose a command for the scenario.

| Scenario | Command |
| --- | --- |
| Automatic checks missed uncommitted changes | `npm run dev:plugins -- --changed` |
| Changes already committed or shared SDK or builder changes | `npm run dev:plugins -- cron-jobs protobuf`. Substitute the affected plugins |
| Check for `HELLO` after copying the [sample](../../examples/demo-upper) into `plugins/` | `npm run dev:plugins -- demo-upper --run demo-upper hello` |
| Prepare Electron on first use | `npm rebuild electron` |
| Run a local tool and open a workspace from the same package | `npm run dev:plugins -- --smoke mock-data` |
| Explore search and the target plugin interactively | `npm run dev:plugins -- --desktop task-search mock-data` |

Run `--smoke` for desktop interaction changes. Prefix the command with `xvfb-run -a` on headless Linux. Include dependent plugins together. Check controls and long content at 390 and 1360 pixels, actual inputs and outputs, failure and retry. Confirm that Overview matches new entries and that help and commands select the right mode. See the [host integration guide](https://github.com/suyh1/DevKit/blob/main/docs/plugin-development.md#english) for more scenarios.

**Return to the plugin repository** and add checks after a full build based on the affected areas.

| Scope | Commands and checks |
| --- | --- |
| Entries, SDK, taxonomy, packaging or permissions | `npm run test:host` checks the SDK snapshot, host catalog compatibility, strict coupling scan, installation, sharing and protocol contracts |
| Services, persistence or sharing | `npm run test:services` and `npm run test:integration`. Check denial before grants, authorized access, immediate revocation, visitor isolation and recovery |
| Version planning and catalog publication | `node --test tests/release-plan.test.mjs` exercises retries, digest conflicts and catalog recovery in a simulated repository |
| Cross-platform compatibility | Manually run the [compatibility workflow](../../.github/workflows/compatibility.yml) with `host_ref` pinned to a host commit. Inspect Windows x64, Linux amd64, Linux ARM64 and macOS Apple Silicon results individually |
| Live services and desktop and web workflows | Run the [shared services workflow](../../.github/workflows/shared-services.yml) manually with the 40-character host commit SHA. Isolated Linux containers exercise Redis, MySQL, PostgreSQL and Nginx. Four platforms check desktop and shared web flows. Set `DEVKIT_LIVE_SERVICES=1` only in an isolated environment |

For upgrades, retain the previous package, its signed catalog and a separate data copy. Exercise fresh installation, upgrade from the previous release, disable, re-enable, uninstall, failure recovery and retry. Verify that existing data remains readable, unauthorized entries stay hidden and revoked visitors cannot keep writing. Record both commits, platforms, commands, actual enabled plugins, outcomes and reasons for skips. If a trusted host is unavailable, complete standalone checks and list outstanding integration work. Record simulated releases, platform registration and live service calls separately.

## 4. Prepare an official version

Proceed only when a release has been explicitly requested. Use a checkout containing the intended changes and keep experiments and unfinished work out of the full build. Plugins ship independently of host versions and host tags.

1. Review each affected `plugins/<id>/plugin.json`. Use three numeric components such as `1.0.0`. Bump patch for fixes and minor for compatible features. Coordinate contract and data migration changes before a breaking major release. All targets must share a version.
2. Run `npm run release:prepare`. This builds the complete catalog and writes [registry/versions.json](../../registry/versions.json) without uploading. Review `version`, `sha256` and `release` for each physical package and inspect the generated bilingual files.
3. Run `npm test`, `npm run build`, `npm run verify` and `npm run test:docs` in order. Complete the affected integration checks. Omit `--development` for strict verification. If the payload changed after preparation, review the candidate and version again. Never bypass verification by editing a digest manually.
4. Review the intended commit with `git diff -- registry/versions.json` and `git diff --cached`. Commit source, tests, generated guides and release pins together. Record the release commit SHA, permission changes, data compatibility and recovery plan. For a PR, also check the workflow after merging to `main`.

The [batch planner](../../scripts/release-plan.mjs) forms `plugins-YYYYMMDD-<12 hex digits>` from the preparation machine's local date and the new package filenames and SHA-256 values. All platform packages of a plugin share a batch. An unchanged package at the same version retains its download address. Different contents at the same version and downgrades fail.

## 5. Sign, publish and verify downloads

**Manually starting the [plugin workflow](../../.github/workflows/plugins.yml) on the official main branch can publish a public release.** Use the compatibility workflow for testing.

| Trigger | Behavior |
| --- | --- |
| PR | Runs tests, build, development verification and documentation checks |
| Push to `main` without a release lock diff | Runs the same checks without creating a batch |
| Push to `main` with an available previous commit and a release lock diff across the push | Runs strict verification and uploads the `official-plugins` build artifact |
| Manual dispatch | Also runs strict verification and uploads the build artifact. Only the official repository's `main` qualifies for public release |

The publish job accepts only `main` on `suyh1/DevKit-Plugins` and checks that the commit is still the branch tip before writing.

1. The [signer](../../scripts/sign-catalog.mjs) signs the UTF-8 bytes of `JSON.stringify({ schema, plugins })` with Ed25519, verifies the signature against the [repository public key](../../registry/catalog-key.json) and stores a Base64 `signature`. Keep the production private key only in the Actions secret `DEVKIT_CATALOG_SIGNING_KEY`. Coordinate client trust changes before rotating the public key.
2. The workflow generates GitHub build provenance attestations. The [publisher](../../scripts/publish.mjs) checks the candidate and previous signed catalogs, release pins, local packages and historical asset digests before uploading missing packages in a new batch and checking them again. Published package names are immutable.
3. Once batches verify, the workflow updates the [download index](https://github.com/suyh1/DevKit-Plugins/releases/tag/plugin-catalog-v2) and [signed catalog](https://github.com/suyh1/DevKit-Plugins/releases/download/plugin-catalog-v2/official-plugins.json), verifies the published catalog digest and syncs the generated bilingual guides if needed.
4. Read back the published catalog and batches. Check categories, platforms, versions, filenames, sizes, SHA-256 and links. Download a matching catalog and packages into a fresh directory. Verify online installation, offline installation and upgrades in DevKit. Keep the signed catalog with its packages for offline distribution. Keep every referenced batch downloadable.

To check build provenance separately from DevKit catalog verification, run GitHub CLI in the download directory. Substitute the actual filename.

```sh
gh attestation verify mermaid-1.3.0.devkit-plugin --repo suyh1/DevKit-Plugins
```

## 6. Troubleshoot and recover

| Symptom | Action |
| --- | --- |
| `Development only` | Check that the content change is intentional. Continue integration during development and prepare the version before publishing |
| `Bump the plugin version` or `Review the version and SHA-256` | Check versions, embedded metadata, dependencies, line endings and deterministic builds. Look for a premature bump or a missed related package |
| `Incomplete catalog` | Check for a partial build. Compare source folders, platform targets and pinned package IDs. Run a full build and preserve historical records |
| `A newer commit is on main` or the catalog changed during publication | Check the latest commit and remote index. Confirm the intended release scope before retrying. Never overwrite unknown changes |
| A historical asset is missing or its digest differs | Stop publication, retain evidence and inspect existing assets and trusted backups. Never reconstruct a historical batch from a partial set |
| Signed index replacement interrupted | The publisher attempts to restore the verified original bytes and check the digest. Read back the remote asset. If recovery fails or an unknown asset appears, stop retries and retain both errors |
| A published change needs to be undone | Keep the original batch and data backups. Restore the verified behavior in isolation, retest and publish a higher version. Never downgrade or overwrite an existing package |
