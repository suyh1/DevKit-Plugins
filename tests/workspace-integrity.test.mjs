import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rename, readdir, rmdir, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildService } from '../scripts/build-service.mjs';
import { acquireWorkspaceLease } from './host-fixture/service.mjs';
import * as records from '../plugins/mock-data/server/collab-record.mjs';
import * as atomic from './host-fixture/atomic-file.mjs';
import { decodeShellOutput } from './host-fixture/shell-output.mjs';
import { outputWindow } from '../plugins/runbooks/service/output-window.mjs';

async function temporary(t) {
  const root = await mkdtemp(join(tmpdir(), 'workspace-integrity-'));
  t.after(() => rm(root, { force: true, recursive: true, maxRetries: 3 }));
  return root;
}

async function failReplace(file, fn) {
  await rename(file, file + '.original');
  await mkdir(file);
  try { await fn(); }
  finally { await rmdir(file); await rename(file + '.original', file); }
}

async function fixture(id, overrides = {}) {
  const { source } = await buildService(id);
  const { register } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  return register({
    ...atomic, ...records, acquireWorkspaceLease, workspaceLoader(_name, _file, create) {
      let promise;
      return { load: () => promise ??= create() };
    },
    createAuditLog: () => ({ record() {} }),
    buildShellCommand() { throw Error('Execution must not start'); },
    redactLogResult: log => log,
    displayLocalTimestamp: time => time.toISOString(), localFileTimestamp: () => 'sample',
    ...overrides,
  });
}

test('failed 41st capture keeps every committed snapshot reachable and removes the uncommitted file', async t => {
  const root = await temporary(t);
  const { createIncidentBlackbox } = await fixture('incident-blackbox');
  const mgr = await createIncidentBlackbox(root);
  for (let i = 0; i < 40; i++) await mgr.request('capture', {title:'s'+i});
  const before = await mgr.request('get');
  const folder = join(root,'incident-blackbox');
  await failReplace(join(folder,'index.json'),async () => {
    await assert.rejects(mgr.request('capture', {title:'rejected'}));
    assert.deepEqual(await mgr.request('get'), before);
    await assert.rejects(mgr.request('remove', before.items[0]));
    assert.deepEqual(await mgr.request('get'), before);
  });
  await mgr.close();
  const reopen = await createIncidentBlackbox(root);
  assert.deepEqual(await reopen.request('get'), before);
  for (const item of before.items) assert.equal((await reopen.request('detail',item)).snapshot.title,item.title);
  assert.equal((await readdir(folder)).length,41);
  await reopen.request('capture',{title:'retry'});
  await assert.rejects(reopen.request('detail',before.items.at(-1)),{status:404});
  assert.equal((await readdir(folder)).length,41);
  await reopen.close();
});

test('snapshot metadata reads use the committed index during replacement and after interruption', async t => {
  const root = await temporary(t);
  const folder = join(root,'incident-blackbox');
  let interrupt = false, checkedInFlight = false;
  let manager, id;
  async function committed(service) {
    const {snapshot} = await service.request('detail',{id});
    assert.equal(snapshot.title, 'saved');
    assert.equal(snapshot.severity, 'P1');
    assert.equal(snapshot.project, '');
    assert.equal(snapshot.rootCause, 'initial');
    assert.deepEqual(snapshot.clockOffsets, {});
    assert.ok(!('previousReview' in snapshot));
  }
  const { createIncidentBlackbox } = await fixture('incident-blackbox', {
    async atomicFile(file, bytes, ...args) {
      if (!interrupt) return atomic.atomicFile(file, bytes, ...args);
      if (file === join(folder, 'index.json')) {
        await committed(manager);
        checkedInFlight = true;
        throw Error('index interrupted');
      }
      if (JSON.parse(bytes).title === 'saved') throw Error('rollback interrupted');
      return atomic.atomicFile(file, bytes, ...args);
    },
  });
  manager = await createIncidentBlackbox(root);
  id = (await manager.request('capture', {title:'saved',severity:'P1',rootCause:'initial'})).snapshot.id;
  interrupt = true;
  const update = {id,title:'next',severity:'P3',project:'app',rootCause:'new',clockOffsets:{api:4}};
  await assert.rejects(manager.request('update-meta',update), /rollback interrupted/);
  await manager.close();
  assert.equal(checkedInFlight,true);
  interrupt = false;
  const reopened = await createIncidentBlackbox(root);
  await committed(reopened);
  const result = await reopened.request('update-meta',update);
  assert.equal(result.items[0].title,'next');
  const exported = JSON.parse((await reopened.request('export-bundle',{id})).text);
  assert.equal(exported.rootCause,'new');
  assert.deepEqual(exported.clockOffsets,{api:4});
  assert.ok(!('previousReview' in exported));
  await reopened.close();
});

test('snapshot body id mismatch prevents reading, editing or removing the wrong record', async t => {
  const root = await temporary(t);
  const { createIncidentBlackbox } = await fixture('incident-blackbox');
  const manager = await createIncidentBlackbox(root);
  const first = (await manager.request('capture',{title:'first'})).snapshot;
  const second = (await manager.request('capture',{title:'second'})).snapshot;
  const folder = join(root,'incident-blackbox');
  const file = id => join(folder,'snapshot-'+id+'.json');
  const original = await readFile(file(second.id));
  await writeFile(file(first.id),original);
  for (const action of ['detail','update-meta','remove'])
    await assert.rejects(manager.request(action,{id:first.id,title:'other'}),{status:409});
  assert.equal((await manager.request('get')).items.length,2);
  for (let i=2; i<40; i++) await manager.request('capture',{title:'s'+i});
  await assert.rejects(manager.request('capture',{title:'must not evict'}),{status:409});
  assert.equal((await manager.request('get')).items.length,40);
  assert.equal((await readdir(folder)).length,41);
  assert.deepEqual(await readFile(file(second.id)),original);
  assert.deepEqual(await readFile(file(first.id)),original);
  await manager.close();
});

