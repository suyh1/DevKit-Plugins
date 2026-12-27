import assert from 'node:assert/strict';
import test from 'node:test';
import { act, createElement } from 'react';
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
    const heading = buttons[i].querySelector('strong');
    assert.equal(heading.title, list[i].name);
    assert.equal(heading.textContent, list[i].name);
    assert.ok(heading.lastElementChild.textContent.endsWith(String(i)));
    await act(async () => buttons[i].click());
  }
  assert.deepEqual(opened, [['whiteboard', list[0].id], ['whiteboard', list[100].id]]);
  await render({ edit: true });
  assert.ok(container.querySelector('.board-create'));
});

test('loading older marks keeps keyboard focus on the newly revealed entries in both list orders', async t => {
  const marks = Array.from({ length: 102 }, (_, i) => ({
    id: String(i), author: 'member ' + i, tool: 'pen', color: '#333333', width: 4, points: [[1, 1], [3, 3]],
  }));
  const board = { id: 'order', width: 100, height: 100, name: 'board', revision: 1, marks };
  let selected;
  const { window, container, render } = await mountWorkspace(t, 'whiteboard', { edit: false }, {
    'devkit:v1/navigation': { useWorkspaceResource: () => selected },
    'devkit:v1/collaboration': {
      useLive: () => ({ value: board }),
      useCollabList: () => ({ value: [board] }),
    },
    'devkit:v1/FloatingDetails': {
      default: ({ className, children, onToggle }) => createElement('details', { className, onToggle }, children),
    },
  });
  const noop = () => {};
  window.HTMLCanvasElement.prototype.getContext = () => ({
    fillRect: noop, drawImage: noop, save: noop, restore: noop, beginPath: noop,
    moveTo: noop, lineTo: noop, fill: noop, arc: noop, stroke: noop,
  });
  selected = board.id;
  await render();
  const click = async text => {
    const button = Array.from(container.querySelectorAll('button')).find(el => el.textContent.startsWith(text));
    assert.ok(button, text);
    await act(async () => button.click());
  };
  await click('标注记录');
  assert.equal(container.querySelectorAll('[data-mark]').length, 100);
  await click('显示更早的标注');
  assert.equal(window.document.activeElement.getAttribute('data-mark'), '0');
  const details = container.querySelector('.board-log');
  await act(async () => {
    details.open = true;
    details.dispatchEvent(new window.Event('toggle'));
  });
  assert.equal(container.querySelectorAll('.collab-log').length, 100);
  await click('继续显示更早记录');
  assert.equal(window.document.activeElement, container.querySelectorAll('.collab-log')[100]);
  assert.match(window.document.activeElement.textContent, /member 1 /);
  assert.equal(container.querySelector('.collab-log button'), null);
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

test('the library reads business updates once and labels the creation date for stale or unavailable metadata', async t => {
  let list = [{ name: 'Board', id: 'example', width: 640, height: 480, count: 0, revision: 2, created: 1000 }];
  const calls = [];
  const { container, render } = await mountWorkspace(t, 'whiteboard', { edit: false }, {
    'devkit:v1/collaboration': {
      useCollabList: () => ({ value: list }),
      collab: async (...args) => {
        calls.push(args);
        if (calls.length === 3) throw Error('Unavailable');
        return { updates: [{ id: 'example', revision: 2, updatedAt: 2000 }] };
      },
    },
  });
  const stamp = () => container.querySelector('[data-board-id] time');
  assert.match(stamp().textContent, /^更新于/);
  assert.equal(stamp().dateTime, new Date(2000).toISOString());
  assert.match(stamp().title, /标注/);
  await render();
  assert.deepEqual(calls, [['whiteboard', 'list', { view: 'updates' }]]);
  for (const revision of [3, 4]) {
    list = [{ ...list[0], revision }];
    await render();
    assert.match(stamp().textContent, /^创建于/);
    assert.match(stamp().title, /更新时间未知/);
    assert.equal(stamp().dateTime, new Date(1000).toISOString());
  }
  assert.equal(calls.length, 3);
});
