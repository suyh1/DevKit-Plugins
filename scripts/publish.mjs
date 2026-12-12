import { execFileSync } from 'node:child_process';
import { createHash, verify } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { batchNotes, releaseNotes } from './downloads.mjs';
import { catalogTag, legacyTag, readJson, releaseUrl } from './descriptors.mjs';
import { missingAssets, planReleases } from './release-plan.mjs';

const repo = 'suyh1/DevKit-Plugins';
const catalog = 'dist/official-plugins.json';
const filename = 'official-plugins.json';
const digest = data => 'sha256:' + createHash('sha256').update(data).digest('hex');

function verified(bytes, publicKey) {
  const { schema, plugins, signature } = JSON.parse(bytes);
  const data = Buffer.from(JSON.stringify({ schema, plugins }));
  if (schema !== 1 || !plugins?.length || !verify(null, data, publicKey, Buffer.from(signature, 'base64')))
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
  const legacy = release(legacyTag);
  if (!legacy) throw new Error('Missing legacy release');
  const index = release(catalogTag);
  const oldIndex = index && assets(index).find(a => a.name === filename);
  const previousIndex = oldIndex || assets(legacy).find(a => a.name === filename);
  if (!previousIndex) throw new Error('Cannot verify previous catalog');
  const previous = verified(gh('api', 'repos/' + repo + '/releases/assets/' + previousIndex.id,
    '-H', 'Accept: application/octet-stream'), publicKey);
  const batches = planReleases(plugins, pins, previous);
  const pending = [];
  for (const [tag, items] of batches) {
    const current = tag === legacyTag ? legacy : release(tag);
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
  if (!index) {
    gh('release', 'create', catalogTag, catalog, '--latest', '--target', commit, '--title', title, '--notes', notes);
  } else {
    if (oldIndex?.digest !== digest(bytes)) gh('release', 'upload', catalogTag, '--clobber', catalog);
    if (index.body?.trim() !== notes.trim() || index.name !== title)
      gh('release', 'edit', catalogTag, '--latest', '--title', title, '--notes', notes);
  }
  const published = assets(release(catalogTag)).find(item => item.name === filename);
  if (published?.digest !== digest(bytes)) throw new Error('Published index digest mismatch');
  // Keep every old file, including its original signed index, reachable by old hosts.
  if (!legacy.body?.includes(releaseUrl)) gh('release', 'edit', legacyTag,
    '--title', 'Legacy plugin downloads / 旧版插件下载',
    '--notes', '[Latest plugins by category / 前往新版插件分类目录](' + releaseUrl + ')\n\n' + (legacy.body || ''));
  console.log('Verified', plugins.length, 'packages and published', pending.length, 'batches');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { GITHUB_REPOSITORY, GITHUB_REF, GITHUB_EVENT_NAME, GITHUB_SHA } = process.env;
  if (GITHUB_REPOSITORY !== repo || GITHUB_REF !== 'refs/heads/main' ||
      !['push','workflow_dispatch'].includes(GITHUB_EVENT_NAME)) throw new Error('Publish from main in GitHub Actions');
  await publish({
    gh: (...args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim(),
    commit: GITHUB_SHA, bytes: await readFile(catalog), pins: await readJson('registry/versions.json'),
    publicKey: (await readJson('registry/catalog-key.json')).publicKey,
  });
}
