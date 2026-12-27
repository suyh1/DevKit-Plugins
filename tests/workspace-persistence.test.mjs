import { serviceFixture } from './host-fixture/service.mjs';
import { createFrameHistory } from '../plugins/protocol-lab/service/frame-history.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
const { createDbWorkbench } = await serviceFixture('db-workbench');
const { createContainersManager } = await serviceFixture('containers');
const { createProtocolLab } = await serviceFixture('protocol-lab');

const cases = [
  [createDbWorkbench, 'db-workbench/state.json', 'query', 'savedQueries', 'title', { sql: 'SELECT 1' }],
  [createDbWorkbench, 'db-workbench/state.json', 'connection', 'connections', 'name', { engine: 'redis', password: 'test-only' }],
  [createContainersManager, 'containers/projects.json', 'project', 'projects', 'name', { directory: tmpdir() }],
  [createProtocolLab, 'protocol-lab/state.json', 'profile', 'profiles', 'name', { protocol: 'tcp-server', port: 0 }],
  [createProtocolLab, 'protocol-lab/state.json', 'spec', 'specs', 'name', { fields: [{ name: 'flag', type: 'u8' }] }],
];

async function blockWrite(file, stage) {
  const target = stage === 'create' ? path.dirname(file) : file;
  await rename(target, target + '.original');
  if (stage === 'replace') await mkdir(target);
  return async () => {
    if (stage === 'replace') await rm(target, { recursive: true });
    await rename(target + '.original', target);
  };
}

for (const [open, relative, kind, collection, key, fields] of cases) {
  test(kind + ' writes isolate failed inserts, overwrites and deletes across reads, retries and restart', async t => {
    const root = await mkdtemp(path.join(tmpdir(), 'devkit-save-'));
    const file = path.join(root, relative);
    let manager = await open(root);
    t.after(async () => { await manager.close(); await rm(root, { recursive: true, force: true }); });
    const save = (name, id) => manager.request('save-' + kind, { ...fields, [key]: name, id });
    const current = async () => (await manager.request('get'))[collection];
    const first = (await save('first'))[collection][0];
    const original = structuredClone(await current());
    for (const stage of ['create', 'replace']) {
      const unblock = await blockWrite(file, stage);
      const failed = stage === 'create' ? { code: 'ENOENT' } : /EISDIR|EPERM|EACCES|ENOTDIR|EEXIST/;
      await assert.rejects(save('rejected'), failed);
      assert.deepEqual(await current(), original);
      await assert.rejects(save('overwrite', first.id), failed);
      assert.deepEqual(await current(), original);
      await assert.rejects(manager.request('remove-' + kind, first), failed);
      assert.deepEqual(await current(), original);
      await unblock();
    }
    await Promise.all([save('second'), save('third')]);
    const expected = ['third', 'second', ...original.map(item => item[key])];
    assert.deepEqual((await current()).map(item => item[key]), expected);
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8'))[collection].map(item => item[key]), expected);
    await manager.close();
    manager = await open(root);
    assert.deepEqual((await current()).map(item => item[key]), expected);
    await save('renamed', first.id);
    assert.equal((await current()).find(item => item.id === first.id)[key], 'renamed');
    await manager.request('remove-' + kind, first);
    assert.equal((await current()).some(item => item.id === first.id), false);
  });
}

test('protocol history stores bounded raw prefixes, evicts globally and per endpoint, and does not decode while receiving', () => {
  const history = createFrameHistory();
  const bytes = Buffer.alloc(128 * 1024, 1);
  const fields = [{ get type() { throw Error('unexpected decode'); } }];
  const add = (id, index) => history.add(id, { id: id + index, peer: '' }, bytes, fields);
  add('first', 0);
  bytes.fill(9);
  const [row] = history.rows('first');
  assert.equal(row.raw.length, 64 * 1024);
  assert.equal(row.raw[0], 1);
  assert.equal(row.decoded, undefined);
  for (let i = 1; i <= 100; i++) add('first', i);
  const retained = history.rows('first');
  assert.ok(retained.length > 1 && retained.length <= 64);
  assert.equal(retained[0].header.id, 'first100');
  const ids = ['a', 'b', 'c', 'd', 'e'];
  for (const id of ids) for (let n = 0; n < 60; n++) add(id, n);
  assert.deepEqual(history.rows('first'), []);
  assert.equal(history.rows('e').length, 60);
  const size = ids.flatMap(id => history.rows(id)).reduce((n, frame) => n + frame.raw.length, 0);
  assert.ok(size <= 16 * 1024 * 1024);
  for (const id of ids) history.clear(id);
  for (let n = 0; n < 301; n++) history.add('tiny', { id: String(n), peer: '' }, Buffer.alloc(1), []);
  assert.equal(history.rows('tiny').length, 300);
  assert.equal(history.rows('tiny').at(-1).header.id, '1');
});

