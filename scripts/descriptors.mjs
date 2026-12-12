import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const targets = { 'win32-x64': 'Windows x64', 'linux-x64': 'Linux x64', 'linux-arm64': 'Linux ARM64', 'darwin-arm64': 'macOS Apple Silicon' };
export const base = 'https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/';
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
  const folders = await readdir(path.join(root, 'plugins'), {withFileTypes:true});
  const result = [];
  for (const id of folders.filter(d => d.isDirectory()).map(d => d.name).sort()) {
    const spec = await readJson(path.join(root, 'plugins', id, 'plugin.json'));
    if (spec.id !== id || !Object.hasOwn(categories, spec.category) || ![1,2,3,4].includes(spec.apiVersion))
      throw new Error('Invalid plugin descriptor: ' + id);
    validateGuide(spec);
    const [categoryName,categoryEn] = categories[spec.category];
    result.push({ ...spec, categoryName, categoryEn });
  }
  const rank = p => Object.keys(categories).indexOf(p.category);
  return result.sort((a,b) => rank(a) - rank(b));
}
