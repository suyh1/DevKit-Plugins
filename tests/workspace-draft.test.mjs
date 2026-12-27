import assert from 'node:assert/strict';
import test from 'node:test';
import { act } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

function session() {
  return {
    read(schema) { return this.slot?.schema === schema ? this.slot.data : undefined; },
    publish(schema, draft) {
      const slot = this.slot = draft && { schema, ...draft };
      return () => { if (slot) delete slot.save; };
    },
  };
}

async function type(view, selector, value) {
  const input = view.container.querySelector(selector);
  assert.ok(input, selector);
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, value);
    input.dispatchEvent(new view.window.Event('input', { bubbles: true }));
  });
}

test('incident notes and root cause survive plugin replacement, save to the original snapshot and clear on success', async t => {
  const draftSession = session(), calls = [];
  const snapshot = {
    id: 'original', title: 'review', host: {}, rootCause: 'saved', timeline: [], severity: 'P2',
    sections: { services: [], ports: [], logSnippets: [] },
  };
  const view = await mountWorkspace(t, 'incident-blackbox', { draftSession }, {
    'devkit:v1/operations': { async opsRequest(_, action, payload) {
      calls.push([action, payload]);
      if (action === 'update-meta') snapshot.rootCause = payload.rootCause;
      return { items: [{ id: 'original', title: 'review', severity: 'P2' }], snapshot: structuredClone(snapshot) };
    } },
  });
  const cause = 'textarea[placeholder^=记录初步]', note = 'textarea[placeholder^=向时间线]';
  await act(async()=>[...view.container.querySelectorAll('button')].find(button=>button.textContent.includes('编辑根因')).click());
  await type(view, cause, 'draft cause');
  await type(view, note, 'draft note');
  assert.equal(draftSession.slot.resource, 'original');
  await view.render({ active: false });
  await view.render({ active: true, key: 'new-version' });
  assert.equal(view.container.querySelector(cause).value, 'draft cause');
  assert.equal(view.container.querySelector(note).value, 'draft note');
  await act(async () => { assert.equal(await draftSession.slot.save(), true); });
  assert.deepEqual(calls.slice(-2), [
    ['update-meta', { id: 'original', rootCause: 'draft cause' }],
    ['annotate', { id: 'original', tag: '线索', text: 'draft note' }],
  ]);
  assert.equal(draftSession.slot, null);
  await type(view, cause, 'only in this session');
  await view.render({ key: 'read-only', canEdit: false });
  assert.equal(view.container.querySelector(cause),null);
  assert.equal(view.container.querySelector('.incident-cause p').textContent, 'draft cause');
  assert.equal(draftSession.slot, null);
});

test('Compose recovery keeps the previous file baseline and never overwrites a different path', async t => {
  const draftSession = session(), writes = [];
  const file = { path: 'a.yaml', content: 'disk', backupPath: '' };
  const view = await mountWorkspace(t, 'containers', { draftSession }, {
    'devkit:v1/operations': { async opsRequest(_, action, payload) {
      if (action === 'get') return { projects: [{ id: 'a', name: 'demo' }], containers: [] };
      if (action === 'save-compose') writes.push(payload);
      return { ...file };
    } },
  });
  await type(view, 'textarea', 'draft');
  file.content = 'changed';
  await view.render({ key: 'new-version' });
  assert.equal(view.container.querySelector('textarea').value, 'draft');
  assert.equal(draftSession.slot.data.file.original, 'disk');
  file.path = 'b.yaml';
  await view.render({ key: 'moved' });
  assert.equal(view.container.querySelector('textarea').value, 'draft');
  const save = [...view.container.querySelectorAll('button')].find(item => item.textContent.includes('备份并保存文件'));
  await act(async () => save.click());
  assert.match(view.container.textContent, /路径已变化/);
  assert.deepEqual(writes, []);
});
