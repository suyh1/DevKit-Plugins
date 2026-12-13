import { fromHost, hostDependency } from './host.mjs';
const {default:integrationCatalog}=await fromHost("scripts/integration-catalog.cjs");
import { fixture as serviceFixture, serviceTest } from './service-fixture.mjs';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, readdir, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import test from 'node:test';
const JSZip=hostDependency('jszip');
const { saveConfigArchive, configRestoreDirectory, inventoryName, inventoryLimit }=await fromHost("server/config-archive.mjs");
const { applyConfigRestore, cancelConfigRestore, pendingConfigRestore, prepareConfigRestore, readRestoredPlugins }=await fromHost("server/config-restore.mjs");
import { mockFixture } from './service-fixture.mjs';
const { createCronManager } = await serviceFixture('cron-jobs');
const { createKnowledgeBase } = await serviceFixture('documents');
const { compareRestoredPlugins }=await fromHost("shared/plugin-recovery.mjs");
const { publicKey, signedCatalog, pluginManifest }=await fromHost("scripts/plugin-fixture.mjs");
const { createOfficialPluginStore }=await fromHost("server/official-plugins.mjs");
const { acquireProjectLock }=await fromHost("server/project-lock.mjs");
const { createTodoPluginHost } = await serviceFixture('project-todos');

const signedPackages = process.env.DEVKIT_TEST_PLUGINS === '1';

async function pluginMigration(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'devkit-plugin-restore-'));
  const source = path.join(root, 'desktop', 'configs'), target = path.join(root, 'service', 'configs');
  const zip = path.join(root, 'DevKit-configs.zip');
  const opened = [];
  t.after(async () => {
    for (const resource of opened) await resource.close();
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  });
  const store = directory => createOfficialPluginStore({
    directory, catalogFile: integrationCatalog,
    fetchPackage: () => assert.fail('restoring configs must not download plugins'),
  });
  const desktop = store(path.join(root, 'desktop', 'official-plugins')), service = store(target + '.plugins');
  const library = path.join(root, 'desktop-media');
  await mkdir(library);
  await desktop.setOfflineFolder(library);
  async function install(plugins, ...ids) {
    const { testPackage } = await fromHost("scripts/test-plugins.mjs");
    for (const id of ids) await plugins.importFile(await testPackage(id));
  }
  async function restore(files) {
    const records = desktop.list().filter(item => item.installedVersion).map(item => ({
      id: item.id, version: item.installedVersion, enabled: item.status === 'enabled',
    }));
    await saveConfigArchive(source, zip, desktop);
    const archive = await JSZip.loadAsync(await readFile(zip));
    assert.deepEqual(Object.values(archive.files).filter(entry => !entry.dir).map(entry => entry.name).sort(),
      [...files, inventoryName].map(file => 'configs/' + file).sort());
    assert.deepEqual(JSON.parse(await archive.file('configs/' + inventoryName).async('text')), { schema: 1, plugins: records });
    const pending = await prepareConfigRestore(target, zip, service);
    assert.equal(pending.files, files.length);
    assert.deepEqual(pending.pluginInventory, records);
    assert.deepEqual((await pending.queue()).pluginInventory, records);
    assert.deepEqual((await pendingConfigRestore(target)).pluginInventory, records);
    assert.deepEqual(await readRestoredPlugins(target), {});
    assert.deepEqual((await applyConfigRestore(target, service)).pluginInventory, records);
    assert.deepEqual(await readRestoredPlugins(target), { pluginInventory: records });
    await assert.rejects(readFile(path.join(target, inventoryName)), { code: 'ENOENT' });
    if (process.platform !== 'win32') assert.equal((await stat(path.join(target, configRestoreDirectory, inventoryName))).mode & 0o777, 0o600);
    for (const file of files) assert.deepEqual(await readFile(path.join(target, file)), await readFile(path.join(source, file)));
    assert.equal(await service.offlineFolder(), '');
    assert.ok(service.list().every(item => item.status === 'available'));
    await assert.rejects(readdir(service.directory), { code: 'ENOENT' });
  }
  return { source, target, desktop, service, install, restore, track(resource) { opened.push(resource); return resource; } };
}

