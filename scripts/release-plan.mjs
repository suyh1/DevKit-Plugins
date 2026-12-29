import { createHash } from 'node:crypto';
import { developmentTag, packageUrl } from './descriptors.mjs';
import { checkHistory, compareVersions, groupVersions, validateRequests } from './catalog-history.mjs';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const batchLimit = 800;
function fingerprint(items) {
  const input = items.map(item => item.filename + ':' + item.sha256).sort().join('\n');
  return sha256(input).slice(0, 12);
}

// Existing batch URLs are permanent. All newly released platform variants of
// one logical provider must fit in the same batch.
export function prepareVersions(previous, plugins, now = new Date(), requests = []) {
  const pins = { ...previous }, batches = [];
  // Pins alone do not carry the logical identity. This is only a draft:
  // checkHistory must match every missing package to its signed predecessor.
  validateRequests(requests);
  if (requests.some(change => change.action==='withdraw')) {
    const retained = new Set(plugins.map(item => item.id));
    for (const id of Object.keys(pins)) if (!retained.has(id)) delete pins[id];
  }
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('');
  let changed = [];
  function flush() {
    if (!changed.length) return;
    const batch = 'plugins-' + day + '-' + fingerprint(changed);
    for (const {id, version, sha256} of changed) pins[id] = { version, sha256, release: batch };
    batches.push(batch);
    changed = [];
  }
  const groups = groupVersions(plugins);
  for (const key of [...groups.keys()].sort()) {
    const items = groups.get(key);
    const updates = items.filter(item => {
      const old = previous[item.id];
      if (old?.version === item.version) {
        if (old.sha256 !== item.sha256) throw Error('Bump the plugin version: ' + item.id);
        return false;
      }
      if (old && compareVersions(old.version,item.version) >= 0)
        throw Error('Cannot downgrade ' + item.id);
      return true;
    });
    if (!updates.length) continue;
    if (updates.length !== items.length) throw Error('Bump all platform variants together: ' + key);
    if (items.length > batchLimit) throw Error('Too many variants: ' + key);
    if (changed.length + items.length > batchLimit) flush();
    changed.push(...items);
  }
  flush();
  return { pins, batches };
}

export function planReleases(plugins, pins, previous, { history = [], sequence = 1 } = {}) {
  const published = new Map(previous.map(item => [item.id, item]));
  const batches = new Map();
  if (plugins.length !== Object.keys(pins).length) throw Error('Incomplete catalog');
  for (const group of groupVersions(plugins).values()) {
    if (new Set(group.map(item => pins[item.id]?.release)).size !== 1)
      throw Error('Mixed platform releases: ' + group[0].id);
  }
  checkHistory(history,sequence,previous,plugins);
  for (const item of plugins) {
    const {id, version, sha256, filename, url} = item;
    const pin = pins[id];
    if (!pin?.release || pin.release === developmentTag || pin.version !== version || pin.sha256 !== sha256 ||
        filename !== id + '-' + version + '.devkit-plugin' || url !== packageUrl(pin.release, filename))
      throw Error('Unexpected package: ' + filename);
    if (!batches.has(pin.release)) batches.set(pin.release, []);
    const batch = batches.get(pin.release);
    batch.push(item);
    if (batch.length > batchLimit) throw Error('Package batch too large: ' + pin.release);
  }
  if (previous.length) {
    const historical = new Set(previous.map(p=>new URL(p.url).pathname.split('/').at(-2)));
    for (const row of history) if (row.sequence<sequence)
      for (const action of row.actions) for (const p of action.packages)
        historical.add(new URL(p.url).pathname.split('/').at(-2));
    for (const [tag,items] of batches) {
      if (historical.has(tag)) {
        if (items.some(p=>published.get(p.id)?.url!==p.url)) throw Error('Cannot append to a historical release: '+tag);
      } else if (!tag.endsWith('-'+fingerprint(items))) {
        throw Error('Incomplete unpublished batch: '+tag+'. Prepare every draft from the published baseline.');
      }
    }
  }
  return batches;
}

// A historical release may contain additional superseded packages. Never
// reconstruct it from a partial set or append files to an existing batch.
export function missingAssets(tag, items, assets, { historical = false } = {}) {
  const files = new Map(assets.map(asset => [asset.name, asset.digest]));
  if (files.size !== assets.length) throw Error('Duplicate asset in release: ' + tag);
  const missing = items.filter(item => {
    if (!files.has(item.filename)) return true;
    if (files.get(item.filename) !== 'sha256:' + item.sha256)
      throw Error('Published digest mismatch: ' + item.filename);
    return false;
  });
  if (missing.length && (historical || !tag.endsWith('-' + fingerprint(items)) ||
      assets.some(asset => !items.some(item => item.filename === asset.name))))
    throw Error('Cannot append to or reconstruct historical release: ' + tag);
  return missing;
}
