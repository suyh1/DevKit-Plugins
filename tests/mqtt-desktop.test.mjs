import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mqttSessions } from '../plugins/protocol-lab/service/mqtt.mjs';
import { serviceFixture } from './host-fixture/service.mjs';
import rules from '../plugins/protocol-lab/service/actions.json' with { type: 'json' };

const api = await serviceFixture('protocol-lab');
function socketForTest(options) {
  return Object.assign(new EventEmitter(), {
    options, authorized: true, frames: [], killed: false,
    write(data, done) { this.frames.push(Buffer.from(data)); done?.(); },
    feed(...data) { this.emit('data', Buffer.from(data)); },
    ready() { this.emit('secureConnect'); this.feed(32, 2, 0, 0); },
    destroy() { this.killed = true; },
  });
}
function harness(t) {
  const sockets = [];
  const manager = mqttSessions(options => {
    const sock = socketForTest(options);
    sockets.push(sock);
    return sock;
  });
  t.after(() => manager.close());
  const rid = randomUUID();
  let authorized = true;
  function authorize() { if (!authorized) throw Error('revoked'); }
  const req = (op, data = {}, owner = 1) => manager.request('mqtt-' + op, {
    sessionId: rid, port: 8883, channel: 'a', qos: 1, ...data,
  }, owner, authorize);
  const open = (data = {}) => {
    const { token, local } = req('prepare', data);
    req('connect', { ...data, token, external: !local });
    return sockets.at(-1);
  };
  return { req, open, sockets, manager, revoke() { authorized = false; } };
}

test('desktop-only routes require the sender and current permission, with no fallback to shared operations', async t => {
  const { manager, sockets } = harness(t);
  const wrapped = { mqtt: manager.request };
  const context = { owner: 4, authorize() {} };
  const input = { sessionId: randomUUID(), host: 'example.invalid', port: 8883 };
  const prepare = overrides => api.desktop(wrapped, 'mqtt-prepare', input, { ...context, ...overrides });
  for (const owner of [undefined, null, -1, 'visitor', '4']) await assert.rejects(prepare({ owner }), /桌面/);
  await assert.rejects(prepare({ authorize: undefined }), /桌面/);
  await assert.rejects(prepare({ authorize() { throw Error('forbidden'); } }), /forbidden/);
  const { data } = await prepare();
  assert.equal(data.target, 'mqtts://example.invalid:8883');
  await assert.rejects(api.desktop(wrapped, 'mqtt-connect', { ...input, token: data.token }, context), /确认/);
  assert.equal(sockets.length, 0);
  const list = Object.entries(rules['workspaces/protocol-lab']).flatMap(([names, rule]) =>
    names.split(' ').filter(name => name.startsWith('mqtt-')).map(name => {
      assert.deepEqual(rule.surfaces, ['desktop']);
      assert.equal(rule.permission, 'connect');
      return name;
    }));
  assert.equal(list.length, 7);
});

test('issuer, exact TLS endpoint, port and one-time consent cannot be changed or reused', t => {
  const { req, sockets } = harness(t);
  const host = 'Broker.Example.test';
  const prep = () => req('prepare', { host });
  for (const invalid of ['mqtt://user@host', 'host/a', '127.1', '77777', '[::1]:8883', 'broker%0d', '', ' host', 'host.', 'x\ny']) {
    assert.throws(() => req('prepare', { host: invalid }));
  }
  assert.throws(() => req('prepare', { ca: '-----BEGIN PRIVATE KEY-----' }), /CA/);
  assert.throws(() => req('connect'), /确认/);
  const plan = prep();
  assert.equal(plan.target, 'mqtts://broker.example.test:8883');
  assert.equal(plan.local, false);
  assert.throws(() => req('connect', { ...plan, host, external: true }, 2), /另一个/);
  assert.throws(() => req('connect', { ...plan, host: 'changed.test', external: true }), /确认/);
  assert.throws(() => req('connect', { ...plan, host, external: true }), /确认/);
  assert.throws(() => req('connect', { ...prep(), host, port: 8884, external: true }), /确认/);
  assert.throws(() => req('connect', { ...prep(), host }), /确认/);
  assert.equal(sockets.length, 0);
  const accepted = prep();
  req('connect', { host, token: accepted.token, external: true, username: 'tester', password: 'secret' });
  const socket = sockets.at(-1);
  assert.deepEqual(socket.options, { host: 'broker.example.test', port: 8883, servername: 'broker.example.test', rejectUnauthorized: true, minVersion: 'TLSv1.2' });
  assert.equal(socket.frames.length, 0);
  socket.ready();
  assert.equal(socket.frames[0][9], 194);
  assert.equal(socket.frames[0].includes('secret'), true);
  assert.doesNotMatch(JSON.stringify(req('read')), /secret|tester|broker\.example/);
  req('close');
  assert.throws(() => req('connect', { ...accepted, host, external: true }), /确认/);
  const ip = req('prepare', { host: '[::1]' });
  assert.equal(ip.target, 'mqtts://[::1]:8883');
  req('connect', { ...ip, host: '[::1]', external: true });
  assert.equal(sockets.at(-1).options.host, '::1');
  assert.equal(sockets.at(-1).options.servername, undefined);
});

