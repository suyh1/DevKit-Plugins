import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

test('LAN runbooks work without randomUUID, respect confirmation and stop only the current run', async t => {
  const template = {
    id: 'demo', revision: 'v1', category: '演示', name: '测试', template: 'sample',
    risk: 'high', description: '', params: [],
  };
  const calls = [];
  let approved = false, complete;
  const { container, render } = await mountWorkspace(t, 'runbooks', { canRun: false, canEdit: false }, {
    'devkit:v1/Confirmation': { useConfirmation: () => async () => approved },
    'devkit:v1/operations': { opsRequest: async (section, action, input) => {
      assert.equal(section, 'runbooks');
      if (action === 'get') return { items: [template] };
      calls.push([action, input.runId]);
      if (action === 'run') return new Promise(resolve => { complete = resolve; });
      assert.equal(action, 'cancel-run');
      complete({ cancelled: true, durationMs: 5, exitCode: 1, output: '' });
    } },
  });
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  t.after(() => Object.defineProperty(globalThis, 'crypto', descriptor));
  const random = crypto.getRandomValues.bind(crypto);
  const lan = { getRandomValues: random };
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: lan });
  const button = name => [...container.querySelectorAll('button')].find(el => el.textContent.trim() === name);
  const click = name => act(async () => button(name).click());
  await click('核对执行内容');
  assert.equal(button('在主机执行'), undefined);
  await render({ canRun: true });
  await click('在主机执行');
  assert.deepEqual(calls, []);
  approved = true;
  lan.getRandomValues = () => { throw Error('unavailable'); };
  await click('在主机执行');
  assert.match(container.querySelector('[role="alert"]').textContent, /尚未提交/);
  assert.deepEqual(calls, []);
  lan.getRandomValues = random;
  await click('在主机执行');
  assert.equal(calls.length, 1);
  const id = calls[0][1];
  assert.match(id, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  await click('停止执行');
  assert.deepEqual(calls, [['run', id], ['cancel-run', id]]);
  assert.match(container.textContent, /执行已停止/);
});
