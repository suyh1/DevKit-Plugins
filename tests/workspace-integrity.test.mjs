import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rename, readdir, rmdir, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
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
  await assert.rejects(proxy.request('clear'), { status: 409 });
  await proxy.request('clear', { captureVersion: first.captureVersion });
  await assert.rejects(proxy.request('clear', { captureVersion: first.captureVersion }), { status: 409 });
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

test('TCP listener sends only to verified sockets and skips delayed replies to departed clients', async t => {
  const { createProtocolLab } = await fixture('protocol-lab');
  const lab = await createProtocolLab(await temporary(t));
  t.after(() => lab.close());
  const host = '127.0.0.1';
  const [server] = (await lab.request('save-profile', { name: 'loopback', protocol: 'tcp-server', host, port: 0,
    autoReplies: [{ match: 'echo', reply: 'private', delayMs: 600 }] })).profiles;
  const [{ port }] = (await lab.request('connect', server)).profiles;
  const send = (recipients, all = false) => lab.request('send', { id: server.id, data: 'test', recipients, all });
  const status = async () => (await lab.request('frames', { id: server.id, summary: true, updatedAt: server.updatedAt }));
  async function connect(name, count) {
    const [profile] = (await lab.request('save-profile', { name, protocol: 'tcp-client', host, port })).profiles;
    await lab.request('connect', profile);
    await t.waitFor(async () => assert.equal((await status()).profile.clients.length, count));
    return profile;
  }
  assert.deepEqual((await status()).profile.clients, []);
  await assert.rejects(send([]), /接收方/);
  const a = await connect('A', 1);
  const target = (await status()).profile.clients[0];
  const b = await connect('B', 2);
  const both = (await status()).profile.clients.map(client => client.id);
  await assert.rejects(send(), /接收方/);
  await assert.rejects(send(both), /接收方/);
  await assert.rejects(send([target.id, target.id], true), { status: 409 });
  await send([target.id]);
  await t.waitFor(async () => assert.equal((await lab.request('frames', a)).frames[0]?.text, 'test'));
  assert.equal((await lab.request('frames', server)).frames[0].peer, target.address);
  await lab.request('send', { id: a.id, data: 'echo' });
  await t.waitFor(async () => assert.equal((await lab.request('frames', server)).frames[0].text, 'echo'));
  await lab.request('disconnect', a);
  await t.waitFor(async () => assert.equal((await status()).profile.clients.length, 1));
  await assert.rejects(send([target.id]), { status: 409 });
  await assert.rejects(send(both, true), { status: 409 });
  const c = await connect('C', 2);
  await assert.rejects(send(both, true), { status: 409 });
  await t.waitFor(async () => assert.equal((await status()).skipped, 1));
  assert.deepEqual((await lab.request('frames', b)).frames, []);
  assert.deepEqual((await lab.request('frames', c)).frames, []);
  await send((await status()).profile.clients.map(client => client.id), true);
  for (const profile of [b, c]) {
    await t.waitFor(async () => assert.equal((await lab.request('frames', profile)).frames[0]?.text, 'test'));
  }
});

