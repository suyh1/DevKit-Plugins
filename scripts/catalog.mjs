import { buildSnapshot, limits, verifyCatalog } from '../sdk/plugin-catalog-v3.mjs';
import { generateKeyPairSync } from 'node:crypto';
import { declaration } from './taxonomy.mjs';
import { adapterTypes, matchesAdapter, serviceActions, entryKey, validateVariants, themePreview } from '../sdk/plugin-contract-v2.mjs';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { developmentTag, descriptors, packageUrl, root, readJson, targets, validateGuide } from './descriptors.mjs';
import { checkIdentity, digest } from '../sdk/package.mjs';
import JSZip from 'jszip';

export const out = path.join(root, 'dist');

// Resolve each required capability on every platform where its consumer runs.
// A selected development build may rely on providers outside that selection.
export function orderCatalogPlugins(plugins, { partial = false } = {}) {
  const platforms = Object.keys(targets);
  const providers = new Map();
  for (const plugin of plugins) for (const offer of plugin.provides ?? []) {
    if (!providers.has(offer.id)) providers.set(offer.id, []);
    providers.get(offer.id).push({ plugin, version: offer.version });
  }

  // Keep unrelated packages in catalog order. An explicit stack also handles
  // a dependency chain as long as the entire catalog.
  const ordered = new Set(), visiting = new Set(), pending = [...plugins].reverse();
  while (pending.length) {
    const item = pending.at(-1);
    if (ordered.has(item)) { pending.pop(); continue; }
    if (visiting.delete(item)) {
      ordered.add(pending.pop());
      continue;
    }
    visiting.add(item);
    const dependencies = new Set();
    for (const rule of item.requires ?? []) {
      if (rule.optional) continue;
      const candidates = providers.get(rule.id) ?? [];
      for (const platform of item.platforms.includes('all') ? platforms : item.platforms) {
        const matches = candidates.filter(({ plugin, version }) => version >= rule.min && version <= rule.max &&
          (plugin.platforms.includes('all') || plugin.platforms.includes(platform)));
        if (!matches.length && partial) continue;
        if (matches.length !== 1) {
          const reason = matches.length ? 'ambiguous' : 'missing';
          throw Error(`${item.id}: ${reason} dependency ${rule.id} v${rule.min}–${rule.max} on ${platform}`);
        }
        const { plugin } = matches[0];
        if (visiting.has(plugin)) throw Error(`Circular plugin dependency: ${item.id} requires ${rule.id} from ${plugin.id} on ${platform}`);
        if (!ordered.has(plugin)) dependencies.add(plugin);
      }
    }
    pending.push(...[...dependencies].reverse());
  }
  return [...ordered];
}

// A custom builder must meet the same platform contract as a built-in builder.
// Additional runtime providers can declare their own wire protocol.
export function verifyAdapter(item) {
  const required = item.kind === 'tool' ? 'worker'
    : item.kind === 'workspace' ? 'panel'
    : item.kind === 'enhancement' ? 'search'
    : item.capability === adapterTypes.nodeRuntime ? 'nodeRuntime' : undefined;
  if (required && !matchesAdapter(item, required)) throw new Error('Invalid adapter contract: ' + item.id);
}

export function verifyPackage(item, bytes, pin, { development = false } = {}) {
  if (item.size !== bytes.length || item.sha256 !== digest(bytes)) throw new Error('Corrupt package: ' + item.filename);
  if (pin ? item.version !== pin.version || (!development && item.sha256 !== pin.sha256) : !development)
    throw new Error('Review the version and SHA-256 in registry/versions.json for ' + item.filename + ' (' + item.sha256 + ')');
}

