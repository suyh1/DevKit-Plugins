import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { mkdir, mkdtemp, readFile, rm, writeFile, stat, unlink } from 'node:fs/promises';
import { fromHost } from './host.mjs';
import { fixture as serviceFixture, serviceTest } from './service-fixture.mjs';
const { saveConfigArchive } = await fromHost('server/config-archive.mjs');
const { prepareConfigRestore, applyConfigRestore } = await fromHost('server/config-restore.mjs');

serviceTest('whiteboard index, background and independent board edits round-trip through a configs backup', async t => {
  const root=await mkdtemp(path.join(tmpdir(),'devkit-board-restore-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const source=path.join(root,'source'), target=path.join(root,'target'), zip=path.join(root,'boards.zip');
  await mkdir(target);
  const api=await serviceFixture('whiteboard');
  const manager=await api.open({directory:source,section:'whiteboard'});
  const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
  const {id}=await manager.request('create',{name:'image',width:1,height:1,image});
  await manager.request('create',{name:'empty',width:20,height:20});
  await manager.request('mark',{id,mark:{tool:'text',width:2,color:'#abcdef',points:[[0,0]],text:'note'}});
  const expected=await manager.request('read',{id});
  const updates = await manager.request('list', { view: 'updates' });
  assert.equal(updates.updates.length, 2);
  const list=await manager.request('list');
  const synced=await manager.request('list',{sync:true});
  assert.equal(synced.items.length,2);
  assert.deepEqual(synced.items,list);
  assert.deepEqual(await manager.request('list',{sync:true,view:'file-times'}),synced);
  const view={view:'file-times'};
  const {fileTimes}=await manager.request('list',view);
  assert.equal(fileTimes.length,2);
  const folder=path.join(source,'collaboration');
  const index=JSON.parse(await readFile(path.join(folder,'whiteboard.json'),'utf8'));
  for(const ref of index.boards){
    const file=path.join(folder,'board-'+ref.key+'.json');
    const board=list.find(row=>row.id===ref.id);
    assert.deepEqual(fileTimes.find(row=>row.id===ref.id),
      {id:ref.id,revision:board.revision,mtime:Number((await stat(file,{bigint:true})).mtimeMs)});
  }
  for(const failAt of [1,2]){
    let calls=0;
    await assert.rejects(manager.request('list',view,{authorize(){if(++calls===failAt)throw Error('Permission denied')}}),/Permission denied/);
  }
  assert.deepEqual(await manager.request('list',{sync:true,version:synced.version}),{version:synced.version});
  await saveConfigArchive(source,zip);
  await manager.close();
  await (await prepareConfigRestore(target,zip)).queue();
  await applyConfigRestore(target);
  const restored=await api.open({directory:target,section:'whiteboard'});
  assert.deepEqual(await restored.request('list'),list);
  assert.deepEqual(await restored.request('read',{id}),expected);
  assert.equal(await restored.request('image',{id}),image);
  const {items}=await restored.request('list',{sync:true});
  assert.deepEqual(items,list);
  assert.deepEqual(await restored.request('list', { view: 'updates' }), updates);
  const times=await restored.request('list',view);
  assert.equal(times.fileTimes.length,2);
  const lost=path.join(target,'collaboration','board-'+index.boards[0].key+'.json');
  await unlink(lost);
  const fallback=await restored.request('list',view);
  assert.deepEqual(fallback.fileTimes,times.fileTimes.filter(row=>row.id!==index.boards[0].id));
  assert.deepEqual(await restored.request('list'),list);
  await restored.close();
});


serviceTest('legacy whiteboards keep their original list and have no individual file timestamp before migration', async t => {
  const root=await mkdtemp(path.join(tmpdir(),'devkit-board-v1-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  await mkdir(path.join(root,'collaboration'));
  const index=path.join(root,'collaboration','whiteboard.json');
  const board={id:'00000000-0000-4000-a000-000000000000',revision:1,created:1234,name:'legacy',marks:[],width:20,height:20};
  const original=JSON.stringify([board]);
  await writeFile(index,original);
  const api=await serviceFixture('whiteboard');
  const manager=await api.open({directory:root,section:'whiteboard'});
  const view={view:'file-times'};
  assert.deepEqual(await manager.request('list',view),{fileTimes:[]});
  assert.deepEqual(await manager.request('list',{view:'updates'}),{updates:[]});
  assert.equal(await readFile(index,'utf8'),original);
  const list=await manager.request('list');
  assert.deepEqual((await manager.request('list',{sync:true})).items,list);
  await manager.request('create',{name:'new',width:10,height:10});
  const stamp=(await manager.request('list',view)).fileTimes.find(row=>row.id===board.id);
  assert.ok(stamp.mtime>board.created);
  assert.deepEqual(await manager.request('read',{id:board.id}),board);
  const changes = async () => (await manager.request('list', { view: 'updates' })).updates.find(row => row.id === board.id);
  assert.equal(await changes(), undefined);
  await manager.request('rename', { id: board.id, revision: 1, name: 'legacy' });
  assert.equal(await changes(), undefined);
  await manager.request('rename', { id: board.id, revision: 2, name: 'Edited legacy' });
  assert.ok((await changes()).updatedAt > board.created);
  await manager.close();
});

serviceTest('the library timestamps committed edits and never accepts client dates or stale revisions', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'devkit-board-edits-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3 }));
  const api = await serviceFixture('whiteboard');
  const open = () => api.open({ directory: root, section: 'whiteboard' });
  const manager = await open();
  const view = { view: 'updates' };
  const times = () => manager.request('list', view);
  const fake = { lastEdit: { revision: 1, at: 12 }, updatedAt: 12 };
  const board = await manager.request('create', { name: 'Review', width: 40, height: 60, ...fake });
  const { id, created } = board;
  assert.deepEqual(Object.keys(board).sort(), ['count', 'created', 'height', 'id', 'image', 'name', 'revision', 'width']);
  assert.deepEqual(await times(), { updates: [{ id, revision: 1, updatedAt: created }] });
  const start = await manager.request('list', { sync: true });
  assert.deepEqual(start.items, [board]);
  assert.deepEqual(await manager.request('list', { ...view, sync: true }), start);
  await assert.rejects(manager.request('list', view, { authorize() { throw Error('revoked'); } }), /revoked/);
  const mark = { tool: 'pen', width: 2, color: '#ff0000', points: [[1, 2], [3, 4]] };
  t.mock.timers.enable({ apis: ['Date'], now: created + 1000 });
  const add = await manager.request('mark', { id, mark, ...fake });
  assert.deepEqual(await times(), { updates: [{ id, revision: 2, updatedAt: created + 1000 }] });
  const delta = await manager.request('read', { id, revision: 1, delta: true });
  assert.deepEqual(Object.keys(delta).sort(), ['append', 'base', 'name', 'revision']);
  assert.equal(delta.append.id, add.markId);
  assert.ok(!('lastEdit' in await manager.request('read', { id })));
  t.mock.timers.tick(1000);
  await manager.request('erase', { id, markId: add.markId });
  assert.deepEqual(await times(), { updates: [{ id, revision: 3, updatedAt: created + 2000 }] });
  t.mock.timers.tick(1000);
  await manager.request('rename', { id, revision: 3, name: '  Review  ' });
  assert.deepEqual(await times(), { updates: [{ id, revision: 4, updatedAt: created + 2000 }] });
  await manager.request('rename', { id, revision: 4, name: 'Approved' });
  const changed = { updates: [{ id, revision: 5, updatedAt: created + 3000 }] };
  assert.deepEqual(await times(), changed);
  t.mock.timers.tick(1000);
  await assert.rejects(manager.request('rename', { id, revision: 5, name: '  ' }), { status: 400 });
  await assert.rejects(manager.request('rename', { id, revision: 4, name: 'stale' }), { status: 409 });
  await assert.rejects(manager.request('erase', { id, markId: add.markId }), { status: 404 });
  let calls = 0;
  await assert.rejects(manager.request('mark', { id, mark }, {
    authorize() { if (++calls === 2) throw Error('revoked'); },
  }), /revoked/);
  assert.deepEqual(await times(), changed);
  const synced = await manager.request('list', { sync: true, version: start.version });
  assert.deepEqual(synced.items, [{ ...board, revision: 5, name: 'Approved' }]);
  assert.deepEqual(await manager.request('list', { sync: true, version: synced.version }), { version: synced.version });
  await manager.close();
  t.mock.timers.reset();
  const restarted = await open();
  assert.deepEqual(await restarted.request('list', view), changed);
  await restarted.request('remove', { id, revision: 5 });
  assert.deepEqual(await restarted.request('list', view), { updates: [] });
  await restarted.close();
});

serviceTest('an older v2 writer or a missing or invalid timestamp never turns a file date into an edit', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'devkit-board-v2-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3 }));
  const folder = path.join(root, 'collaboration');
  await mkdir(folder);
  const id = '00000000-0000-4000-a000-000000000000';
  const key = '00000000-0000-4000-a000-000000000001';
  const file = path.join(folder, 'board-' + key + '.json');
  const index = path.join(folder, 'whiteboard.json');
  const original = JSON.stringify({ version: 2, boards: [{ id, key }] });
  await writeFile(index, original);
  const api = await serviceFixture('whiteboard');
  const open = () => api.open({ directory: root, section: 'whiteboard' });
  const view = { view: 'updates' };
  const board = { id, revision: 3, created: 1234, name: 'old', image: false, marks: [], width: 20, height: 20 };
  for (const lastEdit of [undefined, { revision: 2, at: 5678 }, { revision: 3, at: 'bad' }, { revision: 3, at: 9e15 }]) {
    const data = JSON.stringify({ ...board, lastEdit });
    await writeFile(file, data);
    const manager = await open();
    assert.deepEqual(await manager.request('list', view), { updates: [] });
    assert.deepEqual(await manager.request('read', { id }), board);
    assert.equal(await readFile(file, 'utf8'), data);
    await manager.close();
  }
  const manager = await open();
  await manager.request('rename', { id, revision: 3, name: 'updated' });
  const { updates } = await manager.request('list', view);
  assert.equal(updates[0].revision, 4);
  assert.ok(updates[0].updatedAt > board.created);
  await manager.close();
  assert.equal(await readFile(index, 'utf8'), original);
  const restarted = await open();
  assert.deepEqual(await restarted.request('list', view), { updates });
  await restarted.close();
});
