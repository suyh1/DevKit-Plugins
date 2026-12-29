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
- A [full build](../../scripts/build.mjs) with no arguments writes `dist/<package-id>-<version>.devkit-plugin` and unsigned `dist/catalog-candidate.json`. It updates both READMEs and both `docs/plugins*.md` guides. To regenerate just the guides and README sections, run `npm run docs:update`. Review the diff before committing. A build with selected plugin names does not refresh the full catalog.
- [Development verification](../../scripts/catalog.mjs) checks the search index, versions, sizes, SHA-256, ZIP integrity, entries, assets, service policies and embedded manifests. New packages may have no pin. Existing packages must match the pinned version. A different digest at the same version is allowed and reported as `Development only`. Strict verification requires every package to match the complete release lock.
- The [packager](../../sdk/package.mjs) keeps ZIP member order and timestamps stable. Pin dependencies and normalize line endings in custom builders. Each package allows up to 150 entries, 160 MiB uncompressed and 80 MiB compressed. V3 signs each logical plugin separately. Its variants belong to the same receipt.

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
2. The first command verifies the published signed snapshot online, regroups all pending packages, and prepares both locks and the guides. The second command can recheck this draft independently. Repeated preparations keep the same sequence. Run the host checks in section 3.

```sh
npm run release:prepare
node scripts/catalog-release.mjs --prepare
npm test
npm run build
npm run verify
npm run test:docs
node scripts/catalog-release.mjs --check
node --test tests/rehearse-release.mjs
git diff -- registry/versions.json registry/catalog-release.json registry/catalog-predecessor.json registry/catalog-history.json
git diff --cached
```

3. Review the package pins, catalog lock, bilingual guides and source changes together. Record compatibility, grants and recovery steps. Keep both locks in one push to `main`. Never edit digests manually. If package contents change, rebuild and recheck the plan before pushing.

The [batch planner](../../scripts/release-plan.mjs) records the package version, digest and release in [registry/versions.json](../../registry/versions.json). It groups changes in batches of at most 800 files, keeps variants together, and derives the tag from the local preparation date and the changed filenames and digests. Published URLs are immutable. Updating only catalog metadata requires no synthetic package version bump.

The [catalog planner](../../scripts/catalog-release.mjs) records the sequence, predecessor and canonical digests of the pins and complete candidate in `registry/catalog-release.json`. A repeat preparation of the same candidate keeps its sequence. Sequence 1 starts from the reviewed 77-package lock. For that bootstrap only, run a full build and prepare the catalog lock directly. Leave the package pins unchanged.

### Withdraw and relist a plugin

Remove the complete logical plugin and all its platform variants from the candidate. Migrate, upgrade or withdraw any remaining required consumers in the same release. Editing download notes alone leaves the signed catalog unchanged. To relist, restore the publisher, logical ID, physical IDs and target sets with one strictly higher version for every variant.

Before preparing the release, create `registry/catalog-changes.json` locally. This fictional example assumes that the public sequence is 2. Use the actual next sequence and state the reason and dependency impact. Use `relist` for a return.

```json
{"sequence":3,"actions":[{"action":"withdraw","publisher":"suyh1","logicalId":"demo-upper","reason":"Maintenance paused / 暂停维护","dependencies":"All consumers migrated / 已迁移全部使用方"}]}
```

Run the preparation, verification and rehearsal above. Move the local input aside when finished. Use a new declaration for the next change. Starting with the first such change, review and commit the generated `registry/catalog-history.json` with both locks, the predecessor, sources and guides. It records versions, digests, original URLs and platforms. Preserve the published history in full. Its digest is part of the release lock. Before pushing, drafts may be regenerated from the published predecessor. Unapproved removals, incomplete variants, unresolved requirements, identity changes and downgrades fail verification.

Ordinary withdrawal preserves existing installations and work data. Refreshed online and managed offline catalogs stop distributing the item. Users can explicitly import older V3 media. Disconnected devices may still have an older view. To restore old behavior, ship a higher package version at a higher sequence. Keep historical packages, references and sequence numbers intact.

### Rehearse the plugin lifecycle with the host

Install dependencies in both checkouts. In the plugin repository, run `npm run build` and `npm run verify`. When the candidate matches its release lock, run `npm run test:lifecycle`. The default host is the sibling `DevKit` checkout. Set `DEVKIT_HOST_REPO` to a trusted absolute path to use another checkout. This exercise uses the development host, ephemeral keys, disposable profiles, a simulated release repository and a loopback library. The production signing gate continues to use the pinned released host.

Starting with the locked inventory, the exercise adds, upgrades, withdraws and relists a fictional plugin. It then rolls back offline, reopens the profile and checks that bulk update skips that version. Finally, it ships the known behavior at a higher version and verifies the disabled preference, historical bytes, selection on all four platforms and zero writes on repeat publication. It needs no production signing key and leaves the public catalog untouched.

## 5. Sign, publish and verify downloads

From sequence 2, include the last published lock in `registry/catalog-predecessor.json`. Only a verified single increment pushed to the official main branch starts a new [release](../../.github/workflows/plugins.yml). Ordinary manual runs only verify.

