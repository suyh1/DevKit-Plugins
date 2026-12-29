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
