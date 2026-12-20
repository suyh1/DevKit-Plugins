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
  assert.deepEqual(sent, [{ id: 'b', mode: 'text', data: 'hello', summary: true, cursor: undefined }, { id: 'a', mode: 'hex', data: '41 42', summary: true, cursor: undefined }]);
  await click('移除');
  assert.ok(!field() && !button('发送帧'));
  await click('Socket B');
  assert.equal(field().value, 'hello');
  await render({ canConnect: false });
  assert.ok(!field());
  await render({ canConnect: true });
  assert.equal(field().value, '');
});