1. Strict verification checks the entire candidate against the lock. The [isolated rehearsal](../../tests/rehearse-release.mjs) tests retries and forward recovery with temporary keys and a simulated repository. Before signing, the release build runs `node scripts/validate-host-candidate.mjs` against a pinned DevKit release. It uses a temporary key to exercise both the online and offline readers on the complete candidate and checks each declared platform. A missing host, incompatible package or ambiguous dependency stops the release. The signing job rechecks the exact bytes and the release lock.
2. Only the [signing step](../../scripts/sign-catalog.mjs) receives the Actions secret `DEVKIT_CATALOG_SIGNING_KEY`. It signs each group of variants and the current head separately with Ed25519, then verifies them with the [repository public key](../../registry/catalog-key.json). The [V3 protocol](../../sdk/plugin-catalog-v3.mjs) covers the schema, object type and complete body as UTF-8 JSON bytes. Each authenticated parent binds the digest, size, location, type and count of its children. Unchanged objects keep their URLs.
3. GitHub generates provenance in groups of up to 400 new files. The [publisher](../../scripts/publish.mjs) checks historical assets and local package hashes, uploads missing new assets and verifies the immutable snapshot before switching the [signed head](https://github.com/suyh1/DevKit-Plugins/releases/download/plugin-catalog-v3/catalog-head.json). It then reads the public head and its complete tree again.
4. From the [download index](https://github.com/suyh1/DevKit-Plugins/releases/tag/plugin-catalog-v3), save the desired packages alongside the corresponding `plugin-catalog-v3.json` in a fresh directory. Keep the original filename. This file contains independently signed receipts. Check categories, versions, platforms, sizes, hashes and download addresses. Test online installation, offline installation and upgrade in DevKit 4.0 or later. Retain every batch referenced by an active snapshot.

### Catalog limits

Run `npm run build` or `npm run verify` for a V3 estimate with a temporary key. The official signer measures the actual sequence and all referenced objects, including reused pages. Both logs show usage and limits, with a warning at **70%** of each limit. Sizes use compact UTF-8 JSON. The preview can differ slightly when sequence numbers or reused references differ.

| Log field | Limit and interpretation |
| --- | --- |
| `count`, `objects` | Up to 10,000 physical packages including platform variants, and 4,096 index and page objects combined |
| `offline`, `total` | The offline library and the complete online snapshot must each fit in 64 MiB. The snapshot includes the signed head, index and object keys |
| `head`, `page`, `index` | 16 KiB for the head, 256 KiB for the largest page and 64 KiB for the largest index node. The page split target is 128 KiB |
| `depth`, `children` | Up to four index levels and 128 child references per node. A single root page has depth zero |
| `receipt` | 192 KiB per signed logical plugin, including all platform variants |
| `batch` | Up to 800 packages per release batch. The log counts current references to each batch and lists unassigned packages separately. Historical releases may contain more files than the current catalog references |

For a large receipt, inspect the named logical group, its share of the offline library, the largest field across its variants and the largest `contributes` section. Reduce repeated metadata in the source declarations, keep variants together and rebuild. At 10,001 packages, defer additions or use reviewed withdrawals. More batches cannot lower the active count. For higher limits, first verify compatibility in supported readers. Keep historical batches intact. The 80 MiB limit on each package archive is independent.

### Archive retention and rollback

Use `npm run release:inventory` for a read-only audit. The [maintenance workflow](../../.github/workflows/release-maintenance.yml) checks every retained snapshot, including all references, before proposing any cleanup. It protects sequences 1 and 2, pinned milestones, the last 30 sequences, at least 90 days, the previous distinct version of each active plugin and the last listed snapshot for at least 180 days after withdrawal. Archive links may expire. Save both the packages and their matching offline receipts. Build and signed handoff artifacts last 30 days.

The weekly audit is read-only by default. Review the exact plan, then enter its SHA-256 as `plan_digest` on main to retire eligible assets. Scheduled deletion requires the repository variable `DEVKIT_AUTO_RETIRE=true`. Changes to main, the published head or the inventory invalidate approval. At most 40 deletes run under the publication lock, with archived releases retired before unreachable members. Keep source tags. After interruption, audit again. See the [cross-repository design and recovery procedure](release-lifecycle.zh-CN.md).

## 6. Troubleshoot and recover

| Symptom | Action |
| --- | --- |
| `Development only` or package verification fails | Compare the version, package contents, metadata, dependencies, line endings and deterministic build output. Bump each changed package before release |
| Incomplete catalog or stale plan | Rebuild the entire catalog. Compare source IDs and platform variants with both locks. Review any unintended change before preparing again |
| An upload stopped before the head changed | Check the immutable files and digests. Retry the failed jobs for the same commit while it is still current. Matching files are reused |
| The head upload lost its response | Read back the current sequence and digest. A retry recognizes the same bytes. A missing head can be repaired from the fully staged snapshot for the same sequence |
| A different head, newer commit or missing historical package appears | Stop, retain evidence and compare the previous signed snapshot with trusted backups. Do not overwrite unknown changes or reconstruct a partial historical batch |
| The published result needs correction | Keep all existing snapshots. For a metadata-only repair after a verified publication, run `node scripts/catalog-release.mjs --prepare --advance` once and repeat strict checks. For a package change, restore the intended behavior in a higher package version. Never republish a lower sequence or version |

### Resume an interrupted official release

Check the public head, original run and predecessor. Retry failed jobs on the same commit first. If main has advanced with identical candidate, pins, public key and predecessor, dispatch on official main with the original `recover_run_id` and `recover_sequence`. Reuse signed artifacts and verify provenance. Only select `restart_unsigned` for an unfinished signing step with no new release assets and verified build inputs. Stop on unexplained changes. New package downloads are checked before and after the head switch. Release links use the original release commit.

If the initial push failed while checking the predecessor, before signing or publishing any new assets, a direct follow-up commit can request a retry with a `Retry-Unsigned-Catalog: <sequence> <original run ID>` Git trailer. Reserve this for a repair to the reader and release entry points. Review the diff, locks and original run before pushing. The workflow verifies the exact failed step, predecessor and live head, then compares the rebuilt candidate and every package against the original build before signing, attesting and publishing. Do not use this path if signing started, the original artifacts expired, inputs changed or incremental releases exist.
