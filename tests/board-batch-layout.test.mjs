import assert from 'node:assert/strict';
import test from 'node:test';
import { act } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

test('a read-only board library offers every board without opening the first or exposing upload', async t => {
  const list = Array.from({ length: 101 }, (_, i) => ({
    name: '长标题'.repeat(50) + i, id: 'item' + i, width: 640, height: 480, count: 0,
  }));
  const opened = [];
  const { container, render } = await mountWorkspace(t, 'whiteboard', { edit: false }, {
    'devkit:v1/collaboration': { useCollabList: () => ({ value: list }) },
    'devkit:v1/navigation': { openWorkspaceLink: (...input) => opened.push(input) },
  });
  assert.deepEqual(opened, []);
  assert.equal(container.querySelector('.board-stage, .board-create'), null);
  const buttons = container.querySelectorAll('[data-board-id]');
  assert.equal(buttons.length, list.length);
  for (const i of [0, 100]) {
    assert.equal(buttons[i].querySelector('strong').title, list[i].name);
    await act(async () => buttons[i].click());
  }
  assert.deepEqual(opened, [['whiteboard', list[0].id], ['whiteboard', list[100].id]]);
  await render({ edit: true });
  assert.ok(container.querySelector('.board-create'));
});

test('remote batch advances from directory to scan and rules without authorizing any changes', async t => {
  const calls = [];
  const { container } = await mountWorkspace(t, 'git-remote-batch', {}, {
    'devkit:v1/operations': { opsRequest: async (_, action) => {
      calls.push(action);
      if (action === 'get') return { roots: [{ id: 'demo', name: '/demo' }], rules: [], history: [], targets: [] };
      if (action === 'scan') return { rows: [{ relative: 'demo', remote: 'origin', old: 'https://example.invalid/acme/a' }] };
      assert.fail(action);
    } },
  });
  const step = () => container.querySelector('.grb-steps [aria-current="step"]').textContent;
  assert.match(step(), /扫描/);
  const scan = Array.from(container.querySelectorAll('button')).find(button => button.textContent === '扫描项目');
  await act(async () => scan.click());
  assert.match(step(), /规则/);
  assert.equal(container.querySelector('.grb-setup').hidden, false);
  assert.deepEqual(calls, ['get', 'scan']);
});
