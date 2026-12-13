import { fromHost } from './host.mjs';
const {default:integrationCatalog}=await fromHost("scripts/integration-catalog.cjs");
import { fixtureSharing, fixture as serviceFixture, serviceTest, guestFixtures } from './service-fixture.mjs';
const { prepareProjectConfigs }=await fromHost("server/project-configs.mjs");
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { mkdir, mkdtemp, readFile, realpath, rm, rmdir, symlink, unlink, writeFile } from 'node:fs/promises';
const { createFileShares }=await fromHost("server/file-shares.mjs");
const { createProjectHost }=await fromHost("server/project-host.mjs");
const { createProjectStore }=await fromHost("server/project-store.mjs");
const { createKnowledgeBase } = await serviceFixture('documents');
import { pathToFileURL } from 'node:url';
const { createTodoPluginHost } = await serviceFixture('project-todos');
const { configureOfficialPlugins, createOfficialPluginStore }=await fromHost("server/official-plugins.mjs");
const { emptySharingServices, sharingServices: resolveSharing }=await fromHost("shared/sharing.mjs");

async function fixture(work) {
  const temp = await realpath(tmpdir());
  const root = await mkdtemp(path.join(temp, 'devkit-planning-sharing-'));
  try { await work(root); }
  finally {
    assert.equal(path.dirname(root), temp);
    assert.ok(path.basename(root).startsWith('devkit-planning-sharing-'));
    await rm(root, { recursive: true, force: true });
  }
}
async function bind() {
  const server = http.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  return { port, close: () => new Promise(resolve => server.close(resolve)) };
}
async function freePort() {
  const server = await bind();
  await server.close();
  return server.port;
}
function zipContents(bytes) {
  const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(end >= 0);
  let offset = bytes.readUInt32LE(end + 16);
  const entries = new Map();
  while (offset < end) {
    assert.equal(bytes.readUInt32LE(offset), 0x02014b50);
    const length = bytes.readUInt16LE(offset + 28);
    const local = bytes.readUInt32LE(offset + 42);
    const data = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    assert.equal(bytes.readUInt16LE(local + 8), 0);
    entries.set(bytes.toString('utf8', offset + 46, offset + 46 + length), bytes.toString('utf8', data, data + bytes.readUInt32LE(offset + 20)));
    offset += 46 + length + bytes.readUInt16LE(offset + 30) + bytes.readUInt16LE(offset + 32);
  }
  return entries;
}

