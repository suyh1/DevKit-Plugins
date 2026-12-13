import { execFileSync } from 'node:child_process';
import { createHash, verify } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { batchNotes, releaseNotes } from './downloads.mjs';
import { catalogTag, legacyTag, readJson } from './descriptors.mjs';
import { missingAssets, planReleases } from './release-plan.mjs';

const repo = 'suyh1/DevKit-Plugins';
const catalog = 'dist/official-plugins.json';
const filename = 'official-plugins.json';
const digest = data => 'sha256:' + createHash('sha256').update(data).digest('hex');

function verified(bytes, publicKey) {
  const { schema, plugins, signature } = JSON.parse(bytes);
  const data = Buffer.from(JSON.stringify({ schema, plugins }));
  if (![1,2].includes(schema) || !plugins?.length || !verify(null, data, publicKey, Buffer.from(signature, 'base64')))
    throw new Error('Invalid signed catalog');
  return plugins;
}

// No release writes until all local digests and all historical references are checked.
export async function publish({ gh, commit, bytes, publicKey, pins, load = readFile }) {
  const api = endpoint => JSON.parse(gh('api', 'repos/' + repo + '/' + endpoint));
  function latest() {
    if (api('commits/main').sha !== commit) throw new Error('A newer commit is on main');
  }
  function release(tag) {
    try {
      const data = api('releases/tags/' + tag);
      if (data.draft || data.tag_name !== tag) throw new Error('Unexpected release: ' + tag);
      return data;
    } catch (error) {
      if (!/HTTP 404/.test(String(error.stderr))) throw error;
    }
  }
  const assets = data => JSON.parse(gh('api', '--paginate', '--slurp',
    'repos/' + repo + '/releases/' + data.id + '/assets?per_page=100')).flat();
  latest();
  const plugins = verified(bytes, publicKey);
  if (JSON.parse(bytes).schema !== 2) throw Error('Expected signed schema 2');
  const index = release(catalogTag);
  const catalogAsset = data => data && assets(data).find(a => a.name === filename);
  const oldIndex = catalogAsset(index);
  const previousIndex = oldIndex || catalogAsset(release('plugin-catalog') ?? release(legacyTag));
  if (!previousIndex) throw new Error('Cannot verify previous catalog');
  const previousBytes = gh('api', 'repos/' + repo + '/releases/assets/' + previousIndex.id,
    '-H', 'Accept: application/octet-stream');
  const previous = verified(previousBytes, publicKey);
  if (oldIndex && oldIndex.digest !== digest(previousBytes)) throw new Error('Previous index digest mismatch');
  const ids = new Set(plugins.map(p => p.id));
  if (ids.size !== plugins.length || Object.keys(pins).some(id => !ids.has(id)))
    throw new Error('Duplicate or incomplete catalog');
  const batches = planReleases(plugins, pins, previous);
  const pending = [];
  for (const [tag, items] of batches) {
    const current = release(tag);
    const missing = missingAssets(tag, items, current ? assets(current) : []);
    for (const item of items) {
      if (digest(await load('dist/' + item.filename)) !== 'sha256:' + item.sha256)
        throw new Error('Checksum mismatch: ' + item.filename);
    }
    if (missing.length) pending.push({tag, items, missing, current});
  }

  for (const {tag, items, missing, current} of pending) {
    latest();
    const paths = missing.map(item => 'dist/' + item.filename);
    if (current) gh('release', 'upload', tag, ...paths);
    else {
      const date = tag.slice(8, 12) + '-' + tag.slice(12, 14) + '-' + tag.slice(14, 16);
      const names = [...new Set(items.map(p => p.nameEn))];
      const title = names.length <= 3 ? names.join(', ') : items.length + ' updates / ' + items.length + ' 个更新包';
      gh('release', 'create', tag, ...paths, '--latest=false', '--target', commit,
        '--title', date + ' · ' + title, '--notes', batchNotes(items));
    }
    if (missingAssets(tag, items, assets(release(tag))).length) throw new Error('Incomplete upload: ' + tag);
  }

  latest();
  const title = 'Plugin downloads by category / 官方插件分类下载';
  const notes = releaseNotes(plugins);
  const currentIndex = () => catalogAsset(release(catalogTag));
  const replacing = oldIndex && oldIndex.digest !== digest(bytes);
  if (index && currentIndex()?.id !== oldIndex?.id) throw new Error('Catalog changed during publication');
  try {
    if (!index) {
      gh('release', 'create', catalogTag, catalog, '--latest', '--target', commit, '--title', title, '--notes', notes);
    } else {
      if (!oldIndex || replacing) gh('release', 'upload', catalogTag, '--clobber', catalog);
      if (index.body?.trim() !== notes.trim() || index.name !== title)
        gh('release', 'edit', catalogTag, '--latest', '--title', title, '--notes', notes);
    }
    if (currentIndex()?.digest !== digest(bytes)) throw new Error('Published index digest mismatch');
  } catch (error) {
    // --clobber can remove the old asset before uploading the new one. Restore
    // the exact verified bytes, never a newly signed or reconstructed index.
    if (replacing) {
      try {
        const current = currentIndex();
        if (current?.digest !== oldIndex.digest) {
          if (current && current.digest !== digest(bytes))
            throw new Error('Catalog changed during recovery. Refusing to overwrite an unknown asset');
          const folder = await mkdtemp(path.join(tmpdir(), 'devkit-catalog-'));
          try {
            const backup = path.join(folder, filename);
            await writeFile(backup, previousBytes, { flag: 'wx' });
            gh('release', 'upload', catalogTag, ...(current ? ['--clobber'] : []), backup);
            if (currentIndex()?.digest !== oldIndex.digest) throw new Error('Restored index digest mismatch');
          } finally {
            await rm(folder, { recursive: true, force: true, maxRetries: 3 });
          }
        }
      } catch (recovery) {
        throw new AggregateError([error, recovery], 'Catalog update and recovery both failed');
      }
    }
    throw error;
  }
  console.log('Verified', plugins.length, 'packages and published', pending.length, 'batches');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { GITHUB_REPOSITORY, GITHUB_REF, GITHUB_EVENT_NAME, GITHUB_SHA } = process.env;
  if (GITHUB_REPOSITORY !== repo || GITHUB_REF !== 'refs/heads/main' ||
      !['push','workflow_dispatch'].includes(GITHUB_EVENT_NAME)) throw new Error('Publish from main in GitHub Actions');
  await publish({
    gh: (...args) => execFileSync('gh', args, { maxBuffer: 16 * 1024 * 1024 }),
    commit: GITHUB_SHA, bytes: await readFile(catalog), pins: await readJson('registry/versions.json'),
    publicKey: (await readJson('registry/catalog-key.json')).publicKey,
  });
}
