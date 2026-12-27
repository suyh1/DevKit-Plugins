import test from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

test('service rule removal remains bound to the reviewed rule, revision and edit grant', async (t) => {
  const first = {
    id: 'orders', name: '订单接口', revision: 1, role: 'A',
    target: '127.0.0.1', targetPort: 4100, bind: '127.0.0.1', listenPort: 8181,
  };
  const rules = [first, { ...first, id: 'portal', name: '内部站点', listenPort: 8182 }];
  let decide;
  const calls = [];
  const warnings = [];
  const operation = {
    run: async (job) => {
      try { await job(); } catch (error) { warnings.push(error.message); }
    },
  };
  const { container, render } = await mountWorkspace(t, 'relay', { edit: true, resource: 'orders' }, {
    'devkit:v1/FileMeta': { OverflowName: ({ name }) => name },
    'devkit:v1/Confirmation': {
      useConfirmation: () => async ({ detail }) => {
        assert.match(detail, /订单接口\n入口　127\.0\.0\.1:8181\n目标　127\.0\.0\.1:4100/);
        return new Promise((resolve) => { decide = resolve; });
      },
    },
    'devkit:v1/collaboration': {
      useLive: () => ({ value: rules, refresh: async () => {} }),
      useOperation: () => operation,
      collab: async (module, action, { id, revision }) => calls.push([module, action, id, revision]),
    },
    'devkit:v1/navigation': { openWorkspaceLink: () => {} },
  });
  const ask = () => act(async () => {
    const button = [...container.querySelectorAll('button')].find((el) => el.textContent === '移除');
    button.focus();
    button.click();
    assert.equal(button.disabled, false);
  });
  const confirm = (ok = true) => act(async () => decide(ok));
  await ask();
  await confirm(false);
  assert.equal(container.ownerDocument.activeElement.textContent, '移除');
  await ask();
  await render({ resource: 'portal' });
  await confirm();
  await render({ resource: 'orders' });
  await ask();
  rules[0] = { ...first, revision: 2 };
  await render();
  await confirm();
  await ask();
  await render({ edit: false });
  await confirm();
  assert.deepEqual(calls, []);
  assert.deepEqual(warnings, Array(3).fill('服务规则已变化，请重新核对后再移除。'));
  await render({ edit: true });
  await ask();
  await confirm();
  assert.deepEqual(calls, [['relay', 'remove', 'orders', 2]]);
});
