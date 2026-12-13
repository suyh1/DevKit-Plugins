import { fromHost, hostDependency } from './host.mjs';
import { fixture as serviceFixture, serviceTest } from './service-fixture.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import http from 'node:http';
const { closeListener, listen }=await fromHost("server/http-listener.mjs");
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
const JSZip=hostDependency('jszip');
const { pluginManifest, publicKey, signedCatalog, historicalCatalog }=await fromHost("scripts/plugin-fixture.mjs");
const { createOfficialPluginStore }=await fromHost("server/official-plugins.mjs");
const { catalogUrl }=await fromHost("server/plugin-catalog.mjs");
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
  const manifest = background ? pluginManifest('clockwork',version,{id,contributes:{workspaces:[id]},...metadata}) : pluginManifest(id, version, { name: id, ...metadata });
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
  const current = await pack('1.1.0', { id }, undefined, true), old = await pack('1.0.2', { id, contributes: undefined }, undefined, true);
  const { store: host, put, root, folder } = await fixture(t, current.item);
  const packageFile = await put(current.item.filename, current.bytes);
  const address = await sharing(t, host);
  const directory = path.join(root, 'client');
  const client = createOfficialPluginStore({ catalogFile: path.join(root, 'base.json'), directory, publicKey,
    fetchPackage: async url => new Response(url === catalogUrl ? signedCatalog(current.item) : current.bytes) });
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
    await writeFile(path.join(directory, id + '.json'), JSON.stringify({
      status: 'disabled', sha256: old.item.sha256, proof: JSON.parse(historicalCatalog(old.item)),
    }));
    const legacy = client.list()[0];
    assert.equal(legacy.status, 'incompatible');
    assert.equal(legacy.preference, 'disabled');
    assert.equal(legacy.recordedVersion, '1.0.2');
    await runPluginCommand(client, args);
    assert.equal(client.list()[0].installedVersion, '1.1.0');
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
