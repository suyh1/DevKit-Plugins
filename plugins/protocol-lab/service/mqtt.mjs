// MQTT 3.1.1 over TLS. One clean connection, one exact subscription and one
// outstanding acknowledgement per tab. There is no offline queue or retry.
import tls from 'node:tls';
import { randomUUID } from 'node:crypto';
import { endpoint } from './mqtt-endpoint.mjs';

const bytes = (...b) => Buffer.from(b);
const word = n => bytes(n >>> 8, n & 255);
const timer = fn => setTimeout(fn, 12000).unref();
const MAX = 64 * 1024;
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function frame(header, ...chunks) {
  const length = [];
  let n = chunks.reduce((sum, item) => sum + item.length, 0);
  do {
    const digit = n % 128;
    n = Math.floor(n / 128);
    length.push(n ? digit | 128 : digit);
  } while (n);
  return Buffer.concat([bytes(header, ...length), ...chunks]);
}

function utf(value) {
  if (typeof value !== 'string' || !value.isWellFormed() || value.includes('\0') || Buffer.byteLength(value) > 1024)
    throw Error('文本字段须为有效 UTF-8，最多 1024 字节。');
  const data = Buffer.from(value);
  return Buffer.concat([word(data.length), data]);
}

function topic(value) {
  if (!value || typeof value !== 'string' || /[#+\x00-\x1f\x7f]/.test(value))
    throw Error('请填写明确主题，不允许通配符和控制字符。');
  return utf(value);
}

function payload(mode = 'text', value) {
  if (!['text', 'hex'].includes(mode) || typeof value !== 'string' || !value.isWellFormed())
    throw Error('请选择 UTF-8 文本或十六进制字节。');
  if (value.length > MAX * 3) throw Error('载荷上限 64 KiB。');
  const text = mode === 'hex' ? value.replace(/\s/g, '') : value;
  if (mode === 'hex' && !/^(?:[a-fA-F\d]{2})*$/.test(text)) throw Error('十六进制须为成对的字节。');
  const body = Buffer.from(text, mode === 'hex' ? 'hex' : 'utf8');
  if (body.length > MAX) throw Error('载荷上限 64 KiB。');
  return body;
}

function session(options, username = '', password = '', connect, authorize) {
  if (typeof username !== 'string' || typeof password !== 'string' || (password && !username))
    throw Error('使用密码时请同时填写用户名。');
  const user = username ? utf(username) : null, pass = password ? utf(password) : null;
  const clientId = 'dk' + randomUUID().replaceAll('-', '').slice(0, 20);
  let sock;
  try { sock = connect(options); }
  catch {
    user?.fill(0); pass?.fill(0);
    throw Error('无法启动 TLS 连接，请检查代理设置。');
  }

  let status = 'connecting', error = '', subscription = '', granted;
  let next = 0, waiting, heartbeat, ping, timeout, hello;
  let messages = [], count = 0, dropped = 0, serial = 0, revision = 0;
  let lastRead = Date.now(), secure = false;
  // Parse incrementally, keeping at most one bounded packet between TLS chunks.
  let header, remaining = 0, multiplier = 1, buffer, offset = 0;

  function close(reason = '') {
    if (status === 'closed') return;
    status = 'closed';
    error = reason;
    if (reason && waiting?.header === 0x40) error += ' 发布结果未知，未自动重发。';
    user?.fill(0); pass?.fill(0); hello?.fill(0);
    clearInterval(heartbeat); clearTimeout(timeout); clearTimeout(ping); clearTimeout(waiting?.timer);
    waiting = granted = buffer = undefined;
    subscription = '';
    messages = [];
    count = dropped = 0;
    revision++;
    sock.off('secureConnect', start);
    sock.off('data', receive);
    sock.off('close', ended);
    sock.off('error', failed);
    // absorb late TLS errors without holding a reference to the session
    sock.on('error', ignore);
    sock.destroy();
  }
  function current() {
    if (status === 'closed') return false;
    try { authorize?.(); return true; }
    catch { close('授权已失效，会话已关闭。'); return false; }
  }
  function start() {
    if (!current()) return;
    if (!sock.authorized) { close('TLS 证书未通过校验。'); return; }
    secure = true;
    const flags = 2 | (user ? 128 : 0) | (pass ? 64 : 0);
    hello = frame(0x10, utf('MQTT'), bytes(4, flags), word(60), utf(clientId), ...[user, pass].filter(Boolean));
    user?.fill(0); pass?.fill(0);
    sock.write(hello, () => { hello?.fill(0); hello = undefined; });
  }
  function failed() { close('连接失败，请检查代理地址、端口和 TLS 证书。'); }
  function ended() { close('代理连接已断开，请手动重新连接。'); }
  function keepAlive() {
    if (!current()) return;
    if (Date.now() - lastRead > 180000) { close('桌面长时间无响应，会话已关闭。'); return; }
    if (sock.writableNeedDrain || ping) { close('代理无响应，已断开。'); return; }
    ping = timer(() => close('代理心跳超时，请手动重新连接。'));
    sock.write(bytes(192, 0));
  }
  const changes = new WeakMap();
  function add(dir, channel, data, qos, id, dup = false, retain = false) {
    const size = Buffer.byteLength(channel) + data.length;
    messages.push({
      serial: ++serial, dir, channel, bytes: data.length, hex: data.toString('hex'), text: data.toString('utf8'),
      qos, id, dup, retain, at: new Date().toISOString(), size,
      ack: dir === '发送' && qos ? '等待确认' : undefined,
    });
    changes.set(messages.at(-1), revision + 1);
    count += size;
    while (count > 256 * 1024 || messages.length > 100) { count -= messages.shift().size; dropped++; }
    revision++;
  }
  function packet(h, body) {
    if (!secure) throw Error();
    if (status === 'connecting') {
      if (h !== 32 || body.length !== 2 || body[0] || body[1])
        return close('代理未接受新会话，请检查凭据与协议版本。');
      clearTimeout(timeout);
      status = 'connected';
      heartbeat = setInterval(keepAlive, 30000).unref();
      return;
    }
    if (h === 208 && !body.length && ping) { clearTimeout(ping); ping = undefined; return; }
    if ((h & 240) === 48) {
      const qos = (h >> 1) & 3, len = body.readUInt16BE(0);
      if (qos > 1 || (!qos && (h & 8)) || !len || len > 1024 || 2 + len + 2 * qos > body.length) throw Error();
      const name = decoder.decode(body.subarray(2, 2 + len));
      topic(name);
      const data = body.subarray(2 + len + 2 * qos);
      if (data.length > MAX) throw Error();
      const id = qos ? body.readUInt16BE(2 + len) : undefined;
      if (qos) {
        if (!id || sock.writableNeedDrain) throw Error();
        sock.write(frame(0x40, word(id)));
      }
      // MQTT permits a first message before SUBACK. Ignore late deliveries
      // after UNSUBACK, but still acknowledge in-flight QoS 1 packets.
      if (name === subscription || waiting?.header === 0x90 && waiting.channel === name)
        add('接收', name, data, qos, id, !!(h & 8), !!(h & 1));
      return;
    }
    if (!waiting || waiting.header !== h || body.length !== (h === 0x90 ? 3 : 2) || body.readUInt16BE(0) !== waiting.id)
      throw Error();
    clearTimeout(waiting.timer);
    if (h === 0x90) {
      if (body[2] === 128) error = '代理拒绝订阅。';
      else if (body[2] > waiting.qos) throw Error();
      else { subscription = waiting.channel; granted = body[2]; }
    } else if (h === 0xb0) {
      subscription = ''; granted = undefined;
    } else {
      const sent = messages.find(message => message.dir === '发送' && message.id === waiting.id && message.ack === '等待确认');
      if (sent) { sent.ack = '代理已确认'; changes.set(sent, ++revision); }
    }
    waiting = undefined;
  }
  function receive(chunk) {
    if (!current()) return;
    try {
      let i = 0;
      while (i < chunk.length && status !== 'closed') {
        if (header === undefined) { header = chunk[i++]; continue; }
        if (!buffer) {
          const digit = chunk[i++];
          remaining += (digit & 127) * multiplier;
          if (remaining > MAX + 1028 || (digit === 0 && multiplier > 1)) throw Error();
          if (digit & 128) {
            if (multiplier >= 16384) throw Error();
            multiplier *= 128;
            continue;
          }
          buffer = Buffer.alloc(remaining);
        }
        const n = Math.min(chunk.length - i, remaining - offset);
        chunk.copy(buffer, offset, i, i + n);
        i += n; offset += n;
        if (offset === remaining) {
          packet(header, buffer);
          header = buffer = undefined;
          multiplier = 1; offset = remaining = 0;
        }
      }
    } catch { close('代理发送了不支持或过大的报文，会话已关闭。'); }
  }

  timeout = timer(() => close('连接超时，请手动重新连接。'));
  sock.once('secureConnect', start);
  sock.on('error', failed);
  sock.on('close', ended);
  sock.on('data', receive);

  function send(action, { channel, qos, mode, value, retain }) {
    if (!current() || status !== 'connected' || waiting || sock.writableNeedDrain)
      throw Error('请等连接就绪或上一条报文确认。');
    if (![0, 1].includes(qos)) throw Error('只支持 QoS 0 或 1。');
    const name = topic(channel);
    error = '';
    const ack = header => {
      next = next % 65535 + 1;
      waiting = { id: next, header, channel, qos, timer: timer(() => close('未收到代理确认，已断开。')) };
      return word(next);
    };
    if (action === 'mqtt-subscribe') {
      if (subscription) throw Error('请先取消当前订阅。');
      sock.write(frame(0x82, ack(0x90), name, bytes(qos)));
    } else if (action === 'mqtt-unsubscribe') {
      if (!subscription || channel !== subscription) throw Error('请核对当前订阅主题。');
      sock.write(frame(0xa2, ack(0xb0), name));
    } else if (action === 'mqtt-publish') {
      if (retain) throw Error('不支持发布保留消息。');
      const data = payload(mode, value);
      const id = qos ? ack(0x40) : Buffer.alloc(0);
      sock.write(frame(0x30 | (qos << 1), name, id, data));
      add('发送', channel, data, qos, qos ? next : undefined);
    } else throw Error('不支持的 MQTT 操作。');
  }
  function read(previous, incremental, background) {
    lastRead = Date.now();
    const info = { status, error, subscription, granted, dropped, cacheBytes: count, waiting: waiting?.id };
    if (status === 'connected') {
      if (background && !waiting) return info;
      if (previous === revision) return { ...info, revision };
      if (incremental && Number.isSafeInteger(previous) && previous >= 0 && previous < revision) {
        return { ...info, revision, start: messages[0]?.serial ?? serial + 1,
          delta: messages.filter(message => changes.get(message) > previous) };
      }
    }
    return { ...info, revision, messages: [...messages] };
  }
  return { close, send, read, closed: () => status === 'closed' };
}
function ignore() {}

export function mqttSessions(connect = tls.connect) {
  const sessions = new Map(), tickets = new Map();
  let disposed = false;
  function remove(id) {
    sessions.get(id)?.client.close();
    sessions.delete(id);
    tickets.delete(id);
  }
  function release(owner) {
    for (const [id, item] of sessions) if (item.owner === owner) remove(id);
    for (const [id, item] of tickets) if (item.owner === owner) tickets.delete(id);
  }
  return {
    request(action, input, owner, authorize) {
      const id = input?.sessionId;
      if (!Number.isSafeInteger(owner) || owner <= 0 || typeof id !== 'string' ||
          !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))
        throw Error('仅允许桌面会话操作。');
      try { authorize?.(); } catch (error) { release(owner); throw error; }
      if (disposed && action !== 'mqtt-close') throw Error('协议调试已停用。');
      let item = sessions.get(id);
      for (const [key, t] of tickets) if (t.until < Date.now()) tickets.delete(key);
      const ticket = tickets.get(id);
      if ((item && item.owner !== owner) || (ticket && ticket.owner !== owner)) throw Error('该会话属于另一个桌面。');
      if (action === 'mqtt-close') { remove(id); return { status: 'closed', messages: [] }; }
      if (action === 'mqtt-prepare' || action === 'mqtt-connect') {
        if (item && !item.client.closed()) throw Error('请先断开已有连接。');
        if (!item && sessions.size >= 12) {
          for (const [key, prior] of sessions) if (prior.client.closed()) sessions.delete(key);
          if (sessions.size >= 12) throw Error('MQTT 会话最多 12 个。');
        }
        const { options, target, local, fingerprint } = endpoint(input);
        if (action === 'mqtt-prepare') {
          if (!ticket && tickets.size >= 12) throw Error('请先完成其他连接确认。');
          const token = randomUUID();
          tickets.set(id, { owner, target, fingerprint, token, until: Date.now() + 120000 });
          return { target, local, fingerprint, token };
        }
        tickets.delete(id);
        // The desktop transport always supplies authorize. Standalone clients
        // may omit a ticket only when dialing the fixed loopback test broker.
        if ((authorize || !local || ticket) && (!ticket || input.token !== ticket.token ||
            ticket.target !== target || ticket.fingerprint !== fingerprint || (!local && input.external !== true)))
          throw Error('请重新确认本次连接的代理地址和 TLS 证书。');
        item = { owner, client: session(options, input.username, input.password, connect, authorize) };
        sessions.set(id, item);
      }
      if (!item) throw Error('会话已关闭，请重新连接。');
      if (!['mqtt-connect', 'mqtt-read'].includes(action)) item.client.send(action, input);
      return item.client.read(input.revision, input.incremental === true, input.background === true);
    },
    release,
    close() {
      disposed = true;
      for (const id of sessions.keys()) remove(id);
      tickets.clear();
    },
  };
}
