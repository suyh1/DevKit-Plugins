import { searchFiles } from '../plugins/task-search/build.mjs';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { checkIdentity, digest } from '../sdk/package.mjs';
import JSZip from 'jszip';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const out = path.join(root, 'dist');
export const release = 'official-plugins';
export const base = 'https://github.com/suyh1/DevKit-Plugins/releases/download/' + release + '/';
export const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
export const targets = { 'win32-x64': 'Windows x64', 'linux-x64': 'Linux x64', 'linux-arm64': 'Linux ARM64' };

export async function verify() {
  const { plugins } = await readJson(path.join(out, 'official-plugins.json'));
  const pins = await readJson(path.join(root, 'registry/versions.json'));
  const remaining = new Set(Object.keys(pins));
  const categories = await readJson(path.join(root, 'registry/categories.json'));
  for (const item of plugins) {
    checkIdentity(item);
    if (!Object.hasOwn(categories, item.category) || categories[item.category][0] !== item.categoryName ||
        categories[item.category][1] !== item.categoryEn || !item.nameEn || !item.icon || !item.kind || !item.capability ||
        item.platforms.length !== 1 || (item.kind === 'runtime' ? !targets[item.platforms[0]] || targets[item.platforms[0]] !== item.targetName : item.platforms[0] !== 'all'))
      throw new Error('Invalid metadata: ' + item.id);
    const { id, filename, version } = item;
    if (!remaining.delete(id) || filename !== id + '-' + version + '.devkit-plugin' || item.url !== base + filename)
      throw new Error('Unexpected plugin: ' + id);
    const bytes = await readFile(path.join(out, filename));
    if (item.size !== bytes.length || item.sha256 !== digest(bytes)) throw new Error('Corrupt package: ' + filename);
    if (version !== pins[id]?.version || item.sha256 !== pins[id]?.sha256)
      throw new Error('Review the version and SHA-256 in registry/versions.json for ' + filename + ' (' + item.sha256 + ')');
    const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
    const manifest = JSON.parse(await zip.file('plugin.json').async('string'));
    if (manifest.id !== id || manifest.version !== version) throw new Error('Wrong manifest: ' + filename);
    const required = id === 'task-search' ? searchFiles : id === 'mermaid' ? ['mermaid.min.js','LICENSE'] : id === 'project-todos'
      ? ['ui.js','ui.css','server/todo-lists.mjs','shared/todo-text.mjs'] : ['runtime.gz','LICENSE'];
    for (const member of required) if (!zip.file(member)) throw new Error('Missing ' + member);
    console.log('Verified', filename, item.sha256);
  }
  if (remaining.size) throw new Error('Incomplete catalog');
  return plugins;
}
