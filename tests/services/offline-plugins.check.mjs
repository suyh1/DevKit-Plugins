import { fromHost, hostDependency } from './host.mjs';
import { fixture as serviceFixture, serviceTest } from './service-fixture.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
const { closeListener, listen }=await fromHost("server/http-listener.mjs");
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
const JSZip=hostDependency('jszip');
const { pluginManifest, publicKey, signedCatalog, onlineFixture }=await fromHost("scripts/plugin-fixture.mjs");
const { createOfficialPluginStore }=await fromHost("server/official-plugins.mjs");
const { createOfflineSource }=await fromHost("server/offline-plugins.mjs");
const { validateCatalog, pluginBase } = await fromHost('server/plugin-catalog.mjs');
const { createCronManager } = await serviceFixture('cron-jobs');
const { runPluginCommand }=await fromHost("server/plugin-commands.mjs");

async function pack(version, metadata = {}, content = version, background = false) {
  const id = metadata.id || 'sketch', zip = new JSZip();
  if (background && version === '1.1.0') {
    const source = 'export const register = () => ({});';
    zip.file('server/service.mjs', source, { createFolders: false });
    metadata.permissions = [{ id: 'view', label: '查看', risk: 'read' }];
    metadata.actions = [{ entry: 'workspaces/' + id, id: 'get', permission: 'view', surfaces: ['service'],
      maxBytes: 64, scope: 'shared', write: false }];
    metadata.service = { version: 1, digest: createHash('sha256').update(source).digest('hex'),
      background: true, consent: { enable: '启用后执行计划', disable: '停用后暂停计划' } };
  }
  const manifest = background ? pluginManifest('clockwork',version,{id,contributes:{workspaces:[id]},...metadata}) : pluginManifest('sketch', version, { name: id, ...metadata });
  if (metadata.service) manifest.assets.files.push('server/service.mjs');
  zip.file('plugin.json', JSON.stringify(manifest));
  zip.file(background ? 'ui.js' : 'sketch.min.js', content);
  const bytes = await zip.generateAsync({ type: 'nodebuffer' });
  return { bytes, item: {
    ...manifest, filename: id + '-' + version + '.devkit-plugin',
    sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length,
  } };
}