test('short-lived approval, timeout, heartbeat and abandoned window shut down without automatic republish', t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'] });
  const { req, open, sockets } = harness(t);
  const token = req('prepare').token;
  t.mock.timers.tick(120001);
  assert.throws(() => req('connect', { token }), /确认/);
  const connecting = open();
  t.mock.timers.tick(12001);
  assert.equal(connecting.killed, true);
  const pending = open();
  pending.ready();
  req('publish', { value: 'once' });
  t.mock.timers.tick(12001);
  assert.equal(pending.killed, true);
  assert.match(req('read').error, /结果未知.*未自动重发/);
  assert.equal(pending.frames.filter(b => b[0] === 0x32).length, 1);
  const alive = open();
  alive.ready();
  t.mock.timers.tick(30000);
  assert.deepEqual([...alive.frames.at(-1)], [192, 0]);
  alive.feed(208, 0);
  t.mock.timers.tick(30000);
  t.mock.timers.tick(12001);
  assert.match(req('read').error, /心跳/);
  const orphan = open();
  orphan.ready();
  for (let i = 0; i < 7; i++) { t.mock.timers.tick(30000); orphan.feed(208, 0); }
  assert.equal(orphan.killed, true);
  assert.equal(sockets.length, 4);
});

test('subscriptions and ACKs are isolated, QoS downgrade and DUP/retain are reported, no replay on re-open', t => {
  const { req, open } = harness(t);
  const second = { sessionId: randomUUID() };
  const first = open(), other = open(second);
  first.ready(); other.ready();
  assert.equal(req('subscribe').waiting, 1);
  assert.equal(req('subscribe', second).waiting, 1);
  first.feed(144, 3, 0, 1, 0); other.feed(144, 3, 0, 1, 128);
  assert.equal(req('read').granted, 0);
  assert.match(req('read', second).error, /拒绝订阅/);
  assert.throws(() => req('publish', { qos: 2, value: 'x' }), /QoS/);
  assert.throws(() => req('publish', { retain: true, value: 'x' }), /保留/);
  assert.throws(() => req('publish', { mode: 'hex', value: 'ff 1' }), /成对/);
  assert.throws(() => req('publish', { mode: 'bad', value: 'x' }), /UTF-8/);
  const sent = req('publish', { value: '✉' });
  assert.equal(sent.waiting, 2);
  assert.equal(sent.messages[0].bytes, 3);
  assert.equal(sent.messages[0].ack, '等待确认');
  assert.throws(() => req('publish', { value: 'again' }), /确认/);
  first.feed(64, 2, 0, 2);
  assert.equal(req('read', { revision: sent.revision }).messages[0].ack, '代理已确认');
  assert.equal(req('read', { revision: req('read').revision }).messages, undefined);
  first.feed(0x31, 4, 0, 1, 97, 255);
  assert.equal(req('read').messages.at(-1).retain, true);
  assert.equal(req('read').messages.at(-1).hex, 'ff');
  assert.equal(req('read', second).messages.length, 0);
  req('unsubscribe'); first.feed(176, 2, 0, 3, 0x32, 6, 0, 1, 97, 0, 5, 101);
  assert.equal(req('read').messages.length, 2);
  assert.deepEqual([...first.frames.at(-1)], [64, 2, 0, 5]);
  first.emit('close');
  const fresh = open();
  fresh.ready();
  assert.deepEqual(req('read').messages, []);
  assert.equal(req('read').subscription, '');
  assert.equal(fresh.frames.length, 1);
  assert.equal(req('subscribe').waiting, 1);
  fresh.feed(144, 3, 0, 1, 1);
  fresh.feed(0x32, 6, 0, 1, 97, 0, 1, 64, 0x3a, 6, 0, 1, 97, 0, 1, 64);
  assert.deepEqual(req('read').messages.map(m => m.dup), [false, true]);
});

test('bounded streaming parser handles split lengths, rejects malformed frames and clears pending state', t => {
  const { req, open } = harness(t);
  const socket = open();
  socket.ready();
  req('subscribe');
  socket.feed(144, 3, 0, 1, 1);
  // 65539 = 4 * 16384 + 3, encoded one byte at a time.
  for (const n of [48, 131, 128, 4, 0, 1, 97]) socket.feed(n);
  for (let i = 0; i < 64; i++) socket.emit('data', Buffer.alloc(1024, 97));
  assert.equal(req('read').messages[0].bytes, 65536);
  for (const bad of [[48, 255, 255, 255], [48, 128, 0], [48, 3, 0, 1, 255], [56, 4, 0, 1, 97, 1],
    [52, 5, 0, 1, 97, 0, 1], [50, 5, 0, 1, 97, 0, 0], [64, 2, 0, 9]]) {
    const sock = openAfterClose();
    sock.feed(...bad);
    assert.equal(req('read').status, 'closed');
    assert.equal(sock.killed, true);
    assert.deepEqual(req('read').messages, []);
  }
  function openAfterClose() { req('close'); const s = open(); s.ready(); return s; }
});

test('cancel before handshake, revoke in flight, duplicate close and disposal release every callback', async t => {
  const { req, open, manager } = harness(t);
  const socket = open();
  await Promise.all([Promise.resolve().then(() => req('close')), Promise.resolve().then(() => req('close'))]);
  socket.ready();
  assert.equal(socket.killed, true);
  assert.equal(socket.frames.length, 0);
  assert.equal(socket.listenerCount('data'), 0);
  assert.equal(socket.listenerCount('secureConnect'), 0);
  const pending = open();
  const established = open({ sessionId: randomUUID() });
  established.ready();
  manager.close();
  assert.ok(estimatedClosed(pending) && estimatedClosed(established));
  assert.throws(() => req('prepare'), /停用/);
  const revoked = harness(t);
  const sending = revoked.open();
  sending.ready();
  revoked.req('subscribe'); sending.feed(144, 3, 0, 1, 1);
  revoked.revoke();
  sending.feed(0x32, 6, 0, 1, 97, 0, 1, 2);
  assert.ok(estimatedClosed(sending));
  assert.equal(sending.frames.length, 2);
  assert.throws(() => revoked.req('read'), /revoked/);
  function estimatedClosed(s) { return s.killed && !s.listenerCount('data') && !s.listenerCount('secureConnect'); }
});
