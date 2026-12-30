import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { sealCatalog, buildSnapshot, snapshotFiles, fetchSnapshot, objectUrl } from '../sdk/plugin-catalog-v3.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readJson, root, targets, validateContributions } from './descriptors.mjs';
import { toolContractCases } from '../tests/tool-contract.mjs';

const host = path.resolve(process.env.DEVKIT_HOST_REPO || path.join(root, '../DevKit'));
// Git may check the host out with CRLF on Windows. Compare the same UTF-8
// source bytes after line-ending normalization, including whitespace.
for (const file of ['plugin-contract-v2.mjs','plugin-catalog-v3.mjs']) {
  const source = async dir => Buffer.from((await readFile(path.join(dir,file),'utf8')).replaceAll('\r\n','\n'));
  const [hostBytes, sdkBytes] = await Promise.all([source(path.join(host,'shared')),source(path.join(root,'sdk'))]);
  assert.ok(hostBytes.equals(sdkBytes), 'SDK contract mismatch: ' + file);
}
const { supportedPlugin, supportedPluginFor, validateCatalog } = await import(
  pathToFileURL(path.join(host, 'server/plugin-catalog.mjs'))
);
const candidate = await readJson(process.argv[2] || path.join(root, 'dist/catalog-candidate.json'));
assert.equal(candidate.schema, 3);
assert.equal(candidate.type, 'candidate');
const { plugins } = candidate;
const {createPluginRegistry}=await import(pathToFileURL(path.join(host,'shared/workspace-plugins.mjs')));
const plain=createPluginRegistry(plugins.filter(p=>!p.contributes.features?.includes('linux-manual')));
const full=createPluginRegistry(plugins);
assert.ok(!plain.sharing['dev-docs'].description.includes('Linux'));
assert.ok(full.sharing['dev-docs'].description.includes('Linux'));
assert.equal(Object.keys(full.sharing).length,20);
// Preserve all default-deny assertions formerly embedded in the host's policy test.
const {emptySharingServices}=await import(pathToFileURL(path.join(host,'shared/sharing.mjs')));
const grants=emptySharingServices(full.sharing);
assert.deepEqual(Object.fromEntries(Object.keys(full.sharing).map(id=>[id,grants[id]])),{
    knowledge: { enabled: false, edit: false },
    'dev-docs': { enabled: false, edit: false },
    'project-todos': { enabled: false, edit: false },
    'git-remote-batch': {enabled:false,modify:false,undo:false},
    git: { enabled: false, edit: false, sync: false },
    'project-archive': {enabled:false,create:false,download:false},
    'batch-rename': { enabled: false, edit: false },
    mock: { enabled: false, edit: false },
    relay: { enabled: false, edit: false, control: false },
    whiteboard: { enabled: false, edit: false },
    'db-workbench': { enabled: false, edit: false, query: false, write: false, dictionary: false },
    containers: { enabled: false, edit: false, control: false },
    'cron-jobs': { enabled: false, edit: false, control: false },
    'env-vault': { enabled: false, edit: false, reveal: false },
    runbooks: { enabled: false, edit: false, run: false },
    'audit-release': { enabled: false, edit: false, 'review-release': false },
    'traffic-proxy': { enabled: false, edit: false, control: false },
    'incident-blackbox': { enabled: false, edit: false, capture: false },
    'protocol-lab': { enabled: false, edit: false, connect: false },
    'fleet-radar': { enabled: false, edit: false, scan: false },
});
const {sharingFromEnvironment}=await import(pathToFileURL(path.join(host,'server/sharing-environment.mjs')));
const applied=sharingFromEnvironment({DEVKIT_SHARE_PROJECT_TODOS:'true',DEVKIT_PROJECT_TODOS_EDIT:'true'},{},full.sharing);
assert.deepEqual(applied['project-todos'],{enabled:true,edit:true});
for(const row of Object.values(full.sharing)) assert.ok(row.readLabel && row.description && row.guide,row.id);
const ids=new Set([...Object.keys(createPluginRegistry([]).workspaces),...plugins.flatMap(p=>p.contributes.workspaces??[])]);
for(const p of plugins)for(const e of p.desktop??[])for(const ref of e.guide?.related??[])
  assert.ok(ids.has(ref) && ref!==e.id,'Broken related workspace: '+e.id+' -> '+ref);
// Validate the pre-release catalog in memory, without access to a signing secret.
// Neither the host trust root nor the artifact is modified.
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const library = sealCatalog(plugins, privateKey);
const snapshot = buildSnapshot(plugins, privateKey);
const files = snapshotFiles(snapshot);
const downloaded = await fetchSnapshot(snapshot.head, publicKey, ref => files.get(objectUrl(ref)));
const index = rows => new Map(rows.map(item => [item.id, item]));
assert.deepEqual(index(validateCatalog(downloaded, publicKey)), index(plugins));
assert.deepEqual(index(validateCatalog(library, publicKey)), index(plugins));
assert.equal(library.receipts.length, new Set(plugins.map(p => p.publisher + '/' + p.logicalId)).size);
for (const item of plugins) {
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
assert.throws(() => validateCatalog(candidate, publicKey));
library.receipts[0].plugins[0] = { ...library.receipts[0].plugins[0], version:'99.0.0' };
assert.throws(() => validateCatalog(library, publicKey), /签名/);
const entry = plugins.find(item => item.id === 'frontend-performance');
assert.ok(entry, 'Missing multi-tool contract fixture');
for (const { name, valid, value } of toolContractCases(entry)) {
  if (valid) assert.doesNotThrow(() => validateContributions([value]), name);
  else assert.throws(() => validateContributions([value]), /Duplicate|must match/, name);
  assert.equal(supportedPlugin(value), valid, name);
}
console.log('DevKit accepted', plugins.length, 'plugin contracts across', Object.keys(targets).length, 'platforms.');