test('failed runbook edits stay isolated from reads, later commits, deletion and execution', async t => {
  const root = await temporary(t);
  const { createOpsHub } = await fixture('runbooks');
  const mgr = await createOpsHub(root);
  const call = (action, payload) => mgr.request('runbooks',action,payload);
  const sample = {name:'demo',template:'sample A',params:[]};
  const [first] = (await call('upsert',sample)).items;
  await failReplace(join(root,'ops-hub','runbooks.json'), async () => {
    await assert.rejects(call('upsert',{...first, template:'rejected'}));
    await assert.rejects(call('remove',first));
    assert.deepEqual((await call('get')).items,[first]);
  });
  await Promise.all([call('upsert',sample),call('upsert',sample)]);
  const summary = (await call('get',{view:'list'})).items;
  assert.equal(summary.length,3);
  assert.equal(summary.at(-1).template,undefined);
  assert.deepEqual((await call('get',{view:'detail',selected:first.id})).item, first);
  await mgr.close();
  const reopen = await createOpsHub(root);
  const update = payload => reopen.request('runbooks','upsert',payload);
  assert.deepEqual((await reopen.request('runbooks','get')).items.at(-1),first);
  await update({...first, template:'sample C'});
  for (const action of ['run','upsert','remove'])
    await assert.rejects(reopen.request('runbooks',action,first),{status:409});
  await assert.rejects(reopen.request('runbooks','run',{id:first.id}),{status:409});
  await reopen.close();
});

test('bounded process output keeps both ends across fragmented multibyte text and oversized chunks', () => {
  for (const step of [1, 271, 200_000]) {
    const data = Buffer.from('开头' + '项目成功'.repeat(20_000) + '结束标记');
    const window = outputWindow(decodeShellOutput);
    for (let i=0;i<data.length;i+=step) window.add(data.subarray(i,i+step));
    assert.match(window.text(), /^开头.*仅保留首尾.*结束标记$/s);
    assert.ok(window.text().length < 32_100);
  }
});

test('a stable proxy list omits rows, clear invalidates the version and stale HAR export fails',async t => {
  const {createTrafficProxy} = await fixture('traffic-proxy');
  const proxy = await createTrafficProxy(await temporary(t));
  t.after(()=>proxy.close());
  const first = await proxy.request('get',{view:'list'});
  const get = () => proxy.request('get',{view:'list',captureVersion:first.captureVersion});
  assert.deepEqual(first.captures,[]);
  assert.equal((await get()).captures,undefined);
  await proxy.request('clear');
  assert.deepEqual((await get()).captures,[]);
  await assert.rejects(proxy.request('export-har',{id:'missing'}),{status:404});
});

test('a frame template is saved in full or rejected and disabled auto-replies do not fire',async t => {
  const {createProtocolLab} = await fixture('protocol-lab');
  const manager = await createProtocolLab(await temporary(t));
  t.after(()=>manager.close());
  const fields = Array.from({length:64},(_,n)=>({name:'f'+n,type:'u8'}));
  const spec = (await manager.request('save-spec',{name:'valid',fields})).specs[0];
  await assert.rejects(manager.request('save-spec',{...spec,fields:[...fields,fields[0]]}),/64/);
  assert.equal((await manager.request('get')).specs[0].fields.length,64);
  const [listener] = (await manager.request('save-profile',{name:'loopback',protocol:'tcp-server',host:'127.0.0.1',port:0,
    autoReplies:[{match:'ping',reply:'obsolete',delayMs:750}]})).profiles;
  const [bound] = (await manager.request('connect',listener)).profiles;
  const [client] = (await manager.request('save-profile',{name:'client',protocol:'tcp-client',host:'127.0.0.1',port:bound.port})).profiles;
  await manager.request('connect',client);
  await manager.request('send',{id:client.id,mode:'text',data:'ping'});
  await t.waitFor(async()=>assert.equal((await manager.request('frames',listener)).frames[0]?.text,'ping'));
  await manager.request('save-profile',{...listener,autoReplies:[]});
  await new Promise(resolve=>setTimeout(resolve,800));
  assert.equal((await manager.request('frames', client)).frames.some(r=>r.text==='obsolete'),false);
});

test('Whiteboard sends committed mark/erase deltas and recovers missed revisions in full', async t => {
  const directory = await temporary(t);
  const manager = await (await fixture('whiteboard')).open({directory,section:'whiteboard'});
  t.after(() => manager.close());
  const {id,revision} = await manager.request('create',{name:'test',width:25,height:25});
  const mark = {tool:'pen',width:2,color:'#ff0000',points:[[1,2],[3,4]]};
  const added = await manager.request('mark',{id,mark});
  const delta = await manager.request('read',{id,revision,delta:true});
  assert.equal(delta.append.id,added.markId);
  assert.equal(delta.base,revision);
  assert.ok(!('marks' in delta));
  assert.equal((await manager.request('read',{id,revision})).marks.length,1);
  const erased = await manager.request('erase',{id,markId:added.markId});
  assert.equal((await manager.request('read',{id,revision:added.revision,delta:true})).erase,added.markId);
  assert.equal((await manager.request('read',{id,revision,delta:true})).marks.length,0);
  assert.equal(await manager.request('read',{id,revision:erased.revision,delta:true}),null);
});
