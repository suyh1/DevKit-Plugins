import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtemp, readFile, mkdir, copyFile, rm } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const checkout=path.resolve(process.env.DEVKIT_HOST_REPO || fileURLToPath(new URL('../../DevKit/',import.meta.url)));
const load=name=>import(pathToFileURL(path.join(checkout,name+'.mjs')));
const {createOfficialPluginStore}=await load('server/official-plugins');
const {supportedPluginFor:supports,validateCatalog,catalogUrl}=await load('server/plugin-catalog');
const {releaseTargets}=await load('scripts/release-integrity');

process.env.DEVKIT_PLUGINS_REPO = path.resolve(import.meta.dirname,'..');
const {catalog,fixtureOptions,signed,testPackage}=await load('scripts/test-plugins');
const {publicKey,onlineFixture}=await load('scripts/sign-fixture');
const workspaceIds = catalog.filter(p=>p.capability==='workspace-ui-v1').map(p=>p.id);
const supportedPluginFor = (item,platform)=>supports(item,platform,catalog);
const supportedPlugin = item=>supportedPluginFor(item,process.platform+'-'+process.arch);
const targets = ['win32-x64','linux-x64','linux-arm64','darwin-arm64'];

test('unsigned development and release inputs cannot act as signed plugin libraries', () => {
  for (const type of ['development', 'candidate']) {
    assert.throws(() => validateCatalog({ schema: 3, type, plugins: catalog }, publicKey));
  }
});

test('only compatible, explicitly bound UI and driver packages can load', () => {
  for (const platform of targets) {
    const entries = catalog.filter(row => supportedPluginFor(row, platform));
    assert.deepEqual(entries.filter(row => row.kind === 'driver').map(row => row.id), ['serial-driver-' + platform]);
    for (const id of workspaceIds) {
      const item = entries.find(row => row.id === id);
      assert.ok(item, id);
      for (const change of [{version:'1.0.0', contributes:undefined}, {kind:'tool'}, {apiVersion:3}, {capability:'other'}, {platforms:[platform]}])
        assert.equal(supportedPluginFor({...item,...change}, platform), false);
    }
  }
});

test('every package binds only its signed extension points on its supported platforms', () => {
  for (const item of catalog) {
    const platform = item.kind === 'driver' ? item.platforms[0] : targets[0];
    assert.ok(supportedPluginFor(item, platform), item.id);
    for (const contributes of [undefined, {}, { workspaces: [] }, { features: 'invalid' }, { unknown: ['slot'] },
      { tools: ['duplicate', 'duplicate'] }, { ...item.contributes, protocols: ['ssh'] }]) {
      assert.equal(supportedPluginFor({ ...item, contributes }, platform), false, item.id);
    }
  }
  const documents = catalog.find(p => p.id === 'documents'), excel = catalog.find(p => p.id === 'excel');
  assert.equal(supportedPlugin({ ...documents, contributes: { workspaces: ['projects'] } }), false);
  assert.equal(supportedPlugin({ ...documents, contributes: { workspaces: ['git'] } }), false);
  assert.equal(supportedPlugin({ ...excel, tools: ['code-format'], contributes: { tools: ['code-format'] } }), false);
  assert.equal(supportedPlugin({ ...excel, contributes: { ...excel.contributes, ...documents.contributes } }), false);
});

test('official tools, workspaces and local drivers install from independent signed sources', async t => {
  const root = await mkdtemp(path.join(tmpdir(),'devkit-signed-adapters-'));
  t.after(async () => { assert.equal(path.dirname(root),tmpdir()); await rm(root,{force:true,recursive:true,maxRetries:3}); });
  const selected = catalog.filter(supportedPlugin);
  assert.ok(selected.some(item=>item.kind==='resource'));
  assert.ok(selected.some(item=>item.kind==='runtime' && item.apiVersion===1));
  assert.ok(selected.some(item=>item.kind==='theme' && item.apiVersion===1));
  assert.ok(selected.some(item=>item.kind==='ui' && item.apiVersion===1));
  const proof = await fixtureOptions(root);
  t.diagnostic('Isolated packages with V3 receipts: '+selected.map(row=>row.id).join(', '));
  const offlineFolder = path.join(root,'media');
  await mkdir(offlineFolder);
  const offline = createOfficialPluginStore({...proof,directory:path.join(root,'offline'),fetchPackage:() => assert.fail('offline network access')});
  await offline.setOfflineFolder(offlineFolder);
  const { files } = onlineFixture(catalog);
  const requests = new Set();
  const online = createOfficialPluginStore({publicKey,directory:path.join(root,'online'),
    fetchPackage:async url => {
      if (files.has(url)) {
        requests.add(url);
        return new Response(files.get(url));
      }
      const item = selected.find(row => row.url === url);
      assert.ok(item, 'Unexpected download ' + url);
      return new Response(await readFile(await testPackage(item.id)));
    },
  });
  const remote = await online.check();
  assert.ok(requests.has(catalogUrl) && requests.size > 1);
  assert.deepEqual(requests, new Set(files.keys()));
  for (const item of selected) {
    assert.ok(remote.some(row => row.online && row.id === item.id));
    await copyFile(await testPackage(item.id), path.join(offlineFolder,item.filename));
    await online.install(item.id,false,true);
    assert.equal(online.current(item.id).sha256,item.sha256);
    const marker = JSON.parse(await readFile(path.join(root, 'online', item.id + '.json')));
    assert.equal(marker.proof.type, 'receipt');
    assert.ok(marker.proof.plugins.every(p => p.logicalId === item.logicalId));
    assert.ok(validateCatalog(marker.proof, publicKey).some(p => p.sha256 === item.sha256));
  }
  const local = (await offline.scanOffline()).packages.map(row => row.plugin);
  assert.deepEqual(local.map(item => item.id).sort(),selected.map(item => item.id).sort());
  for (const item of local) {
    const {id} = item;
    // Each case starts with an empty store, including after the provider
    // itself has already finished its install/uninstall round trip.
    const providers = (item.requires ?? []).filter(r=>!r.optional).map(r=>
      local.find(p=>p.provides?.some(c=>c.id===r.id && c.version>=r.min && c.version<=r.max)));
    if (providers.length) await assert.rejects(offline.installOffline(id,item.sha256,item.filename), /需要能力/);
    for (const p of providers) await offline.installOffline(p.id,p.sha256,p.filename);
    await offline.installOffline(id,item.sha256,item.filename);
    assert.equal(offline.current(id).sha256,item.sha256);
    assert.throws(() => offline.publicFile(id,'server/driver.mjs'));
    assert.throws(() => offline.publicFile(id,'plugin.json'));
    await offline.change(id,'disable');
    assert.equal(offline.has(id),false);
    await offline.change(id,'enable');
    assert.equal(offline.current(id).sha256,item.sha256);
    await offline.change(id,'uninstall');
    assert.equal(offline.has(id),false);
    assert.ok(online.has(id));
    for (const p of providers) await offline.change(p.id,'uninstall');
  }
  assert.equal(offline.list().some(row => row.online),false);
});