async function fixture(t, ...items) {
  const root = await mkdtemp(path.join(tmpdir(), 'devkit-nested-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3 }));
  const folder = path.join(root, '离线目录'), catalogFile = path.join(root, 'base.json');
  await mkdir(folder);
  await writeFile(catalogFile, signedCatalog(...items));
  const store = createOfficialPluginStore({
    catalogFile, publicKey, directory: path.join(root, 'installed'),
    fetchPackage: () => assert.fail('an offline scan must not request a package'),
  });
  await store.setOfflineFolder(folder);
  async function put(relative, content) {
    const file = path.join(folder, relative);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
    return file;
  }
  return { folder, root, store, put };
}

const loopback = '127.0.0.1';
async function sharing(t, store) {
  const socket = http.createServer();
  await listen(socket, 0, loopback);
  const { port } = socket.address();
  await closeListener(socket);
  const options = { folder: await store.offlineFolder(), port, host: loopback };
  assert.equal(store.library.status().running, false);
  await assert.rejects(store.library.start({ ...options, folder: path.dirname(options.folder) }), /文件夹/);
  const status = await store.library.start(options);
  t.after(() => store.library.stop());
  assert.equal(status.running, true);
  assert.deepEqual(status.addresses, ['http://127.0.0.1:' + port]);
  return status.addresses[0];
}

serviceTest('cron installs bind consent to the selected package and keep paused jobs paused across every source', async t => {
  const id = 'cron-jobs';
  const current = await pack('1.1.0', { id }, undefined, true), old = await pack('1.0.2', { id }, undefined, true);
  const { store: host, put, root, folder } = await fixture(t, current.item);
  const packageFile = await put(current.item.filename, current.bytes);
  const address = await sharing(t, host);
  const directory = path.join(root, 'client');
  const { files } = onlineFixture([current.item]);
  const client = createOfficialPluginStore({ catalogFile: path.join(root, 'base.json'), directory, publicKey,
    fetchPackage: async url => new Response(files.get(url) ?? current.bytes) });
  await client.setOfflineFolder(folder);
  const manager = await createCronManager(path.join(root, 'configs'), client);
  t.after(() => manager.close());
  await manager.request('upsert', { name: 'restored', enabled: true, schedule: '0 0 1 1 *', timezone: 'UTC', command: 'unused' });
  const paused = () => {
    assert.equal(client.has(id), false);
    assert.equal(manager.pausedJobCount, 1);
  };
  const preview = await client.previewImport(packageFile);
  assert.equal(preview.status, 'available');
  paused(); // Cancelling a preview changes nothing.
  await writeFile(packageFile, old.bytes);
  await assert.rejects(client.importFile(packageFile, { ...preview, confirmSchedule: true }), /校验失败/);
  paused();
  await writeFile(packageFile, current.bytes);
  await client.importFile(packageFile, { ...preview, confirmSchedule: true });
  assert.equal(manager.pausedJobCount, 0);
  const stale = await client.previewImport(packageFile);
  await client.change(id, 'disable');
  await assert.rejects(client.importFile(packageFile, stale), /状态已变化/);
  paused();

  for (const args of [['import', packageFile], ['install', id, '--offline'], ['install', id, '--lan', address], ['install', id]]) {
    await client.change(id, 'uninstall');
    assert.match(await runPluginCommand(client, args), /enable cron-jobs/);
    paused();
    await runPluginCommand(client, args);
    paused();
    const installed = JSON.parse(await readFile(path.join(directory, id + '.json')));
    assert.equal(installed.status, 'disabled');
    assert.equal(installed.proof.type, 'receipt');
    assert.deepEqual(installed.proof.plugins.map(p => p.sha256), [current.item.sha256]);
    assert.equal(client.list()[0].installedVersion, current.item.version);
    paused();
  }
  await client.importFile(packageFile);
  paused();
  await runPluginCommand(client, ['enable', id]);
  assert.equal(manager.pausedJobCount, 0);
  const { jobs, history } = await manager.request('get');
  assert.ok(Date.parse(jobs[0].nextRunAt) > Date.now());
  assert.deepEqual(history, []);
});

test('a multi-page V3 download installs offline and over LAN without retaining unrelated receipts', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'devkit-library-'));
  t.after(() => rm(root, { recursive:true, force:true, maxRetries:3 }));
  // Give each synthetic package its own valid manifest and a typical long
  // command sample. The whole library exceeds one page even before signing.
  const archives = await Promise.all(Array.from({length:64}, (_,n) => {
    const id = 'sample-' + n;
    return pack('1.0.0', {
      id, contributes:{tools:[id]}, desktop:[{group:'tools',id,sample:'示例数据'.repeat(400)}],
    });
  }));
  const items = archives.map(row => row.item);
  const {snapshot, files} = onlineFixture(items);
  assert.equal(snapshot.head.root.type, 'index');
  const packages = new Map(archives.map(({item,bytes}) => [pluginBase + item.filename,bytes]));
  const downloads = [];
  const online = createOfficialPluginStore({
    directory:path.join(root,'online'), publicKey,
    fetchPackage:async url => {
      downloads.push(url);
      const data = files.get(url) ?? packages.get(url);
      assert.ok(data, 'Unexpected network request ' + url);
      return new Response(data);
    },
  });
  const saved = await online.downloadAll(root);
  assert.deepEqual(saved.errors, []);
  assert.equal(saved.downloaded, items.length);
  assert.deepEqual(new Set(downloads), new Set([...files.keys(), ...packages.keys()]));
  const data = await readFile(path.join(saved.folder, 'plugin-catalog-v3.json'));
  assert.ok(data.length > 256 * 1024);
  const library = JSON.parse(data);
  assert.deepEqual(Object.keys(library).sort(), ['receipts','schema','type']);
  assert.equal(library.type, 'library');
  assert.deepEqual(validateCatalog(library,publicKey).map(p=>p.id).sort(), items.map(p=>p.id).sort());
  const isolated = name => createOfficialPluginStore({
    directory:path.join(root,name), publicKey, fetchPackage:() => assert.fail('Unwanted network access'),
  });
  const offline = isolated('offline');
  await offline.setOfflineFolder(saved.folder);
  const scan = await offline.scanOffline();
  assert.equal(scan.packages.length,items.length);
  const first = scan.packages[0];
  await offline.installOffline(first.plugin.id,first.plugin.sha256,first.filename,first.plugin);
  assert.equal(offline.current(first.plugin.id).sha256,first.plugin.sha256);

  const address = await sharing(t,offline);
  const index = await (await fetch(address + '/v3/index.json')).json();
  assert.equal(index.type, 'library-index');
  assert.equal(index.count, items.length);
  assert.ok(index.pages > 1);
  const client = isolated('client');
  const remote = await client.library.scan(address);
  assert.deepEqual(remote.packages.map(x=>x.plugin.id).sort(),items.map(p=>p.id).sort());
  const {plugin:last} = remote.packages.at(-1);
  await client.library.install({address,id:last.id,sha256:last.sha256,expected:last});
  await offline.library.stop();
  const record = JSON.parse(await readFile(path.join(root,'client',last.id + '.json')));
  assert.equal(record.proof.type,'receipt');
  assert.deepEqual(validateCatalog(record.proof,publicKey).map(p=>p.id),[last.id]);
  assert.equal(isolated('client').current(last.id).sha256,last.sha256);
});