serviceTest('portal enforces file, knowledge and TODO permissions and serializes concurrent edits', async () => fixture(async root => {
  const configs = path.join(root, 'configs'), dist = path.join(root, 'dist'), file = path.join(root, 'readme.txt');
  await mkdir(path.join(dist, '.vite'), { recursive: true });
  await writeFile(path.join(dist, '.vite/manifest.json'), JSON.stringify({ 'portal.html': { file: 'portal.html' } }));
  await writeFile(file, 'portal download');
  const store = await createProjectStore(configs);
  const files = await createFileShares(configs);
  const directory = path.join(root, 'plugins');
  const integration = process.env.DEVKIT_TEST_PLUGINS === '1';
  const plugins = integration
    ? configureOfficialPlugins(directory,{catalogFile:integrationCatalog})
    : createOfficialPluginStore({ directory, catalogFile: integrationCatalog });
  let createTodoLists;
  if (integration) {
    const { testPackage } = await fromHost("scripts/test-plugins.mjs");
    await plugins.importFile(await testPackage('documents'));
    await plugins.importFile(await testPackage('project-todos'));
    await plugins.importFile(await testPackage('linux-manual'));
    ({createTodoLists} = await import(pathToFileURL(plugins.file('project-todos', 'server/todo-lists.mjs')).href));
  }
  const todos = createTodoPluginHost(configs, plugins);
  const knowledge = await createKnowledgeBase(configs);
  const developmentDocs = await createKnowledgeBase(configs, 'dev-docs', plugins);
  const host = await createProjectHost(store, dist, { fileShares: () => files, pluginServices: guestFixtures({ 'project-todos': ['project-todos', todos], knowledge: ['documents', knowledge], 'dev-docs': ['documents', developmentDocs] }) });
  try {
    const { shares: [share] } = await files.request('save', { revision: 0, value: {
      name: '访客共享', paths: [file], port: await freePort(), enabled: true, published: true,
    } });
    let hiddenId, publishedId;
    if (createTodoLists) {
      hiddenId = (await todos.request('create', { name: '私有', body: '☐ 主机内部任务' })).selectedId;
      publishedId = (await todos.request('create', { name: '合作', published: true })).selectedId;
    }
    const services = emptySharingServices(fixtureSharing), viewer = emptySharingServices(fixtureSharing);
    services.knowledge = { enabled: true, edit: true };
    viewer.knowledge.enabled = true;
    services['dev-docs'] = { enabled: true, edit: true };
    viewer['dev-docs'].enabled = true;
    services['project-todos'] = { enabled: true, edit: true };
    services['file-shares'].enabled = true;
    viewer['project-todos'].enabled = true;
    const legacy = { ...services };
    delete legacy['project-todos'];
    delete legacy['file-shares'];
    const sharingServices = settings => resolveSharing(settings, fixtureSharing);
    assert.deepEqual(sharingServices({ services: legacy })['project-todos'], { enabled: false, edit: false });
    assert.deepEqual(sharingServices({ services: legacy })['file-shares'], { enabled: false });
    const { addresses: [address] } = await host.start({ host: '127.0.0.1', port: await freePort(), password: 'owner-test-only', services,
      visitors: [{ name: 'viewer', password: 'viewer-test-only', services: viewer }],
    });
    const origin = new URL(address).origin;
    const post = (route, value, cookie = '') => fetch(origin + '/api/' + route, {
      method: 'POST', headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(value),
    });
    async function login(password, visitor = '') {
      const response = await post('sharing/login', { password, visitor });
      assert.equal(response.status, 200);
      return response.headers.get('set-cookie').split(';')[0];
    }
    const readOnly = await login('viewer-test-only', 'viewer');
    const editor = await login('owner-test-only');
    assert.equal((await post('dev-docs/library', {})).status, 401);
    const manual = await (await post('dev-docs/library', {}, readOnly)).json();
    assert.deepEqual(manual.folders, createTodoLists ? ['Linux 命令大全'] : []);
    if (createTodoLists) {
      assert.equal(manual.pages.length, 23);
      assert.ok(manual.pages.some(page => page.body.includes('journalctl')));
      assert.equal((await post('dev-docs/remove', manual.pages[0], editor)).status, 404);
    }
    const guide = await (await post('dev-docs/create', { folder: '服务手册', title: '开发环境', body: '本机配置' }, editor)).json();
    assert.equal(guide.folder, '服务手册');
    assert.deepEqual(await knowledge.request('list'), []);
    assert.equal((await post('dev-docs/remove', guide, readOnly)).status, 403);
    if (createTodoLists) {
      await plugins.change('linux-manual', 'disable');
      assert.deepEqual(await developmentDocs.request('list'), [guide]);
      await plugins.change('linux-manual', 'enable');
      assert.equal((await developmentDocs.request('list')).length, 24);
      await plugins.change('linux-manual', 'uninstall');
    }
    const reopenedDocs = await createKnowledgeBase(configs, 'dev-docs', plugins);
    const persisted = await reopenedDocs.request('list');
    assert.ok(persisted.some(page => page.id === guide.id && page.body === '本机配置'));
    assert.deepEqual(persisted, [guide]);
    assert.equal((await post('knowledge/create-folder', {folder:'不允许'}, readOnly)).status, 403);
    assert.equal((await post('knowledge/library', {}, readOnly)).status, 200);
    const article = { title: '部署', kind: '部署手册', body: '步骤 A' };
    assert.equal((await post('knowledge/list', {})).status, 401);
    assert.equal((await post('knowledge/create', article, readOnly)).status, 403);
    const created = await (await post('knowledge/create', article, editor)).json();
    const edits = await Promise.all([1, 2].map(() => post('knowledge/save', { ...created, body: '步骤 B' }, editor)));
    assert.deepEqual(edits.map(reply => reply.status).sort(), [200, 409]);
    const [current] = await (await post('knowledge/list', {}, readOnly)).json();
    assert.equal(current.body, '步骤 B');
    assert.equal(current.history, undefined);
    const old = await (await post('knowledge/history', { id: current.id }, readOnly)).json();
    assert.deepEqual(old, [created]);
    const restore = { id: current.id, revision: 2, version: 1 };
    assert.equal((await post('knowledge/restore', restore, readOnly)).status, 403);
    const restored = await (await post('knowledge/restore', restore, editor)).json();
    assert.equal(restored.revision, 3);
    assert.equal(restored.body, article.body);
    const reopened = await createKnowledgeBase(configs);
    assert.deepEqual(await reopened.request('list'), [restored]);
    assert.equal((await post('knowledge/remove', restored, readOnly)).status, 403);
    assert.equal((await post('knowledge/remove', restored, editor)).status, 200);
    assert.equal((await post('knowledge/history', restore, editor)).status, 404);
    const browse = origin + '/api/file-shares/browse/' + share.id + '/';
    assert.equal((await fetch(browse)).status, 401);
    assert.equal((await fetch(browse, { headers: { Cookie: readOnly } })).status, 404);
    const published = (await (await post('file-shares/get', {}, editor)).json()).shares[0];
    assert.deepEqual(published.roots, [{ label: 'readme.txt', directory: false }]);
    assert.equal(await (await fetch(browse + '0', { headers: { Cookie: editor } })).text(), 'portal download');
    assert.equal((await post('file-shares/remove', { id: share.id }, editor)).status, 404);
    if (!createTodoLists) {
      assert.equal((await post('project-todos/get', {}, readOnly)).status, 404);
    } else {
      assert.equal((await post('project-todos/create', { name: '未授权' }, readOnly)).status, 403);
      assert.deepEqual((await (await post('project-todos/get', {}, readOnly)).json()).documents.map(item => item.id), [publishedId]);
      assert.equal((await post('project-todos/remove', { id: hiddenId, revision: 1 }, editor)).status, 404);
      const task = { id: publishedId, revision: 1, body: '发布:\r\n  ☐ 共同待办 @today\r\n' };
      const writes = await Promise.all([post('project-todos/save', task, editor), post('project-todos/save', task, editor)]);
      assert.deepEqual(writes.map(result => result.status).sort(), [200, 409]);
      const renamed = await post('project-todos/settings', { id: publishedId, revision: 2, name: '发布清单', published: false }, editor);
      assert.equal(renamed.status, 200);
      assert.equal((await renamed.json()).documents[0].published, true);
      const reloaded = await createTodoLists(configs);
      const documents = (await reloaded.request('get')).documents;
      assert.equal(documents.find(item => item.id === publishedId).body, '发布:\n  ☐ 共同待办 @today\n');
      assert.equal(documents.find(item => item.id === hiddenId).published, false);
    }
    await post('sharing/logout', {}, editor);
    assert.equal((await fetch(browse, { headers: { Cookie: editor } })).status, 401);
  } finally {
    await host.stop();
    await files.close();
    await todos.close();
    await store.close();
  }
}));

