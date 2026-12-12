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