test('the CLI and both offline readers reject a bare package matched only by a displaced V3 snapshot', async t=>{
  const root=await mkdtemp(path.join(tmpdir(),'devkit-restore-snapshot-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const folder=path.join(root,'media'),directory=path.join(root,'store');
  await mkdir(folder);
  const old=await pack('1.0.0'), latest=await pack('1.0.1');
  const first=onlineFixture([old.item],3);
  const next=onlineFixture([latest.item],4,first.snapshot);
  const archive=path.join(folder,old.item.filename);
  await writeFile(archive,old.bytes);
  let files=first.files;
  const client=createOfficialPluginStore({directory,publicKey,fetchPackage:async url=>new Response(files.get(url))});
  await client.check();
  files=next.files;
  await client.check();
  await writeFile(path.join(directory,'catalog-v3.json'),JSON.stringify(first.snapshot));
  await assert.rejects(runPluginCommand(client,['import',archive]),/重新同步/);
  await client.setOfflineFolder(folder);
  assert.ok((await client.scanOffline()).packages.every(row=>!row.plugin));
  assert.equal(client.current(old.item.id),undefined);
  assert.equal((await client.check())[0].version,'1.0.1');
  await assert.rejects(client.previewImport(archive),/校验失败/);
});

// Neither the new provider nor the new consumer can be enabled first.
// Use actual V3 receipts and a loopback listener for all three update paths.
async function linkedFixture(t, origin) {
  const pair = api=>Promise.all(['sample-adaptor','sample-reader'].map((id,i)=>pack(api+'.0.0',{
    id,contributes:{tools:[id]},
    permissions:[api===1 ? {id:'inspect',label:'查看示例',risk:'read'} : {id:'edit-sample',label:'修改示例',risk:'write'}],
    ...(i===0 ? {provides:[{id:'sample-stream',version:api}]} :
      {requires:[{id:'sample-stream',min:api,max:api,optional:false}]}),
  })));
  const before = await pair(1), after = await pair(2);
  const { root, folder, put } = await fixture(t,...before.map(p=>p.item));
  for (const row of before) await put(row.item.filename,row.bytes);
  const {files} = onlineFixture(after.map(p=>p.item),2);
  for (const {item,bytes} of after) files.set(pluginBase+item.filename,bytes);
  const get = async url=>{
    assert.ok(files.has(url),'Unrecognized URL '+url);
    return new Response(files.get(url));
  };
  const directory = path.join(root,'client');
  const reopen = () => createOfficialPluginStore({
    directory,publicKey,catalogFile:path.join(root,'base.json'),
    fetchPackage: origin==='online' ? get : ()=>assert.fail('Unexpected online fallback'),
  });
  const client = reopen();
  await client.setOfflineFolder(folder);
  for (const {item} of before) {
    await client.installOffline(item.id,item.sha256,item.filename);
    assert.equal(client.current(item.id).version,'1.0.0');
  }
  let address, library, host;
  if (origin==='online') await client.check();
  else {
    host=createOfficialPluginStore({directory:path.join(root,'sender'),publicKey,fetchPackage:get});
    const saved=await host.downloadAll(root);
    assert.deepEqual(saved.errors,[]);
    library=saved.folder;
    if (origin==='offline') await client.setOfflineFolder(library);
    else {
      await host.setOfflineFolder(library);
      address=await sharing(t,host);
    }
  }
  const row = (id,store=client)=>store.list().find(p=>p.id===id);
  async function choose(id) {
    if (origin==='online') return {plugin:row(id)};
    const scan=origin==='offline' ? await client.scanOffline() : await client.library.scan(address);
    return scan.packages.find(p=>p.plugin?.id===id);
  }
  const update = ({plugin,filename}) => origin==='online' ? client.install(plugin.id,true,true,plugin)
    : origin==='offline' ? client.installOffline(plugin.id,plugin.sha256,filename,plugin)
      : client.library.install({address,id:plugin.id,sha256:plugin.sha256,expected:plugin});
  function check(expected,store=client) {
    for (const {item} of expected) {
      assert.equal(store.current(item.id)?.sha256,item.sha256);
      assert.equal(row(item.id,store).status,'enabled');
      assert.equal(row(item.id,store).installedVersion,item.version);
    }
  }
  return {before,after,client,choose,update,row,reopen,check,library,host,files,address};
}

for (const origin of ['offline','lan']) test(origin+' rechecks the selected snapshot between loading peers and committing',async t=>{
  const { after, host, files, address, library }=await linkedFixture(t,origin);
  const [first,peer]=after;
  const root=path.dirname(library);
  let checks=0;
  const probe=createOfflineSource({
    directory:path.join(root,'probe'),publicKey,readBaseline:()=>({plugins:[]}),readCache:()=>null,list:()=>[],
    async activate(bytes,plugin,proof,updating,source,expected,relatedSource) {
      assert.equal(source,origin==='lan'?'lan':'folder');
      assert.equal(plugin.sha256,first.item.sha256);
      const related=await relatedSource();
      const target=related.plugins.find(item=>item.id===peer.item.id);
      const loaded=await related.load(target);
      assert.equal(loaded.proof.type,'receipt');
      assert.deepEqual(loaded.bytes,peer.bytes);
      await related.check();
      // Even if the chosen bytes are unchanged, a new source generation
      // cannot be substituted between the approval and the final write.
      const extra=await pack('1.0.0',{id:'sample-extra',contributes:{tools:['sample-extra']}});
      const next=onlineFixture([...after,extra].map(row=>row.item),3);
      for (const [url,data] of next.files) files.set(url,data);
      files.set(pluginBase+extra.item.filename,extra.bytes);
      assert.deepEqual((await host.downloadAll(root)).errors,[]);
      if (origin==='lan') await host.library.refresh();
      await assert.rejects(related.check(),/变化/);
      checks++;
    },
  });
  if (origin==='offline') await probe.setOfflineFolder(library);
  const scan=origin==='offline' ? await probe.scanOffline() : await probe.library.scan(address);
  const {plugin,filename}=scan.packages.find(row=>row.plugin.id===first.item.id);
  if (origin==='offline') await probe.installOffline(plugin.id,plugin.sha256,filename,plugin);
  else await probe.library.install({address,id:plugin.id,sha256:plugin.sha256,expected:plugin});
  assert.equal(checks,1);
});

test('linked offline updates discover renamed archives and revalidate each detached receipt',async t=>{
  const {before,after,client,choose,update,check,library}=await linkedFixture(t,'offline');
  const manual=path.join(path.dirname(library),'手工收集');
  const receipts=JSON.parse(signedCatalog(...after.map(row=>row.item))).receipts;
  for (const [index,{bytes}] of after.entries()) {
    const part=path.join(manual,String(index));
    await mkdir(part,{recursive:true});
    await writeFile(path.join(part,'已改名.devkit-plugin'),bytes);
    await writeFile(path.join(part,'plugin-catalog-v3.json'),JSON.stringify(receipts[index]));
  }
  await client.setOfflineFolder(manual);
  const choice=await choose(after[1].item.id);
  assert.ok(choice.plugin.linkedUpdates.some(row=>row.id===after[0].item.id));
  const companion=path.join(manual,'0','plugin-catalog-v3.json');
  await writeFile(companion,'{}');
  await assert.rejects(update(choice));
  check(before);
  await writeFile(companion,JSON.stringify(receipts[0]));
  await update(await choose(after[1].item.id));
  check(after);
});

for (const origin of ['online','offline','lan']) {
  for (const selected of [0,1]) test(origin+' updates and rolls back an enabled dependency pair from '+(selected?'consumer':'provider'),async t=>{
    const {before,after,client,choose,update,row,reopen,check}=await linkedFixture(t,origin);
    check(before);
    const {id}=after[selected].item, peer=after[1-selected].item;
    const choice=await choose(id);
    const linked=choice.plugin.linkedUpdates?.find(item=>item.id===peer.id);
    assert.equal(linked?.sha256,peer.sha256);
    assert.equal(linked.installedVersion,'1.0.0');
    assert.equal(linked.preference,'enabled');
    assert.deepEqual(linked.permissions,peer.permissions);
    const unconfirmed=structuredClone(choice);
    delete unconfirmed.plugin.linkedUpdates;
    await assert.rejects(update(unconfirmed));
    const stale=structuredClone(choice);
    stale.plugin.linkedUpdates.find(item=>item.id===peer.id).sha256='0'.repeat(64);
    await assert.rejects(update(stale));
    const altered=structuredClone(choice);
    altered.plugin.linkedUpdates.find(item=>item.id===peer.id).permissions=[];
    await assert.rejects(update(altered),/权限|变化/);
    check(before);
    await client.withPlugin(peer.id,()=>assert.rejects(update(choice),/正在处理任务/));
    check(before);
    await update(choice);
    check(after);
    check(after,reopen());
    const rollback=row(id);
    assert.equal(rollback.rollbackVersion,'1.0.0');
    const prior=before[1-selected].item;
    const target=rollback.linkedRollbacks?.find(item=>item.id===prior.id);
    assert.equal(target?.sha256,prior.sha256);
    assert.deepEqual(target.permissions,prior.permissions);
    await assert.rejects(client.change(id,'rollback',{...rollback,linkedRollbacks:[]}));
    check(after);
    await client.change(id,'rollback',rollback);
    check(before);
    const restored=reopen();
    check(before,restored);
    for (const {item} of after) assert.equal(row(item.id,restored).skipVersion,item.version);
  });

  test(origin+' refuses a changed peer and preserves a disabled consumer through rollback', async t=>{
    const {before,after,client,choose,update,row,reopen,check,library,files}=await linkedFixture(t,origin);
    const [provider,reader]=after;
    const choice=await choose(reader.item.id);
    const setPeer = bytes=>origin==='online' ? files.set(pluginBase+provider.item.filename,bytes)
      : writeFile(path.join(library,provider.item.categoryName,provider.item.filename),bytes);
    await setPeer(Buffer.alloc(provider.bytes.length));
    await assert.rejects(update(choice));
    check(before);
    check(before,reopen());
    await setPeer(provider.bytes);
    await update(await choose(reader.item.id));
    check(after);
    const stale=row(provider.item.id);
    await client.change(reader.item.id,'disable',row(reader.item.id));
    await assert.rejects(client.change(provider.item.id,'rollback',stale));
    assert.equal(row(provider.item.id).installedSha256,provider.item.sha256);
    await client.change(provider.item.id,'rollback',row(provider.item.id));
    const restored=reopen();
    assert.equal(restored.current(provider.item.id).sha256,before[0].item.sha256);
    const disabled=row(reader.item.id,restored);
    assert.equal(disabled.status,'disabled');
    assert.equal(disabled.preference,'disabled');
    assert.equal(disabled.installedSha256,reader.item.sha256);
    await restored.change(reader.item.id,'rollback',disabled);
    const rolledBack=row(reader.item.id,restored);
    assert.equal(rolledBack.status,'disabled');
    assert.equal(rolledBack.installedSha256,before[1].item.sha256);
    await restored.change(reader.item.id,'enable',rolledBack);
    check(before,restored);
  });
}