serviceTest('knowledge upgrades historical categories to tags and persists empty folders with stable document IDs', async () => fixture(async root => {
  const original={id:'known-id',project:'示例',kind:'项目交接',title:'交接',body:'旧版',revision:1,actor:'桌面端',updated:'2026-01-01'};
  await writeFile(path.join(root,'knowledge.json'), JSON.stringify({version:1,pages:[{...original,revision:2,body:'新版',history:[original]}]}));
  await prepareProjectConfigs(root);
  const library=await createKnowledgeBase(root);
  const [page]=await library.request('list');
  assert.deepEqual(page.tags,['项目交接']); assert.equal(page.folder,'');
  assert.deepEqual((await library.request('history',{id:page.id}))[0].tags,['项目交接']);
  await library.request('create-folder',{folder:' 基础知识 / 网络 '});
  const plain=await library.request('create',{title:'术语',body:'',folder:'基础知识/其他'});
  assert.deepEqual(plain.tags,[]);
  const restored=await library.request('restore',{id:page.id,revision:2,version:1});
  assert.equal(restored.id,'known-id');assert.equal(restored.body,'旧版');
  const reopened=await createKnowledgeBase(root);
  assert.deepEqual((await reopened.request('library')).folders.sort(),['基础知识/其他','基础知识/网络'].sort());
}));

serviceTest('flat planning files stay private to their providers and collisions preserve both copies',async () => fixture(async root=>{
  const { organizeConfigs } = await import('../../plugins/project-todos/server/config-layout.mjs');
  const group = path.join(root, 'planning');
  await mkdir(group);
  const names = ['todo-lists.json','knowledge.json','project-todos.json'];
  for(const name of names) await writeFile(path.join(root,name),name);
  await writeFile(path.join(root,'notes.txt'),'local');
  for (const name of ['project-todos.json','knowledge.json']) await writeFile(path.join(group,name),'newer');
  await assert.rejects(organizeConfigs(root),/新旧配置同名/);
  await assert.rejects(createKnowledgeBase(root),/新旧配置同名/);
  for(const name of names) assert.equal(await readFile(path.join(root,name),'utf8'),name);
  for(const name of ['project-todos.json','knowledge.json']){
    assert.equal(await readFile(path.join(group,name),'utf8'),'newer');
    await rm(path.join(group,name));
  }
  await organizeConfigs(root);
  await organizeConfigs(root);
  assert.equal(await readFile(path.join(root,'knowledge.json'),'utf8'),'knowledge.json');
  const data = JSON.stringify({version:1,pages:[]});
  await writeFile(path.join(root,'knowledge.json'), data);
  await createKnowledgeBase(root);
  for(const name of names){
    assert.equal(await readFile(path.join(group,name),'utf8'),name==='knowledge.json'?data:name);
    await assert.rejects(readFile(path.join(root,name)),{code:'ENOENT'});
  }
  assert.equal(await readFile(path.join(root,'notes.txt'),'utf8'),'local');
}));
