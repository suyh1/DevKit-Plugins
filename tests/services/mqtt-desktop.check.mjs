import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:tls';
import { setTimeout as delay } from 'node:timers/promises';
import { serviceFixture } from '../host-fixture/service.mjs';

// Both names below are literal loopback addresses. Exercise the non-default
// permission branch without DNS or outbound access to an external service.
test('bundled desktop MQTT TLS, explicit target, ephemeral CA, broker loss and plugin unload', async t => {
  const api = await serviceFixture('protocol-lab');
  const folder = await mkdtemp(join(tmpdir(), 'dk-mqtt-broker-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const manager = await api.createProtocolLab(folder);
  const ctx = { owner: 51, authorize() {} };
  const key = join(folder, 'root.key'), crt = join(folder, 'root.crt');
  execFileSync(process.env.DEVKIT_OPENSSL || 'openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=test-local',
    '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'subjectAltName=IP:::1',
    '-keyout', key, '-out', crt, '-days', '1',
  ], { stdio: 'pipe' });
  const ca = await readFile(crt, 'utf8');
  const clients = new Set(), events = [];
  const server = createServer({ key: await readFile(key), cert: ca }, sock => {
    clients.add(sock);
    sock.once('close', () => clients.delete(sock));
    sock.on('error', () => {});
    let input = Buffer.alloc(0);
    const reply = (...bytes) => sock.write(Buffer.from(bytes));
    sock.on('data', chunk => {
      input = Buffer.concat([input, chunk]);
      while (input.length >= 2 && input.length >= input[1] + 2) {
        const pkt = input.subarray(0, input[1] + 2);
        input = input.subarray(pkt.length);
        events.push(pkt[0]);
        switch (pkt[0]) {
          case 16:
            assert.equal(pkt[8], 4);
            assert.equal(pkt[9], 194);
            assert.ok(pkt.includes('test-account') && pkt.includes('session-password'));
            reply(32, 2, 0, 0); break;
          case 130: reply(144, 3, pkt[2], pkt[3], 1); break;
          case 162: reply(176, 2, pkt[2], pkt[3]); break;
          case 48: sock.write(pkt); break;
          case 50:
            reply(64, 2, pkt[5], pkt[6]);
            sock.write(pkt);
            sock.write(Buffer.from([0x3a, ...pkt.subarray(1)]));
            break;
          case 64: break;
          default: assert.fail('unexpected MQTT operation');
        }
      }
    });
  });
  const wrongName = createServer({ key: await readFile(key), cert: ca });
  t.after(async () => {
    await manager.close();
    for (const sock of clients) sock.destroy();
    server.close(); wrongName.close();
  });
  async function listen(s, addr) {
    await new Promise((resolve, reject) => s.listen(0, addr, resolve).once('error', reject));
    return s.address().port;
  }
  const port = await listen(server, '::1'), wrongPort = await listen(wrongName, '127.0.0.1');
  const input = { sessionId: randomUUID(), host: '[::1]', port, ca };
  const perform = async (op, data = {}, owner = ctx.owner) =>
    (await api.desktop(manager, 'mqtt-' + op, { sessionId: input.sessionId, ...data }, { ...ctx, owner })).data;
  async function connect(data = input) {
    const { token, local } = await perform('prepare', data);
    return perform('connect', { ...data, token, external: !local, username: 'test-account', password: 'session-password' });
  }
  async function until(check) {
    for (let i = 0; i < 200; i++) { if (await check()) return; await delay(20); }
    assert.fail('local broker timeout');
  }
  const poll = fn => until(async () => fn(await perform('read')));
  const plan = await perform('prepare', input);
  assert.equal(plan.local, false);
  assert.match(plan.fingerprint, /^[\dA-F:]{95}$/);
  await assert.rejects(perform('connect', { ...input, ca: '', token: plan.token, external: true }), /确认/);
  await connect({ ...input, host: '127.0.0.1', port: wrongPort });
  await poll(s => s.status === 'closed' && s.error.includes('TLS'));
  assert.equal(events.length, 0);
  await connect();
  await poll(s => s.status === 'connected');
  await assert.rejects(perform('read', {}, 99), /另一个/);
  await assert.rejects(manager.request('mqtt-read', { sessionId: input.sessionId }), /未知/);
  await perform('subscribe', { channel: 'a', qos: 1 });
  await poll(s => s.granted === 1);
  await perform('publish', { channel: 'a', qos: 0, value: 'sample-text' });
  await poll(s => s.messages.at(-1)?.dir === '接收');
  await perform('publish', { channel: 'a', qos: 1, mode: 'hex', value: '00 7f ff' });
  await poll(s => s.messages.at(-1)?.dup && s.messages.at(-1).hex === '007fff' && !s.waiting);
  await until(() => events.filter(x => x === 64).length === 2);
  await perform('unsubscribe', { channel: 'a', qos: 1 });
  await poll(s => !s.subscription);
  const before = events.length;
  for (const client of clients) client.destroy();
  await poll(s => s.status === 'closed' && s.messages.length === 0);
  await delay(120);
  assert.equal(clients.size, 0);
  assert.equal(events.length, before);
  await connect();
  await poll(s => s.status === 'connected' && s.messages.length === 0 && !s.subscription);
  assert.deepEqual(events.slice(before), [16]);
  await Promise.all([perform('close'), perform('close')]);
  await until(() => clients.size === 0);
  await connect();
  await poll(s => s.status === 'connected');
  manager.release(ctx.owner);
  await until(() => clients.size === 0);
  await connect();
  await poll(s => s.status === 'connected');
  await manager.close();
  await until(() => clients.size === 0);
  await assert.rejects(perform('prepare', input), /停用/);
  const saved = await readdir(join(folder, 'protocol-lab'));
  for (const name of saved) assert.doesNotMatch(await readFile(join(folder, 'protocol-lab', name), 'utf8'),
    /session-password|test-account|sample-text|BEGIN CERTIFICATE|\[::1\]/);
});
