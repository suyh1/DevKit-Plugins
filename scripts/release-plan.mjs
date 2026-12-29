import { createHash } from 'node:crypto';
import { developmentTag, packageUrl } from './descriptors.mjs';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const batchLimit = 800;
function fingerprint(items) {
  const input = items.map(item => item.filename + ':' + item.sha256).sort().join('\n');
  return sha256(input).slice(0, 12);
}

function groupVersions(plugins) {
  const seen = new Set(), groups = new Map();
  for (const item of plugins) {
    if (seen.has(item.id)) throw Error('Duplicate plugin: ' + item.id);
    seen.add(item.id);
    const key = item.publisher + '/' + (item.logicalId ?? item.id);
    if (!groups.has(key)) groups.set(key, []);
    const group = groups.get(key);
    if (group.length && group[0].version !== item.version) throw Error('Mixed platform versions: ' + key);
    group.push(item);
  }
  return groups;
}

// Existing batch URLs are permanent. All newly released platform variants of
// one logical provider must fit in the same batch.
export function prepareVersions(previous, plugins, now = new Date()) {
  const pins = { ...previous }, batches = [];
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
      if (old && old.version.localeCompare(item.version, 'en', { numeric: true }) >= 0)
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

export function planReleases(plugins, pins, previous) {
  const published = new Map(previous.map(item => [item.id, item]));
  const batches = new Map();
  if (plugins.length !== Object.keys(pins).length) throw Error('Incomplete catalog');
  for (const group of groupVersions(plugins).values()) {
    if (new Set(group.map(item => pins[item.id]?.release)).size !== 1)
      throw Error('Mixed platform releases: ' + group[0].id);
  }
  const ids = new Set(plugins.map(p => p.id));
  if (previous.some(item => !ids.has(item.id))) throw Error('Unreviewed plugin removal');
  for (const item of plugins) {
    const {id, version, sha256, filename, url} = item;
    const pin = pins[id];
    if (!pin?.release || pin.release === developmentTag || pin.version !== version || pin.sha256 !== sha256 ||
        filename !== id + '-' + version + '.devkit-plugin' || url !== packageUrl(pin.release, filename))
      throw Error('Unexpected package: ' + filename);
    const old = published.get(id);
    if (old?.version === version) {
      if (old.sha256 !== sha256 || old.url !== url) throw Error('Published package changed: ' + filename);
    } else if (old && old.version.localeCompare(version, 'en', { numeric: true }) >= 0) {
      throw Error('Older version: ' + filename);
    }
    if (!batches.has(pin.release)) batches.set(pin.release, []);
    const batch = batches.get(pin.release);
    batch.push(item);
    if (batch.length > batchLimit) throw Error('Package batch too large: ' + pin.release);
  }
  if (previous.length) {
    const history = new Set(previous.map(p=>new URL(p.url).pathname.split('/').at(-2)));
    for (const [tag,items] of batches) {
      if (history.has(tag)) {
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
