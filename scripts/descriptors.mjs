import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const targets = { 'win32-x64': 'Windows x64', 'linux-x64': 'Linux x64', 'linux-arm64': 'Linux ARM64', 'darwin-arm64': 'macOS Apple Silicon' };
const releases = 'https://github.com/suyh1/DevKit-Plugins/releases/';
export const legacyTag = 'official-plugins';
export const catalogTag = 'plugin-catalog';
export const releaseUrl = releases + 'tag/' + catalogTag;
export const catalogUrl = releases + 'download/' + catalogTag + '/official-plugins.json';
export const base = releases + 'download/' + legacyTag + '/';
export function packageUrl(tag = legacyTag, filename) {
  if (tag !== legacyTag && !/^plugins-\d{8}-[a-f0-9]{12}$/.test(tag)) throw new Error('Invalid release: ' + tag);
  if (!/^[a-z0-9-]+-\d+\.\d+\.\d+\.devkit-plugin$/.test(filename)) throw new Error('Invalid package: ' + filename);
  return releases + 'download/' + tag + '/' + filename;
}
export const readJson = async file => JSON.parse(await readFile(file, 'utf8'));

export function validateGuide(spec) {
  for (const key of ['name', 'description', 'entry', 'input', 'output']) {
    for (const field of [key, key + 'En']) {
      if (typeof spec[field] !== 'string' || !spec[field].trim() || /[\r\n]/.test(spec[field]))
        throw new Error('Missing or invalid plugin guide field: ' + spec.id + '.' + field);
    }
  }
}

export async function descriptors() {
  const categories = await readJson(path.join(root, 'registry/categories.json'));
  const pins = await readJson(path.join(root, 'registry/versions.json'));
  const folders = await readdir(path.join(root, 'plugins'), {withFileTypes:true});
  const result = [];
  for (const id of folders.filter(d => d.isDirectory()).map(d => d.name).sort()) {
    const spec = await readJson(path.join(root, 'plugins', id, 'plugin.json'));
    if (spec.id !== id || !Object.hasOwn(categories, spec.category) || ![1,2,3,4].includes(spec.apiVersion))
      throw new Error('Invalid plugin descriptor: ' + id);
    validateGuide(spec);
    const [categoryName,categoryEn] = categories[spec.category];
    const ids = spec.targets?.map(target => id + '-' + target) ?? [id];
    const tags = new Set(ids.map(key => pins[key]?.release));
    if (tags.size !== 1 && ids.every(key => pins[key]?.version === spec.version))
      throw new Error('All targets must use one release: ' + id);
    result.push({ ...spec, categoryName, categoryEn, release: pins[ids[0]]?.release });
  }
  const rank = p => Object.keys(categories).indexOf(p.category);
  return result.sort((a,b) => rank(a) - rank(b));
}
