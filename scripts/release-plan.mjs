import { createHash } from 'node:crypto';
import { legacyTag, packageUrl } from './descriptors.mjs';

function fingerprint(items) {
  const input = items.map(item => item.filename + ':' + item.sha256).sort().join('\n');
  return createHash('sha256').update(input).digest('hex').slice(0, 12);
}

// Only explicit local preparation changes the lockfile. CI uses the recorded tags.
export function prepareVersions(previous, plugins, now = new Date()) {
  const pins = { ...previous };
  const changed = [];
  for (const item of plugins) {
    const old = previous[item.id];
    if (old?.version === item.version) {
      if (old.sha256 !== item.sha256) throw new Error('Bump the plugin version: ' + item.id);
    } else {
      if (old && old.version.localeCompare(item.version, 'en', { numeric: true }) >= 0)
        throw new Error('Cannot downgrade ' + item.id);
      changed.push(item);
    }
  }
  if (!changed.length) return { pins };
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('');
  const batch = 'plugins-' + day + '-' + fingerprint(changed);
  for (const {id, version, sha256} of changed) pins[id] = { version, sha256, release: batch };
  return { pins, batch };
}

export function planReleases(plugins, pins, previous) {
  const published = new Map(previous.map(item => [item.id, item]));
  const batches = new Map();
  for (const item of plugins) {
    const {id, version, sha256, filename, url} = item;
    const pin = pins[id];
    if (!pin?.release || pin.version !== version || pin.sha256 !== sha256 ||
        filename !== id + '-' + version + '.devkit-plugin' || url !== packageUrl(pin.release, filename))
      throw new Error('Unexpected package: ' + filename);
    const old = published.get(id);
    if (old?.version === version) {
      if (old.sha256 !== sha256 || old.url !== url) throw new Error('Published package changed: ' + filename);
    } else if (old && old.version.localeCompare(version, 'en', { numeric: true }) >= 0) {
      throw new Error('Older version: ' + filename);
    } else if (pin.release === legacyTag) {
      throw new Error('The legacy download list is frozen: ' + filename);
    }
    if (!batches.has(pin.release)) batches.set(pin.release, []);
    batches.get(pin.release).push(item);
  }
  return batches;
}

// A historical release may contain additional superseded packages. Never re-create
// it from a partial list, nor append files to a published batch under a reused tag.
export function missingAssets(tag, items, assets) {
  const files = new Map(assets.map(asset => [asset.name, asset.digest]));
  const missing = items.filter(item => {
    if (!files.has(item.filename)) return true;
    if (files.get(item.filename) !== 'sha256:' + item.sha256)
      throw new Error('Published digest mismatch: ' + item.filename);
    return false;
  });
  if (missing.length && (tag === legacyTag || !tag.endsWith('-' + fingerprint(items)) ||
      assets.some(asset => !items.some(item => item.filename === asset.name))))
    throw new Error('Cannot append to or reconstruct historical release: ' + tag);
  return missing;
}