test('the offline catalog is signed and contains all supported adapters', async () => {
  const doc = JSON.parse(signed);
  const plugins = validateCatalog(doc,publicKey);
  const platforms = releaseTargets('1.0.0').map(({platform,arch}) => platform + '-' + arch);
  assert.ok(plugins.every(p => platforms.some(target => supportedPluginFor(p,target)) && p.category && p.categoryName && p.categoryEn && p.icon));
  for (const id of ['mermaid','project-todos','ssh-node-linux-arm64','ssh-node-linux-x64','ssh-node-win32-x64','task-search',
    ...plugins.filter(p=>['tool-worker-v1','workspace-ui-v1'].includes(p.capability)).map(p=>p.id), 'project-archive','linux-manual','file-transfer','telnet', ...platforms.map(p => 'serial-driver-' + p)])
    assert.ok(plugins.some(p => p.id === id), 'Missing adapter: ' + id);
  doc.receipts[0].plugins[0].version = '99.0.0';
  assert.throws(() => validateCatalog(doc,publicKey), /签名/);
});

// Separate opt-in, read-only verification uses only the host's real release trust root.
if (process.env.DEVKIT_LIVE_CATALOG === '1') test('online V3 catalog packages install independently of local candidates', async t => {
  const root = await mkdtemp(path.join(tmpdir(),'devkit-live-v3-'));
  t.after(()=>rm(root,{force:true,recursive:true,maxRetries:3}));
  const online = createOfficialPluginStore({directory:path.join(root,'online')});
  const live = (await online.check()).filter(row=>row.online);
  assert.ok(live.length>0);
  for (const row of live) {
    await online.install(row.id,false,true);
    assert.equal(online.current(row.id).sha256,row.sha256);
  }
});

const {descriptors}=await import('../scripts/descriptors.mjs');
const driver=(await descriptors()).find(p=>p.id==='serial-driver');
const {compareRestoredPlugins}=await load('shared/plugin-recovery');
test('serial backup suggests the driver for the receiving platform while SSH targets remain unchanged', () => {
  const drivers = ['win32-x64','linux-x64','linux-arm64','darwin-arm64'];
  assert.deepEqual([...driver.targets].sort(), [...drivers].sort());
  for (const target of drivers) {
    const local = 'serial-driver-' + target;
    const rows = compareRestoredPlugins(['serial-driver-win32-x64','ssh-node-linux-arm64'].map(id =>
      ({id,version:'1.0.1',enabled:false})), catalog.filter(p=>p.id===local).map(p=>({...p,logicalId:driver.logicalId,name:target,status:'available'})));
    assert.deepEqual(rows.map(row=>row.id), [local,'ssh-node-linux-arm64']);
    assert.equal(rows[0].issue, 'missing');
    assert.equal(rows[1].issue, 'unknown');
  }
});

test('release validation uses the real reader without a business inventory or a signing secret',async()=>{
  const {validateHostCandidate}=await import('../scripts/validate-host-candidate.mjs');
  const {pluginManifest}=await load('scripts/plugin-fixture');
  const {pluginBase}=await load('server/plugin-catalog');
  function tool(id,hash,metadata) {
    const filename=id+'-1.0.0.devkit-plugin';
    return {...pluginManifest('echo','1.0.0',{id,tools:[id],contributes:{tools:[id]}}),
      ...metadata,filename,url:pluginBase+filename,size:256,sha256:hash.repeat(64)};
  }
  const provider=tool('demo-upper','a',{provides:[{id:'demo-bridge',version:1}]});
  const other=tool('demo-wire','b',{provides:provider.provides});
  const user=tool('demo-panel','c',{requires:[{id:'demo-bridge',min:1,max:1,optional:false}]});
  assert.match(await validateHostCandidate([provider,user],2,checkout),/^[a-f0-9]{64}$/);
  await assert.rejects(validateHostCandidate([provider,other,user],2,checkout),/demo-bridge/);
  await assert.rejects(validateHostCandidate([user],2,checkout),/demo-bridge/);
  await assert.rejects(validateHostCandidate([provider],2,path.join(checkout,'missing-checkout')),/Cannot find module/);
});
