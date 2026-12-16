import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { act, useEffect } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

async function screen(t, props = {}) {
  const pending = new Map(), requests = [], confirmations = [];
  let desktop = true, allowed = true, delayed;
  const bind = await mountWorkspace(t, 'protocol-lab', props, {
    'devkit:v1/useInputSeed': { useInputSeed(ready, seed, apply) {
      useEffect(() => { if (ready && seed?.text) { apply(seed.text); seed.consume?.(); } }, [ready, seed]);
    } },
    'devkit:v1/Confirmation': { useConfirmation: () => async options => {
      confirmations.push(options);
      return allowed;
    } },
    'devkit:v1/operations': { async opsRequest(module, op) {
      assert.equal(module, 'protocol-lab');
      assert.ok(!op.startsWith('mqtt-'), 'opsRequest drops the desktop owner');
      return { profiles: [], specs: [] };
    } },
    'devkit:v1/collaboration': {
      isCollabDesktop: () => desktop,
      async collab(module, action, input) {
        assert.equal(module, 'protocol-lab');
        const id = input.sessionId;
        requests.push({ action, ...input });
        if (action === 'mqtt-prepare') return {
          local: input.host === '127.0.0.1', target: 'mqtts://' + input.host + ':' + input.port, token: 'approved-' + id,
        };
        if (action === 'mqtt-close') { pending.delete(id); return { status: 'closed', messages: [] }; }
        if (action === 'mqtt-connect') {
          assert.equal(input.token, 'approved-' + id);
          if (delayed) { const gate = delayed; delayed = undefined; await gate.promise; }
          pending.set(id, { status: 'connected', messages: [] });
        }
        const view = pending.get(id);
        if (!view) throw Error('unavailable');
        if (action === 'mqtt-subscribe') Object.assign(view, { subscription: input.channel, granted: input.qos });
        if (action === 'mqtt-unsubscribe') Object.assign(view, { subscription: '' });
        if (action === 'mqtt-publish') view.messages.push({
          serial: 1, dir: '接收', qos: 1, bytes: 2, channel: input.channel, dup: true, retain: true,
          id: 7, text: 'AB', hex: '4142', at: '2026-01-01T00:00:00Z',
        });
        return structuredClone(view);
      },
    },
  });
  const { container, window } = bind;
  const current = () => container.querySelector('[role=tabpanel]:not([hidden])') || container;
  const button = (text, scope = current()) => [...scope.querySelectorAll('button')].find(b =>
    b.textContent === text || b.getAttribute('aria-label') === text);
  const click = (text, scope = current()) => act(async () => {
    const b = button(text, scope);
    assert.ok(b && !b.disabled, text); b.click();
  });
  const write = (field, value) => act(async () => {
    const el = [...current().querySelectorAll('label')].find(l => l.textContent.includes(field)).querySelector('input,textarea,select');
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
    el.dispatchEvent(new window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
  return { ...bind, hold() { delayed = Promise.withResolvers(); return delayed; }, allowed: value => { allowed = value; }, desktop: value => { desktop = value; },
    current, pending, requests, confirmations, button, click, write };
}

test('desktop connection and publish prompts precede effects, payload display and tabs are isolated', async t => {
  const { current, pending, requests, confirmations, allowed, click, write, container, render } = await screen(t);
  await click('MQTT 会话');
  assert.equal(current().querySelector('input').value, '127.0.0.1');
  await write('代理地址', 'broker.example.test');
  await write('用户名', 'test-user'); await write('密码', 'session-secret');
  allowed(false);
  await click('连接代理');
  assert.match(confirmations.at(-1).title, /外部代理/);
  assert.ok(!JSON.stringify(confirmations.at(-1).detail.props.children).includes('session-secret'));
  assert.deepEqual(requests.map(x => x.action), ['mqtt-prepare', 'mqtt-close']);
  allowed(true);
  await click('连接代理');
  assert.equal(requests.at(-1).external, true);
  assert.equal(requests.at(-1).password, 'session-secret');
  const first = requests.at(-1).sessionId;
  await write('订阅主题', 'devices/reply');
  await click('订阅指定主题');
  assert.match(current().textContent, /devices\/reply/);
  await write('发布主题', 'devices/request');
  await write('发布 QoS', '1');
  await click('十六进制', current().querySelector('[aria-label=手动发布]'));
  await write('手动发布', '41 42');
  allowed(false);
  await click('核对并发布');
  assert.ok(!requests.some(r => r.action === 'mqtt-publish'));
  const prompt = JSON.stringify(confirmations.at(-1).detail.props.children);
  assert.ok(prompt.includes('mqtts://broker.example.test:8883') && prompt.includes('devices/request') && prompt.includes('字节'));
  allowed(true);
  await click('核对并发布');
  assert.equal(requests.at(-1).qos, 1);
  assert.equal(requests.at(-1).mode, 'hex');
  assert.match(current().textContent, /可能重复.*代理保留消息/);
  assert.equal(current().querySelector('pre').textContent, 'AB');
  await click('十六进制', current().querySelector('[aria-label=收发记录]'));
  assert.equal(current().querySelector('pre').textContent, '4142');
  await click('新增会话', container);
  assert.equal(current().querySelector('input').value, '127.0.0.1');
  await click('连接代理');
  assert.equal(pending.size, 2);
  assert.notEqual(requests.at(-1).sessionId, first);
  assert.equal(current().querySelector('textarea').value, '');
  await click('关闭当前会话并清空', container);
  assert.equal(pending.size, 1);
  assert.ok(pending.has(first));
  assert.equal(current().querySelector('textarea').value, '41 42');
  await click('取消订阅');
  assert.equal(requests.at(-1).channel, 'devices/reply');
  await render({ canConnect: false });
  assert.equal(pending.size, 0);
  assert.doesNotMatch(container.textContent, /MQTT 会话|session-secret|devices\/reply/);
  await render({ canConnect: true });
  assert.equal(container.querySelector('[role=tabpanel]'), null);
});

test('broker loss clears payload, waits for consent, restarts empty and closes on unmount', async t => {
  const { current, pending, requests, button, click, write, unmount } = await screen(t);
  await click('MQTT 会话');
  await click('连接代理');
  await write('手动发布', 'private text');
  pending.set(requests.at(-1).sessionId, { status: 'closed', error: '代理已断开', messages: [] });
  await act(async () => delay(480));
  assert.match(current().textContent, /重连待确认/);
  assert.equal(requests.filter(x => x.action === 'mqtt-connect').length, 1);
  await click('重新连接');
  assert.equal(current().querySelector('textarea').value, '');
  assert.equal(requests.filter(x => x.action === 'mqtt-prepare').length, 2);
  assert.ok(button('断开并清空'));
  await click('断开并清空');
  assert.equal(pending.size, 0);
  await click('重新连接');
  await unmount();
  assert.equal(pending.size, 0);
});

test('only bare MQTT TLS seeds can open a desktop form and no seed connects or stores credentials', async t => {
  const { current, render, requests, container, button, desktop } = await screen(t, { portal: true });
  assert.ok(!button('MQTT 会话'));
  await render({ portal: false, seed: { text: 'mqtts://account:secret@host.invalid:8883/path' } });
  assert.equal(container.querySelector('[role=tabpanel]'), null);
  assert.doesNotMatch(container.textContent, /account:secret/);
  desktop(false); await render({ seed: undefined });
  assert.ok(!button('MQTT 会话'));
  desktop(true); await render({ seed: { text: 'mqtts://broker.example.test:28883/' } });
  const inputs = current().querySelectorAll('input');
  assert.equal(inputs[0].value, 'broker.example.test');
  assert.equal(inputs[1].value, '28883');
  assert.deepEqual(requests, []);
});

test('cancel an in-flight connect and ignore a late reply after opening another session', async t => {
  const { pending, requests, click, hold, button } = await screen(t);
  await click('MQTT 会话');
  const first = hold();
  await click('连接代理');
  const previous = requests.at(-1).sessionId;
  assert.ok(button('取消连接'));
  await click('取消连接');
  await click('重新连接');
  const replacement = requests.at(-1).sessionId;
  assert.notEqual(previous, replacement);
  await act(async () => first.resolve());
  assert.deepEqual([...pending.keys()], [replacement]);
  assert.ok(button('断开并清空'));
  assert.equal(requests.at(-1).action, 'mqtt-close');
  assert.equal(requests.at(-1).sessionId, previous);
});