// A development build can differ from the pinned release, but must still
// satisfy every package, archive and host contract. Publication calls verify()
// without this option and requires every SHA-256 to match the release lock.
export async function verify({ development = false, candidate, versions } = {}) {
  const source = candidate ?? await readJson(path.join(out, 'catalog-candidate.json'));
  if (source.schema !== 3 || source.type !== 'candidate' || Object.keys(source).length !== 3 ||
      !Array.isArray(source.plugins)) throw Error('Expected an unsigned V3 candidate');
  validateVariants(source.plugins);
  const plugins = orderCatalogPlugins(source.plugins);
  const pins = versions ?? await readJson(path.join(root, 'registry/versions.json'));
  const remaining = new Set(Object.keys(pins));
  const categories = await readJson(path.join(root, 'registry/categories.json'));
  const declarations = new Map();
  for (const spec of await descriptors(root, pins)) {
    for (const target of spec.targets || [null]) declarations.set(target ? spec.id + '-' + target : spec.id, spec);
  }
  const expected = new Set(declarations.keys());
  const tools = new Set();
  for (const item of plugins) {
    checkIdentity(item);
    verifyAdapter(item);
    if (item.kind === 'tool') {
      if (!Array.isArray(item.tools) || !item.tools.length)
        throw new Error('Invalid tool contract: ' + item.id);
      for (const tool of item.tools) {
        if (!/^[a-z][a-z0-9-]+$/.test(tool) || tools.has(entryKey(item, 'tools', tool))) throw new Error('Invalid or duplicate tool: ' + tool);
        tools.add(entryKey(item, 'tools', tool));
      }
    }
    if (!Object.hasOwn(categories, item.category) || categories[item.category].zh !== item.categoryName ||
        categories[item.category].en !== item.categoryEn || !item.nameEn || !item.icon || !item.kind || !item.capability ||
        item.platforms.length !== 1 || (['runtime','driver'].includes(item.kind) ? !targets[item.platforms[0]] || targets[item.platforms[0]] !== item.targetName : item.platforms[0] !== 'all'))
      throw new Error('Invalid metadata: ' + item.id);
    const { id, filename, version } = item;
    if ((!development && pins[id]?.release === developmentTag) || !expected.delete(id) || (!remaining.delete(id) && !development) ||
        !isDeepStrictEqual(declaration(item),declaration(declarations.get(id))) ||
        filename !== id + '-' + version + '.devkit-plugin' || (!pins[id]?.release && !(development && !pins[id])) ||
        item.url !== packageUrl(pins[id]?.release, filename))
      throw new Error('Unexpected plugin: ' + id);
    const bytes = await readFile(path.join(out, filename));
    verifyPackage(item, bytes, pins[id], { development });
    const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
    const manifest = JSON.parse(await zip.file('plugin.json').async('string'));
    validateGuide(manifest);
    if (!['theme','ui'].includes(item.kind)) {
      const actual = Object.keys(zip.files).filter(name=>name!=='plugin.json').sort();
      if (!isDeepStrictEqual(item.assets,{files:actual,web:declarations.get(id).webAssets ?? []}))
        throw Error('Incorrect signed asset inventory: ' + id);
    }
    if (!declarations.has(id) || !isDeepStrictEqual(item.contributes, declarations.get(id).contributes) ||
        !isDeepStrictEqual(item.desktop, declarations.get(id).desktop) || !isDeepStrictEqual(manifest.desktop, item.desktop) ||
        !isDeepStrictEqual(manifest.contributes, item.contributes))
      throw new Error('Mismatched contributions in ' + filename);
    for (const [field, value] of Object.entries(item)) {
      if (!['filename', 'sha256', 'size', 'url'].includes(field) && !isDeepStrictEqual(manifest[field], value))
        throw new Error('Wrong manifest field ' + field + ' in ' + filename);
    }
    if (Boolean(declarations.get(id).client) !== Boolean(item.client) || (item.client && !zip.file('client.js')))
      throw new Error('Invalid client in ' + filename);
    if (Boolean(declarations.get(id).service) !== Boolean(item.service) ||
        (item.service && (item.service.version !== 1 || !zip.file('server/service.mjs') ||
          digest(await zip.file('server/service.mjs').async('nodebuffer')) !== item.service.digest)))
      throw new Error('Invalid service module in ' + filename);
    if (item.service) {
      const actions = await zip.file('server/actions.json')?.async('nodebuffer');
      const source = await readJson(path.join(root, 'plugins', declarations.get(id).id, 'service/actions.json'));
      if (!actions || actions.length > 128 * 1024 || digest(actions) !== item.service.actionsDigest ||
          actions.toString() !== JSON.stringify(source)) throw Error('Invalid service policy in ' + filename);
      serviceActions(item, source);
    }
    const required = item.kind === 'theme' ? item.contributes.themes.flatMap(v=>[v.light,v.dark])
      : item.kind === 'ui' ? item.contributes.ui.map(v=>v.layout)
      : item.kind === 'workspace' ? ['ui.js']
      : item.kind === 'driver' || item.kind === 'protocol' ? ['server/driver.mjs']
      : item.kind === 'tool' ? ['tool.js', ...(item.panels ? ['ui.js'] : [])]
      : item.kind === 'enhancement' ? ['worker.js']
      : item.kind === 'runtime' ? ['runtime.gz','LICENSE'] : [];
    const spec = declarations.get(id);
    if (spec.styles || spec.components && existsSync(path.join(root,'plugins',spec.id,'src','workspace.css'))) required.push('ui.css');
    if (existsSync(path.join(root, 'plugins', spec.id, 'build.mjs'))) {
      const { requiredFiles } = await import('../plugins/' + spec.id + '/build.mjs');
      if (requiredFiles) required.push(...requiredFiles(item.platforms[0]));
    }
    for (const member of required) if (!zip.file(member)) throw new Error('Missing ' + member);
    if (item.kind==='theme') {
      const previews=await Promise.all(item.contributes.themes.map(async v=>({id:v.id,
        light:themePreview(JSON.parse(await zip.file(v.light).async('string'))),
        dark:themePreview(JSON.parse(await zip.file(v.dark).async('string')))})));
      if (!isDeepStrictEqual(item.themePreviews,previews)) throw Error('Incorrect signed theme preview: '+id);
    }
    console.log(item.sha256 === pins[id]?.sha256 ? 'Verified' : 'Development only', filename, item.sha256);
  }
  if (remaining.size || expected.size) throw new Error('Incomplete catalog');
  previewCatalog(plugins);
  return plugins;
}

// Exercise the exact wire format with an ephemeral key. No test signature or
// private key is written to disk. The official signer checks the actual bytes again.
export function previewCatalog(plugins) {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const snapshot = buildSnapshot(plugins, privateKey);
  const { receipts } = verifyCatalog(snapshot, publicKey);
  const size = value => Buffer.byteLength(JSON.stringify(value));
  const nodes = Object.values(snapshot.objects);
  const metrics = { count: plugins.length, total: size(snapshot), objects: nodes.length,
    head: size(snapshot.head), receipt: Math.max(...receipts.map(size)) };
  for (const type of ['page','index']) metrics[type] = Math.max(0,...nodes.filter(n => n.type === type).map(size));
  console.log('V3 catalog estimate', metrics);
  for (const field of ['count','total','objects','head','receipt','index','page']) {
    if (metrics[field] >= limits[field]*0.7) console.warn('Catalog capacity:',field,metrics[field],'of',limits[field]);
  }
  return metrics;
}