test('failed protocol changes preserve the original listener, received frames and template binding', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'devkit-profile-'));
  const file = path.join(root, 'protocol-lab/state.json');
  const manager = await createProtocolLab(root);
  t.after(async () => { await manager.close(); await rm(root, { recursive: true, force: true }); });
  const [listener] = (await manager.request('save-profile', {
    name: 'local', protocol: 'tcp-server', port: 0, specId: 'builtin-modbus',
  })).profiles;
  const [bound] = (await manager.request('connect', listener)).profiles;
  const [client] = (await manager.request('save-profile', {
    name: 'client', protocol: 'tcp-client', host: '127.0.0.1', port: bound.port,
  })).profiles;
  assert.equal(JSON.parse(await readFile(file, 'utf8')).profiles.find(row => row.id === listener.id).port, 0);
  await manager.request('connect', client);
  await manager.request('send', { id: client.id, mode: 'text', data: 'before' });
  const frames = () => manager.request('frames', listener);
  await t.waitFor(async () => assert.equal((await frames()).frames[0]?.text, 'before'));
  const summary = await manager.request('frames', { id: listener.id, summary: true });
  assert.equal(summary.frames[0].text, undefined);
  assert.equal(summary.frames[0].excerpt, undefined);
  const preview = await manager.request('frames', { id: listener.id, summary:true, excerpts:true });
  assert.equal(preview.frames[0].excerpt,'before');
  assert.equal(preview.frames[0].hexExcerpt,'62 65 66 6F 72 65');
  assert.equal(preview.frames[0].decoded,undefined);
  const cursor = summary.frames[0].id;
  const delta = () => manager.request('frames', { id: listener.id, summary: true, cursor });
  const detail = () => manager.request('frames', { id: listener.id, detailId: cursor });
  assert.deepEqual((await delta()).frames, []);
  assert.equal((await detail()).frame.text, 'before');
  const unblock = await blockWrite(file, 'create');
  await assert.rejects(manager.request('remove-spec', { id: listener.specId }), { code: 'ENOENT' });
  await assert.rejects(manager.request('save-profile', { ...listener, port: 10001 }), { code: 'ENOENT' });
  await assert.rejects(manager.request('remove-profile', listener), { code: 'ENOENT' });
  const current = await frames();
  assert.equal(current.profile.specId, listener.specId);
  assert.equal(current.profile.status, 'connected');
  assert.equal(current.profile.port, bound.port);
  assert.equal(current.frames[0].text, 'before');
  await unblock();
  await manager.request('save-spec', {
    id: listener.specId, name: 'new', fields: [{ name: 'payload', type: 'bytes' }],
  });
  assert.equal((await detail()).frame.decoded[0].name, 'slave');
  const edit = await manager.request('save-profile', { ...bound, autoReplies: [{ match: 'PING', reply: 'OK' }] });
  assert.equal(edit.reconfigured, false);
  await manager.request('send', { id: client.id, mode: 'text', data: 'PING' });
  await t.waitFor(async () => assert.equal((await manager.request('frames', client)).frames[0]?.text, 'OK'));
  const updates = await delta();
  assert.equal(updates.reset, false);
  assert.equal(updates.frames.length, 2);
  const received = updates.frames.find(frame => frame.dir === 'rx');
  const changed = await manager.request('frames', { id: listener.id, detailId: received.id });
  assert.equal(changed.frame.decoded[0].name, 'payload');
  assert.equal(changed.frame.decoded[0].value, '50 49 4E 47');
  await manager.request('save-profile', { ...bound, autoReplies: [{ matchMode: 'hex', match: '0x50 49', reply: 'ACK' }] });
  await manager.request('send', { id: client.id, mode: 'text', data: 'PING', summary: true });
  await t.waitFor(async () => assert.equal((await manager.request('frames', client)).frames[0]?.text, 'ACK'));
  await manager.request('remove-spec', { id: listener.specId });
  assert.equal((await detail()).frame.decoded[0].name, 'slave');
  await manager.request('clear-frames', listener);
  assert.equal((await delta()).reset, true);
  assert.equal((await detail()).frame, null);
  const removed = await manager.request('remove-profile', listener);
  assert.equal(removed.profiles.some(row => row.id === listener.id), false);
  assert.deepEqual(await frames(), { profile: null, frames: [] });
});

test('optional local list previews stay out of the shared and cross-plugin read paths', async () => {
  const containers = await serviceFixture('containers');
  const protocol = await serviceFixture('protocol-lab');
  assert.equal(protocol.shared, undefined);
  assert.equal(protocol.dependency, undefined);
  const calls = [];
  const manager = {
    async request(...args) {
      calls.push(args);
      return { projects: [{ id: 'private' }], containers: [{ id: 'running' }] };
    },
  };
  assert.deepEqual(await containers.dependency(manager, 'get', { withProjects: true }),
    { containers: [{ id: 'running' }] });
  assert.deepEqual(calls, [['get', {}, { edit: false, control: false }]]);
  await assert.rejects(containers.dependency(manager, 'read-compose', { withProjects: true }), { status: 403 });
  assert.equal(calls.length, 1);
});