serviceTest('configs ZIP retains document history and job settings without starting overdue jobs on a host missing the plugins', async t => {
  const { source, target, desktop, service, install, restore, track } = await pluginMigration(t);
  if (signedPackages) await install(desktop, 'documents', 'cron-jobs');
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.parse('2026-01-01T00:00:00Z') });
  const docs = await createKnowledgeBase(source);
  const first = await docs.request('create', { title: '服务交接', body: '初稿' });
  const edited = await docs.request('save', { ...first, body: '交接完成' });
  const cron = await createCronManager(source, desktop);
  let original;
  try {
    const task = { schedule: '* * * * *', command: 'echo ready', timezone: 'UTC' };
    await cron.request('upsert', { ...task, name: '暂不执行', enabled: false });
    original = await cron.request('upsert', { ...task, name: '巡检', enabled: true });
  } finally { await cron.close(); }
  await restore(['planning/knowledge.json', 'cron-jobs/state.json']);
  const restored = track(await createCronManager(target, service));
  assert.equal(restored.pausedJobCount, 1);
  t.mock.timers.tick(180_000);
  assert.deepEqual(await restored.request('get'), original);
  const library = await createKnowledgeBase(target);
  assert.deepEqual(await library.request('list'), [edited]);
  assert.equal((await library.request('history', edited))[0].body, first.body);
  if (signedPackages) {
    await install(service, 'documents', 'cron-jobs');
    assert.deepEqual(await service.withPlugin('documents', () => library.request('list')), [edited]);
    assert.equal(restored.pausedJobCount, 0);
    t.mock.timers.tick(1000);
    const { jobs, history } = await restored.request('get');
    assert.deepEqual(jobs, [{ ...original.jobs[0], nextRunAt: '2026-01-01T00:04:00.000Z' }, original.jobs[1]]);
    assert.deepEqual(history, []);
  }
});

serviceTest('signed todo and Mock packages reopen migrated records after a separate installation on the new host', {
  skip: !signedPackages,
}, async t => {
  const { source, target, desktop, service, install, restore, track } = await pluginMigration(t);
  await install(desktop, 'project-todos', 'mock-data');
  const todos = track(createTodoPluginHost(source, desktop));
  const { documents } = await todos.request('create', { name: '迁移核对', body: '☐ 确认目标主机' });
  await desktop.change('project-todos', 'disable');
  const collab = track(await mockFixture(source, desktop));
  const mock = await collab.request('mock', 'create', {
    name: '订单详情', method: 'GET', path: '/orders/:id', published: true, active: 0,
    scenarios: [{ name: '已创建', status: 200, delay: 0, body: '{"created":true}', format: 'json' }],
  });
  await restore(['planning/todo-lists.json', 'collaboration/mock.json']);
  const targetTodos = track(createTodoPluginHost(target, service));
  const targetCollab = track(await mockFixture(target, service));
  assert.throws(() => targetTodos.request('get'), { status: 404 });
  await assert.rejects(targetCollab.request('mock', 'list'), { status: 404 });
  await install(service, 'project-todos', 'mock-data');
  assert.equal(desktop.has('project-todos'), false);
  assert.equal(targetTodos.available, true);
  assert.deepEqual((await targetTodos.request('get')).documents, documents);
  const reopened = await targetCollab.request('mock', 'read', { id: mock.id });
  assert.equal(reopened.key, mock.key);
  assert.deepEqual(reopened.scenarios, mock.scenarios);
});

async function fixture(t) {
  const parent = await mkdtemp(path.join(tmpdir(), 'devkit-restore-test-'));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const source = path.join(parent, 'source');
  const destination = path.join(parent, 'target');
  const zip = path.join(parent, 'DevKit-configs.zip');
  await mkdir(path.join(source, 'projects', 'empty'), { recursive: true });
  await writeFile(path.join(source, 'projects', '配置信息.json'), '{"message":"测试"}');
  await writeFile(path.join(source, 'second.txt'), 'second');
  await mkdir(path.join(source, configRestoreDirectory));
  await writeFile(path.join(source, configRestoreDirectory, 'older-backup.txt'), 'excluded');
  await saveConfigArchive(source, zip);
  await mkdir(destination);
  await writeFile(path.join(destination, 'original.txt'), 'original');
  return { source, destination, zip, parent };
}

serviceTest('the last frame template stays deleted after restart and ZIP migration, with no stale endpoint binding', async t => {
  const { createProtocolLab } = await serviceFixture('protocol-lab');
  const { source, destination, zip } = await fixture(t);
  const lab = await createProtocolLab(source);
  const [builtin] = (await lab.request('get')).specs;
  assert.equal(builtin.id, 'builtin-modbus');
  await lab.request('save-profile', { name: 'local', protocol: 'tcp-server', specId: builtin.id });
  const removed = await lab.request('remove-spec', { id: builtin.id });
  assert.deepEqual(removed.specs, []);
  assert.equal(removed.profiles[0].specId, '');
  await lab.close();
  async function checkEmpty(root) {
    const reopened = await createProtocolLab(root);
    const { specs, profiles } = await reopened.request('get');
    assert.deepEqual(specs, []);
    assert.equal(profiles[0].specId, '');
    await reopened.close();
  }
  await checkEmpty(source);
  await saveConfigArchive(source, zip);
  await (await prepareConfigRestore(destination, zip)).queue();
  await applyConfigRestore(destination);
  await checkEmpty(destination);
  const file = path.join(source, 'protocol-lab/state.json');
  await writeFile(file, '{"profiles":[]}');
  const legacy = await createProtocolLab(source);
  assert.deepEqual((await legacy.request('get')).specs, [builtin]);
  await legacy.close();
  await writeFile(file, '{"specs":null}');
  await assert.rejects(createProtocolLab(source), /帧模板配置格式无效/);
});
