import assert from 'node:assert/strict';
import test from 'node:test';
import { act } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

test('mock matching rules keep their values and lock when a visitor loses edit or a save is in flight', async t => {
  let busy = false;
  const scenario = (value) => ({
    name: value, status: 200, format: 'json', body: '{}', delay: 0,
    rules: [{ source: 'query', key: 'state', value }],
  });
  const route = {
    id: 'orders', name: '订单', method: 'GET', path: '/orders', published: true,
    active: 0, scenarios: [scenario('paid'), scenario('pending')],
  };
  const app = await mountWorkspace(t, 'mock-data', { edit: true, portal: true }, {
    'devkit:v1/CodeEditor': { default: () => null },
    'devkit:v1/related': { CreateRelated: () => null },
    'devkit:v1/collaboration': {
      useCollabList: () => ({ value: [route] }),
      useLive: () => ({ value: { route } }),
      useOperation: () => ({ busy }),
    },
  });
  const check = (locked, value) => {
    const select = app.container.querySelector('.mock-rule-row select');
    assert.equal(select.value, 'query');
    assert.equal(select.disabled, locked);
    const inputs = [...app.container.querySelectorAll('.mock-rule-row input')];
    assert.deepEqual(inputs.map(x => x.value), ['state', value]);
    assert.equal(inputs.every(x => x.readOnly === locked), true);
    assert.equal(app.container.querySelectorAll('.mock-rule-list button').length, locked ? 0 : 2);
  };
  check(false, 'paid');
  busy = true;
  await app.render();
  check(true, 'paid');
  busy = false;
  await app.render({ edit: false });
  check(true, 'paid');
  const choices = app.container.querySelectorAll('.mock-choices button');
  await act(async () => choices[1].click());
  check(true, 'pending');
  assert.match(choices[0].textContent, /生效/);
  assert.doesNotMatch(choices[1].textContent, /生效/);
  assert.equal(choices[1].getAttribute('aria-pressed'), 'true');
  assert.equal(app.container.querySelector('.mock-save'), null);
  await app.render({ edit: true });
  check(false, 'pending');
  const list = app.container.querySelector('.mock-rule-list');
  const add = list.querySelector(':scope > button');
  await act(async () => add.click());
  assert.equal(app.window.document.activeElement, list.querySelectorAll('select')[1]);
  await act(async () => list.querySelector('[aria-label="移除条件 2"]').click());
  assert.equal(app.window.document.activeElement, list.querySelector('select'));
  check(false, 'pending');
  await act(async () => list.querySelector('[aria-label="移除条件 1"]').click());
  assert.equal(app.window.document.activeElement, add);
  assert.match(app.container.textContent, /无条件/);
});

test('a cancelled dataset reset returns to its original control without restoring a revoked action', async (t) => {
  const route = {
    id: 'orders', name: '订单', method: 'GET', path: '/orders', active: 0,
    scenarios: [{ name: '测试', status: 200, body: '{}', format: 'json', delay: 0, rules: [] }],
    dataset: { count: 5, template: '[{}]', writable: false },
  };
  let busy = false;
  let close;
  const calls = [];
  const app = await mountWorkspace(t, 'mock-data', { edit: true, portal: true }, {
    'devkit:v1/CodeEditor': { default: () => null },
    'devkit:v1/related': { CreateRelated: () => null },
    'devkit:v1/Confirmation': {
      useConfirmation: () => () => new Promise((resolve) => { close = resolve; }),
    },
    'devkit:v1/collaboration': {
      useCollabList: () => ({ value: [route] }),
      useLive: () => ({ value: { route } }),
      useOperation: () => ({
        busy,
        run: async (job) => {
          busy = true;
          await job();
          busy = false;
        },
      }),
      collab: async (_, action) => calls.push(action),
    },
  });
  const reset = () => [...app.container.querySelectorAll('button')].find((btn) => btn.textContent === '恢复初始数据');
  for (const edit of [true, false]) {
    const trigger = reset();
    trigger.focus();
    await act(async () => trigger.click());
    await app.render();
    assert.equal(reset(), trigger);
    assert.equal(trigger.disabled, true);
    trigger.blur();
    await app.render({ edit });
    await act(async () => close(false));
    await app.render();
    if (edit) {
      assert.equal(app.window.document.activeElement, trigger);
      assert.equal(trigger.disabled, false);
    } else {
      assert.equal(reset(), undefined);
      assert.equal(trigger.isConnected, false);
    }
  }
  assert.deepEqual(calls, []);
});
