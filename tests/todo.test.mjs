import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createTodoLists } from '../plugins/project-todos/server/todo-lists.mjs';

test('Todo persists edits, denies guest writes and detects stale revisions', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'plugin-todos-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const store = await createTodoLists(dir);
  const result = await store.request('create', {name:'Release', body:'☐ test', published:false});
  const doc = result.documents.find(d => d.id === result.selectedId);
  const guest = await store.request('get', {}, {portal:true});
  assert.ok(!guest.documents.some(d => d.id === doc.id));
  await assert.rejects(store.request('save',doc,{portal:true}), {status:403});
  await store.request('save',{...doc, body:'✔ test'});
  await assert.rejects(store.request('save',doc), {status:409});
  await store.close();
  const restored = await createTodoLists(dir);
  assert.equal((await restored.request('get')).documents.find(d => d.id === doc.id).body, '✔ test');
  await restored.close();
});

test('Todo sends only changed bodies, honours sharing and expires known revisions on reopen', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'plugin-todos-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const store = await createTodoLists(dir);
  const { selectedId: id, generation } = await store.request('create', {name:'Large', body:'✓'.repeat(50000), published:true, known:{}});
  const known = { [id]: 1 };
  const cached = await store.request('get', {known, generation}, {portal:true});
  assert.deepEqual(cached.documents.find(row => row.id === id), {id, revision:1});
  const edited = await store.request('save', {id, revision:1, body:'other', known, generation});
  assert.equal(edited.documents.find(row => row.id === id).body, 'other');
  await store.request('settings', {id, name:'Hidden', revision:2, published:false});
  const read = {known:{[id]:3}, generation};
  assert.ok(!(await store.request('get', read, {portal:true})).documents.some(row => row.id === id));
  await store.close();
  const restored = await createTodoLists(dir);
  assert.equal((await restored.request('get',read)).documents.find(row => row.id === id).body,'other');
  await restored.close();
});
