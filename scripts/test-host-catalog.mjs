import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readJson, root, targets, validateContributions } from './descriptors.mjs';
import { toolContractCases } from '../tests/tool-contract.mjs';

const host = path.resolve(process.env.DEVKIT_HOST_REPO || path.join(root, '../DevKit'));
assert.equal((await readFile(path.join(host,'shared/plugin-contract-v2.mjs'),'utf8')).replaceAll('\r\n','\n'),
  await readFile(path.join(root,'sdk/plugin-contract-v2.mjs'),'utf8').then(s=>s.replaceAll('\r\n','\n')), 'SDK contract mismatch');
const { supportedPlugin, supportedPluginFor, validateCatalog } = await import(
  pathToFileURL(path.join(host, 'server/plugin-catalog.mjs'))
);
const { schema, plugins } = await readJson(process.argv[2] || path.join(root, 'dist/official-plugins.json'));
const {createPluginRegistry}=await import(pathToFileURL(path.join(host,'shared/workspace-plugins.mjs')));
const plain=createPluginRegistry(plugins.filter(p=>!p.contributes.features?.includes('linux-manual')));
const full=createPluginRegistry(plugins);
assert.ok(!plain.sharing['dev-docs'].description.includes('Linux'));
assert.ok(full.sharing['dev-docs'].description.includes('Linux'));
assert.equal(Object.keys(full.sharing).length,18);
for(const row of Object.values(full.sharing)) assert.ok(row.readLabel && row.description && row.guide,row.id);
const ids=new Set([...Object.keys(createPluginRegistry([]).workspaces),...plugins.flatMap(p=>p.contributes.workspaces??[])]);
for(const p of plugins)for(const e of p.desktop??[])for(const ref of e.guide?.related??[])
  assert.ok(ids.has(ref) && ref!==e.id,'Broken related workspace: '+e.id+' -> '+ref);
// Validate the pre-release catalog in memory, without access to a signing secret.
// Neither the host trust root nor the artifact is modified.
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const signature = sign(null, Buffer.from(JSON.stringify({ schema, plugins })), privateKey).toString('base64');
for (const item of validateCatalog({ schema, plugins, signature }, publicKey)) {
  for (const platform of Object.keys(targets)) {
    assert.equal(supportedPluginFor(item, platform), item.kind !== 'driver' || item.platforms.includes(platform),
      item.id + ' on ' + platform);
  }
}
// These checks used to run against the host's bundled release index.
assert.equal(plugins.filter(p=>p.kind==='driver').length,4);
for (const plugin of plugins) {
  for(const key of ['category','categoryName','categoryEn','name','nameEn','description','descriptionEn','icon'])
    assert.ok(plugin[key], plugin.id+' '+key);
}
for(const target of Object.keys(targets))
  assert.ok(plugins.some(p=>p.kind==='driver' && supportedPluginFor(p,target)),target);
assert.throws(()=>validateCatalog({schema,signature,plugins:plugins.map((p,i)=>i?p:{...p,version:'99.0.0'})},publicKey),/签名/);
const entry = plugins.find(item => item.id === 'frontend-performance');
assert.ok(entry, 'Missing multi-tool contract fixture');
for (const { name, valid, value } of toolContractCases(entry)) {
  if (valid) assert.doesNotThrow(() => validateContributions([value]), name);
  else assert.throws(() => validateContributions([value]), /Duplicate|must match/, name);
  assert.equal(supportedPlugin(value), valid, name);
}
console.log('DevKit accepted', plugins.length, 'plugin contracts across', Object.keys(targets).length, 'platforms.');
