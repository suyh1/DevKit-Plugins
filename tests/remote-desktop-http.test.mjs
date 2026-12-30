import assert from 'node:assert/strict';
import test from 'node:test';
import { act } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

function peer() {
  let stream;
  const calls = [];
  return {
    calls,
    input(...bytes) { stream.enqueue(Uint8Array.from(Buffer.concat(bytes.map(part => Buffer.from(part))))); },
    bindings: {
      'devkit:v1/remote': {
        remoteResponse: async (url, { signal }) => {
          calls.push(url);
          return new Response(new ReadableStream({ start(s) {
            stream = s;
            signal.addEventListener('abort', () => s.close(), { once: true });
          } }), { headers: { 'X-DevKit-Session': 'test' } });
        },
        remoteRequest: async (_scope, action, payload) => { calls.push([action, payload]); },
      },
    },
  };
}

async function direct(t) {
  const source = peer();
  const { container, window, render } = await mountWorkspace(t, 'remote-desktop', {
    id: 'test-host', name: 'VNC', endpoint: 'test.invalid:5900', portal: true, onHostsChanged() {},
  }, source.bindings, 'VncSession');
  window.isSecureContext = false;
  Object.defineProperty(window, 'crypto', { configurable: true, value: {} });
  const button = label => [...container.querySelectorAll('button')].find(el => el.textContent.trim() === label);
  return { ...source, container, window, button, render };
}

test('HTTP direct VNC offers the gateway form without submitting credentials or reconnecting', async t => {
  const { container, calls, input, button } = await direct(t);
  await act(async () => { input('RFB 003.008\n'); input([1, 30]); });
  assert.match(container.textContent, /ARD.*HTTPS/);
  assert.equal(container.querySelector('input[type=password]'), null);
  await act(async () => button('改用 guacd 网关').click());
  assert.ok(button('通过网关连接'));
  assert.equal(container.querySelector('input[type=password]').value, '');
  assert.deepEqual(calls.filter(entry => typeof entry === 'string'), ['/api/lan-hosts/vnc-open']);
});

test('HTTP direct VNC exposes manual clipboard only for an active controlled session', async t => {
  const { container, calls, input, button, window, render } = await direct(t);
  // Recreate the viewport with the canvas methods used by the actual RFB resize path.
  window.HTMLCanvasElement.prototype.getContext = () => ({
    clearRect() {}, putImageData() {}, drawImage() {}, getImageData: () => ({}),
  });
  await render({ id: 'second-fixture' });
  const screen = container.querySelector('.lan-vnc-screen');
  screen.getClientRects = () => [{}];
  const init = Buffer.alloc(24);
  init.writeUInt16BE(64); init.writeUInt16BE(48, 2);
  Buffer.from([32, 24, 0, 1, 0, 255, 0, 255, 0, 255, 0, 8, 16]).copy(init, 4);
  await act(async () => { input('RFB 003.008\n'); input([1, 1]); input([0, 0, 0, 0]); input(init); });
  assert.match(container.textContent, /手动模式/);
  await act(async () => input([3,0,0,0,0,0,0,6], 'remote'));
  const remote = container.querySelector('textarea[readonly]');
  assert.equal(remote.value, 'remote');
  await act(async () => button('全选文本').click());
  assert.equal(remote.selectionEnd - remote.selectionStart, 6);
  const field = container.querySelector('textarea:not([readonly])');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(field, 'local');
    field.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await act(async () => button('发送到远端').click());
  assert.match(container.textContent, /文本已发送/);
  assert.ok(calls.some(([action, p]) => action === 'vnc-input' && Buffer.from(p.data, 'base64').includes('local')));
  await act(async () => button('仅查看').click());
  assert.equal(container.querySelector('.lan-session-clipboard'), null);
  await act(async () => button('可控制').click());
  assert.equal(container.querySelector('textarea[readonly]').value, '');
  await act(async () => button('断开连接').click());
  assert.equal(container.querySelector('.lan-session-clipboard'), null);
});
