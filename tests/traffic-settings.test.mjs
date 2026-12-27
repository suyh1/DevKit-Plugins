import test from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement as h } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

test('read-only proxy settings retain profile navigation and offer close as the only action', async t => {
  const config = { listenHost: '127.0.0.1', port: 0, targetOrigin: 'http://127.0.0.1:4010', stripPrefix: '' };
  const proxies = ['orders', 'payment'].map((name, i) => ({
    config, running: !i, port: i ? 0 : 5010, addresses: i ? [] : ['http://127.0.0.1:5010'], id: 'id-' + i, name,
  }));
  const requests = [];
  const { container, render, window } = await mountWorkspace(t, 'traffic-proxy', { canEdit: false, canControl: false }, {
    'devkit:v1/operations': {
      opsRequest: async (_, action) => {
        requests.push(action);
        return { proxies, ...proxies[0], proxyId: 'id-0', rules: [], captures: [], markedCaptures: [] };
      },
    },
    'devkit:v1/forms': {
      Modal: ({ children, footer }) => h('section', { role: 'dialog' }, children, footer),
      ModalCancel: ({ children }) => h('button', null, children),
    },
  });
  const click = text => act(async () => {
    Array.from(container.querySelectorAll('button')).find(b => b.textContent === text).click();
  });
  await click('代理管理');
  const panel = container.querySelector('[role=dialog]');
  const actions = () => Array.from(panel.querySelectorAll('button')).map(b => b.textContent);
  assert.deepEqual(actions(), ['关闭']);
  assert.match(panel.textContent, /127\.0\.0\.1:5010/);
  assert.doesNotMatch(panel.textContent, /新增代理/);
  assert.ok(Array.from(panel.querySelectorAll('input')).every(input => input.readOnly));
  const [picker, listener] = panel.querySelectorAll('select');
  assert.ok(listener.disabled);
  assert.equal(picker.disabled, false);
  await act(async () => {
    picker.value = 'id-1';
    picker.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  assert.equal(panel.querySelector('input').value, 'payment');
  assert.deepEqual(actions(), ['关闭']);
  await render({ canEdit: true });
  assert.ok(actions().includes('保存设置'));
  await render({ canEdit: false });
  assert.deepEqual(actions(), ['关闭']);
  assert.deepEqual([...new Set(requests)], ['get']);
});
