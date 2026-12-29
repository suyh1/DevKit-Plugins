import { classify, checkVocabulary } from './taxonomy.mjs';
import { groups } from '../sdk/plugin-contract-v2.mjs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const targets = { 'win32-x64': 'Windows x64', 'linux-x64': 'Linux x64', 'linux-arm64': 'Linux ARM64', 'darwin-arm64': 'macOS Apple Silicon' };
const releases = 'https://github.com/suyh1/DevKit-Plugins/releases/';
export const developmentTag = 'plugins-20000101-000000000000';
export const lockPath = 'registry/catalog-release.json';
export const catalogTag = 'plugin-catalog-v3';
export const releaseUrl = releases + 'tag/' + catalogTag;
export { catalogUrl } from '../sdk/plugin-catalog-v3.mjs';
export const snapshotTag = sequence => 'catalog-v3-snapshot-' + sequence;
export const libraryUrl = sequence => releases + 'download/' + snapshotTag(sequence) + '/plugin-catalog-v3.json';
export function packageUrl(tag = developmentTag, filename) {
  if (!/^plugins-\d{8}-[a-f0-9]{12}$/.test(tag)) throw new Error('Invalid release: ' + tag);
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

// Validate the logical providers before expanding one driver into platform packages.
export function validateContributions(specs) {
  const claimed = new Map();
  const resolved = new Map();
  for (const { id, logicalId=id, publisher='suyh1', kind, capability, tools, contributes, desktop } of specs) {
    if (contributes !== undefined && (!contributes || typeof contributes !== 'object' || Array.isArray(contributes) ||
        Object.keys(contributes).some(key => !groups.includes(key))))
      throw new Error('Invalid contributes in ' + id);
    const declarations = {
      ...(kind === 'workspace' && { workspaces: [id] }),
      ...(kind === 'tool' && { tools }),
      ...(['enhancement', 'runtime'].includes(kind) && { features: [capability] }),
      ...contributes,
    };
    for (const [group, entries] of Object.entries(declarations)) {
      if (!Array.isArray(entries)) throw new Error('Invalid contributes.' + group + ' in ' + id);
      for (const value of entries) {
        const name = ['themes','ui'].includes(group) ? value?.id : value;
        if (typeof name !== 'string' || name.length > 64 || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name))
          throw new Error('Invalid contributes.' + group + ' entry in ' + id);
        const key = [publisher,logicalId,group,name].join('/');
        if (claimed.has(key)) throw new Error('Duplicate contribution ' + key + ' in ' + claimed.get(key) + ' and ' + id);
        claimed.set(key, id);
      }
    }
    if (!Object.values(declarations).some(entries => entries.length)) throw new Error('Missing contributions in ' + id);
    if (kind === 'tool' && (!Array.isArray(tools) || tools.length !== declarations.tools.length || tools.some((tool, index) => tool !== declarations.tools[index])))
      throw new Error('Worker tools must match contributes.tools in ' + id);
    if (desktop !== undefined) {
      if (!Array.isArray(desktop) || desktop.length > 128 || new Set(desktop.map(entry => entry?.group+'/'+entry?.id)).size !== desktop.length)
        throw Error('Invalid desktop entries in ' + id);
      for (const entry of desktop) {
        if (!entry || !['tools','workspaces'].includes(entry.group) || !declarations[entry.group]?.includes(entry.id))
          throw Error('Desktop entry must belong to its plugin: ' + id);
        for (const key of ['name','description','sample','input','output','action','component'])
          if (entry[key] !== undefined && (typeof entry[key] !== 'string' || entry[key].length > (key === 'sample' ? 8192 : 512)))
            throw Error('Invalid desktop ' + key + ' in ' + id);
        for (const key of ['examples','commands']) if (entry[key] !== undefined && (!Array.isArray(entry[key]) ||
          entry[key].length > 32 || !entry[key].every(v => typeof v === 'string' && v.trim() && !/[\r\n]/.test(v) && v.length <= 120)))
          throw Error('Invalid desktop ' + key + ' in ' + id);
      }
    }
    resolved.set(id, declarations);
  }
  return resolved;
}

export async function descriptors(rootDirectory = root, versions) {
  const vocabulary = {};
  for (const key of ['categories','domains','tags','entry-groups']) {
    vocabulary[key] = await readJson(path.join(rootDirectory,'registry',key+'.json'));
    checkVocabulary(vocabulary[key],key === 'categories',key);
  }
  const {categories} = vocabulary;
  const pins = versions ?? await readJson(path.join(rootDirectory, 'registry/versions.json'));
  const folders = await readdir(path.join(rootDirectory, 'plugins'), {withFileTypes:true});
  const result = [];
  for (const id of folders.filter(d => d.isDirectory()).map(d => d.name).sort()) {
    const spec = await readJson(path.join(rootDirectory, 'plugins', id, 'plugin.json'));
    if (!Object.hasOwn(categories, spec.category)) throw Error(id + ': category: unregistered ' + spec.category);
    if (spec.id !== id || ![1,2,3,4].includes(spec.apiVersion))
      throw new Error('Invalid plugin descriptor: ' + id);
    validateGuide(spec);
    // Desktop tools fall back to their description when no custom hint is set.
    // Store identical text only once in both the signed catalog and its package.
    for (const entry of spec.desktop ?? []) {
      if (entry.group === 'tools' && entry.hint === entry.description) delete entry.hint;
    }
    const {zh:categoryName,en:categoryEn} = categories[spec.category];
    const ids = spec.targets?.map(target => id + '-' + target) ?? [id];
    if (!ids.length) throw Error(id + ': targets: missing platform');
    for (const [i,target] of (spec.targets ?? []).entries()) {
      if (spec.targets.indexOf(target)!==i) throw Error(id + ': targets[' + i + ']: duplicate platform ' + target);
      if (!Object.hasOwn(targets,target)) throw Error(id + ': targets[' + i + ']: unknown platform ' + target);
    }
    const tags = new Set(ids.map(key => pins[key]?.release));
    if (tags.size !== 1 && ids.every(key => pins[key]?.version === spec.version))
      throw new Error('All targets must use one release: ' + id);
    result.push({ ...spec, format:2, publisher:'suyh1', categoryName, categoryEn, published: ids.every(key => pins[key]?.version === spec.version), release: pins[ids[0]]?.release });
  }
  const declarations = validateContributions(result);
  for (const spec of result) {
    spec.contributes = declarations.get(spec.id);
    spec.translations = classify(spec,vocabulary);
  }
  const rank = p => Object.keys(categories).indexOf(p.category);
  return result.sort((a,b) => rank(a) - rank(b));
}