test('SSE frame history reports full sizes while preserving the preview and a following event', async t => {
  const { createProtocolLab } = await fixture('protocol-lab');
  const manager = await createProtocolLab(await temporary(t));
  const payload = 'data: ' + 'y'.repeat(130000);
  const server = createServer((_,res)=>{
    res.writeHead(200, {'Content-Type':'text/event-stream'});
    res.write(payload+'\r\n');
    res.end('\r\ndata: next\n\n');
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{await manager.close();server.close();server.closeAllConnections();});
  const {profiles:[{id}]}=await manager.request('save-profile',{
    name:'test',protocol:'sse',url:'http://127.0.0.1:'+server.address().port,
  });
  await manager.request('connect',{id});
  await t.waitFor(async()=>assert.equal((await manager.request('frames',{id,summary:true})).frames.length,2));
  const {frames}=await manager.request('frames',{id});
  assert.equal(frames[0].text,'data: next');
  assert.equal(frames[1].bytes,Buffer.byteLength(payload));
  assert.equal(frames[1].truncated,true);
  assert.equal(frames[1].text,payload.slice(0,4096));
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

test('whiteboard migrates on commit, rolls back failed writes and replaces only the edited board', async t => {
  const directory = await temporary(t), folder=join(directory,'collaboration');
  const index = join(folder,'whiteboard.json');
  const boards = ['A','B','C'].map(name => ({ name, id:randomUUID(), revision:1, image:false, width:50,height:50,marks:[] }));
  const {id} = boards[1];
  const mark = {tool:'pen',width:2,color:'#ff0000',points:[[1,2],[3,4]]};
  await mkdir(folder);
  await writeFile(index, JSON.stringify(boards));
  const writes=[];
  const api=await fixture('whiteboard',{atomicFile:async(file,...args)=>{
    writes.push(file);
    return atomic.atomicFile(file,...args);
  }});
  const open = () => api.open({directory,section:'whiteboard'});
  const first = await open();
  const before = await first.request('list',{sync:true});
  assert.equal(writes.length,0);
  const updates = () => first.request('list', { view: 'updates' });
  await failReplace(index,async()=>assert.rejects(first.request('mark',{id,mark})));
  assert.deepEqual(await updates(), { updates: [] });
  assert.deepEqual(await readdir(folder),['whiteboard.json']);
  assert.deepEqual(JSON.parse(await readFile(index,'utf8')),boards);
  await first.request('mark',{id,mark});
  const {boards:refs}=JSON.parse(await readFile(index,'utf8'));
  assert.deepEqual(refs.map(r=>r.id),boards.map(b=>b.id));
  const file = join(folder,'board-'+refs[1].key+'.json');
  const committed = await updates();
  assert.equal(committed.updates.length, 1);
  assert.equal(committed.updates[0].id, id);
  const {version}=await first.request('list',{sync:true,version:before.version});
  assert.notEqual(version,before.version);
  let checks=0;
  await assert.rejects(first.request('mark',{id,mark},{authorize(){
    if(++checks===2)throw Error('访客权限变更');
  }}),/权限变更/);
  await failReplace(file,async()=>assert.rejects(first.request('mark',{id,mark})));
  assert.deepEqual(await updates(), committed);
  assert.deepEqual(await first.request('list',{sync:true,version}),{version});
  assert.equal(JSON.parse(await readFile(file,'utf8')).board.marks.length,1);
  writes.length=0;
  await Promise.all([first.request('mark',{id,mark}), first.request('mark',{id,mark})]);
  assert.deepEqual(writes,[file,file]);
  await first.close();
  const next=await open();
  const board=await next.request('read',{id});
  assert.equal(board.marks.length,3);
  assert.deepEqual((await next.request('list')).map(b=>b.name),['C','B','A']);
  await next.request('remove',board);
  await next.close();
  await assert.rejects(readFile(file),{code:'ENOENT'});
  const last=await open();
  assert.deepEqual((await last.request('list')).map(b=>b.name),['C','A']);
  await last.close();
  await rename(join(folder,'board-'+refs[0].key+'.json'),file);
  await assert.rejects(open(),/白板索引或内容不完整/);
});

test('whiteboard cleans only its retired volumes after every indexed board is verified', async t => {
  const directory = await temporary(t), folder = join(directory, 'collaboration');
  const index = join(folder, 'whiteboard.json');
  const api = await fixture('whiteboard');
  const open = () => api.open({directory, section:'whiteboard'});
  const first = await open();
  for (const name of ['keep','retired']) await first.request('create',{name,width:24,height:24});
  await first.close();
  const source = JSON.parse(await readFile(index,'utf8'));
  const retired = source.boards.pop();
  const file = key => join(folder,'board-'+key+'.json');
  const data = await readFile(file(retired.key),'utf8');
  const unrelated = [
    [join(folder,'board-unrelated.json'),data], [file(randomUUID()),data],
    [file(randomUUID()),'{"marks":[]}'], [file(randomUUID()),'{'],
    [join(folder,'board-'+retired.key+'.png'),'image'],
  ];
  const different = randomUUID();
  unrelated.push([file(different),data.replace(retired.key,different).replace(source.store,randomUUID())]);
  for (const [name,text] of unrelated) await writeFile(name,text);
  // Simulate the window between publishing a removal and unlinking the old file.
  await writeFile(index, JSON.stringify(source));
  const active = file(source.boards[0].key);
  await rename(active,active+'.hold');
  await assert.rejects(open(),/白板索引或内容不完整/);
  assert.equal(await readFile(file(retired.key),'utf8'),data);
  await rename(active+'.hold',active);
  const second = await open();
  assert.deepEqual((await second.request('list')).map(row=>row.name),['keep']);
  await second.close();
  await assert.rejects(readFile(file(retired.key)),{code:'ENOENT'});
  for (const [name,text] of unrelated) assert.equal(await readFile(name,'utf8'),text);
});

test('incident revisions guard every review write, export and knowledge publication even within one clock tick', async t => {
  const { createIncidentBlackbox } = await fixture('incident-blackbox');
  const root = await temporary(t);
  const manager = await createIncidentBlackbox(root);
  t.after(() => manager.close());
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-06-01T14:12:00Z') });
  const { snapshot } = await manager.request('capture', { title: 'revision', rootCause: 'old' });
  const { id, reviewedAt } = snapshot;
  const before = { id, expectedReview: reviewedAt };
  const saved = await manager.request('update-meta', { ...before, rootCause: 'new' });
  assert.ok(saved.snapshot.reviewedAt > reviewedAt);
  for (const action of ['update-meta', 'annotate', 'export-markdown', 'export-bundle', 'save-to-knowledge']) {
    await assert.rejects(manager.request(action, { ...before, text: 'must not append', rootCause: 'wrong' }), { status: 409 });
  }
  const next = { id, expectedReview: saved.snapshot.reviewedAt };
  const [added, duplicate] = await Promise.allSettled([
    manager.request('annotate', { ...next, text: 'once' }), manager.request('annotate', { ...next, text: 'twice' }),
  ]);
  assert.equal(added.status, 'fulfilled');
  assert.equal(duplicate.reason.status, 409);
  const latest = { id, expectedReview: added.value.snapshot.reviewedAt };
  assert.ok(latest.expectedReview > next.expectedReview);
  const report = await manager.request('export-markdown', latest);
  assert.equal(report.reviewedAt, latest.expectedReview);
  assert.match(report.text, /复盘版本/);
  const bundle = JSON.parse((await manager.request('export-bundle', latest)).text);
  assert.equal(bundle.rootCause, 'new');
  assert.equal(bundle.annotations.length, 1);
  assert.equal(bundle.annotations[0].text, 'once');
  assert.equal(bundle.reviewedAt, latest.expectedReview);
  await assert.rejects(manager.request('export-bundle', latest, { ensureCurrentSession() { throw Error('revoked'); } }), /revoked/);
});
