import assert from 'node:assert/strict';
import test from 'node:test';
import { act } from 'react';
import { mountWorkspace } from './workspace-render.mjs';
import { sseBlocks } from '../plugins/protocol-lab/service/sse.mjs';
import { MAX_DECODE_BYTES } from '../plugins/protocol-lab/service/frame-history.mjs';

test('SSE keeps the decoded byte prefix and total length across split UTF-8 and blank lines', () => {
  const input = Buffer.from('\uFEFFdata: 🌍\r\nid: 1\r\n\r\n \r\n\n:ok\n\r\ndata: 末尾\n\nunfinished');
  for (let size = 1; size <= input.length; size++) {
    const events = [];
    const read = sseBlocks((prefix, bytes) => events.push([prefix.toString(), bytes]));
    for (let i = 0; i < input.length; i += size) read(input.subarray(i, i + size));
    assert.deepEqual(events, ['data: 🌍\r\nid: 1', ':ok', 'data: 末尾'].map(s => [s, Buffer.byteLength(s)]));
  }
  const events = [];
  const read = sseBlocks((prefix, bytes) => events.push({ prefix, bytes }));
  const large = Buffer.from('a'.repeat(MAX_DECODE_BYTES - 1) + '🌍'.repeat(500000));
  for (let i = 0; i < large.length; i += 4096) read(large.subarray(i, i + 4096));
  assert.equal(events.length, 0);
  read(Buffer.from('\n\ndata: next\n\n'));
  assert.deepEqual(events, [
    { prefix: large.subarray(0, MAX_DECODE_BYTES), bytes: large.length },
    { prefix: Buffer.from('data: next'), bytes: 10 },
  ]);
});

test('outgoing content, mode and destination stay together through driver removal, reconnect and deletion', async t => {
  const protocols = { serial: 'serial-driver' };
  let profiles = [
    { id: 'a', name: 'Serial A', protocol: 'serial', serialPath: 'COM1', status: 'disconnected' },
    { id: 'b', name: 'Socket B', protocol: 'ws', url: 'ws://localhost', status: 'connected' },
  ];
  const sent = [];
  const { container, window, render } = await mountWorkspace(t, 'protocol-lab', { protocols }, {
    'devkit:v1/Confirmation': { useConfirmation: () => async () => true },
    'devkit:v1/operations': { async opsRequest(module, action, input) {
      assert.equal(module, 'protocol-lab');
      if (action === 'send') sent.push(input);
      if (action === 'remove-profile') profiles = profiles.filter(p => p.id !== input.id);
      if (action === 'connect' || action === 'disconnect') profiles = profiles.map(p => p.id === input.id
        ? { ...p, status: action === 'connect' ? 'connected' : 'disconnected' } : p);
      return { profiles, specs: [], profile: profiles.find(p => p.id === input?.id), frames: [] };
    } },
  });
  const field = () => container.querySelector('textarea[aria-label^="发送到"]');
  const button = text => [...container.querySelectorAll('button')].find(b => b.textContent.includes(text));
  const click = text => act(async () => button(text).click());
  const write = text => act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(field(), text);
    field().dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await click('十六进制');
  await write('41 42');
  assert.ok(button('发送帧').disabled);
  await render({ protocols: {} });
  assert.ok(!field() && !button('发送帧'));
  assert.match(container.textContent, /原端点已不可用/);
  await click('Socket B');
  assert.equal(field().value, '');
  assert.match(field().placeholder, /文本/);
  await write('hello');
  await click('断开');
  assert.ok(button('发送帧').disabled);
  await click('连接 / 监听');
  await click('发送帧');
  await render({ protocols });
  assert.equal(field().value, 'hello');
  await click('Serial A');
  assert.equal(field().value, '41 42');
  assert.match(field().placeholder, /HEX/);
  await click('连接 / 监听');
  await click('发送帧');
  assert.deepEqual(sent, [{ id: 'b', mode: 'text', data: 'hello', summary: true, excerpts: true, cursor: undefined }, { id: 'a', mode: 'hex', data: '41 42', summary: true, excerpts: true, cursor: undefined }]);
  await click('移除');
  assert.ok(!field() && !button('发送帧'));
  await click('Socket B');
  assert.equal(field().value, 'hello');
  await render({ canConnect: false });
  assert.ok(!field());
  await render({ canConnect: true });
  assert.equal(field().value, '');
});

test('serial endpoint refresh preserves the typed path and ignores outdated device lists', async t => {
  const protocols = { serial: 'serial-driver' };
  const reads = [];
  const { container, window, render } = await mountWorkspace(t, 'protocol-lab', { protocols }, {
    'devkit:v1/operations': { async opsRequest(module, action) {
      assert.equal(module, 'protocol-lab');
      if (action === 'get') return { profiles: [], specs: [] };
      assert.equal(action, 'list-serial-ports');
      return new Promise((resolve, reject) => reads.push({ resolve, reject }));
    } },
  });
  const get = selector => container.querySelector(selector);
  await act(async () => [...container.querySelectorAll('button')].find(b => b.textContent.includes('新建端点')).click());
  const protocol = get('.protocol-form select');
  await act(async () => {
    protocol.value = 'serial';
    protocol.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  const path = () => get('.protocol-serial-device input');
  const refresh = () => act(async () => get('[aria-label="刷新串口设备"]').click());
  const typed = '/dev/serial/by-id/usb-serial-adapter-00045';
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(path(), typed);
    path().dispatchEvent(new window.Event('input', { bubbles: true }));
    reads[0].resolve({ ports: [{ path: 'COM1' }, { path: 'COM2' }] });
  });
  assert.match(get('.protocol-serial-device').textContent, /已发现 2 个串口/);
  assert.equal(get('.protocol-serial-device code').textContent, typed);
  assert.match(get('.protocol-serial-format output').textContent, /9600 bit\/s · 8N1/);
  await refresh();
  await refresh();
  await act(async () => reads[2].resolve({ ports: [] }));
  await act(async () => reads[1].resolve({ ports: [{ path: 'COM3' }] }));
  assert.match(get('.protocol-serial-device').textContent, /未检测到串口/);
  assert.equal(get('.protocol-serial-device option'), null);
  await refresh();
  await act(async () => reads[3].reject(Error('无法访问设备列表')));
  assert.equal(get('.protocol-serial-device [role="alert"]').textContent, '无法访问设备列表');
  assert.equal(path().value, typed);
  await render({ protocols: {} });
  assert.equal(path(), null);
  await render({ protocols });
  assert.equal(path().value, typed);
  await act(async () => reads[4].resolve({ ports: [{ path: 'COM4' }] }));
  assert.equal(get('.protocol-serial-device option').value, 'COM4');
  assert.equal(path().value, typed);
});
