import { useEffect, useId, useRef, useState } from 'react';
import { collab } from 'devkit:v1/collaboration';
import { Modal } from 'devkit:v1/forms';
import { useConfirmation } from 'devkit:v1/Confirmation';
import SegmentedControl from 'devkit:v1/SegmentedControl';
import { Plus, Square, X } from 'lucide-react';
import './mqtt.css';

type Settings = { host: string; port: string };
type Approval = { token: string; target: string; fingerprint: string; local: boolean };
type Packet = {
  serial: number; dir: string; channel: string; at: string; bytes: number; qos: number; id?: number;
  dup: boolean; retain: boolean; text: string; hex: string; ack?: string;
};
type View = {
  status: 'idle' | 'connecting' | 'connected' | 'closed'; waiting?: number; error?: string; revision?: number;
  subscription?: string; granted?: number; messages: Packet[]; delta?: Packet[]; start?: number; dropped?: number; cacheBytes?: number;
};
const idle: View = { status: 'idle', messages: [] };
const local = { host: '127.0.0.1', port: '8883' };
const states = { idle: '未连接', connecting: '连接中', connected: '已连接', closed: '已关闭' };
const formats = [{ value: 'text', label: '文本' }, { value: 'hex', label: '十六进制' }];
const textBytes = (text: string) => new TextEncoder().encode(text).length;
const request = <T = View,>(sessionId: string, op: string, data = {}) =>
  collab<T>('protocol-lab', 'mqtt-' + op, { ...data, sessionId });

// Never put a broker URL with credentials, a query string or a topic into a
// form. Opening a command only creates a blank tab. It cannot contact a broker.
export function mqttSeed(text: string): Settings | undefined {
  if (/^MQTT\s*(?:会话|本机调试|消息调试)$/i.test(text.trim())) return local;
  if (!/^mqtts?:/i.test(text.trim())) return;
  const m = /^mqtts:\/\/(\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::(\d{1,5}))?\/?$/i.exec(text.trim());
  if (!m || (m[2] && (+m[2] < 1 || +m[2] > 65535))) throw Error('请输入 mqtts://主机:端口，不含账号、密码、路径或参数。');
  return { host: m[1], port: m[2] || '8883' };
}

function Quality({ label, value, change }: { label: string; value: number; change: (q: number) => void }) {
  return <label className="ops-field">{label}
    <select value={value} onChange={e => change(Number(e.target.value))}>
      <option value="0">0 · 最多一次</option><option value="1">1 · 至少一次</option>
    </select>
  </label>;
}

function Messages({ view }: { view: View }) {
  const [format, setFormat] = useState('text');
  return <section className="mqtt-section" aria-label="收发记录">
    <div className="mqtt-actions">
      <strong>收发记录 · {view.messages.length} 条</strong>
      <SegmentedControl label="消息显示格式" value={format} options={formats} onChange={setFormat}/>
    </div>
    <small>占用 {view.cacheBytes ?? 0} 字节（主题与载荷）。最多 100 条或 256 KiB。</small>
    {!!view.dropped && <p role="status">已达缓存上限，移除了 {view.dropped} 条最早的消息。</p>}
    {view.messages.length === 0 ? <small>订阅或发布后，最新消息显示在这里。</small> :
      <div className="mqtt-log" tabIndex={0} aria-label="消息明细">
        {[...view.messages].reverse().map(m => <details key={m.serial}>
          <summary>
            {new Date(m.at).toLocaleTimeString()} · {m.dir} · <bdi>{m.channel}</bdi> · {m.bytes} 字节 · QoS {m.qos}
            {m.id ? ' · #' + m.id : ''}{m.ack && ' · ' + m.ack}
            {m.dup && <strong> · 可能重复 (DUP)</strong>}{m.retain && ' · 代理保留消息'}
          </summary>
          <pre>{m.bytes ? (format === 'text' ? m.text : m.hex) : '空载荷'}</pre>
        </details>)}
      </div>}
  </section>;
}

function Session({ initial, report, active }: { active: boolean; initial: Settings; report: (state: string) => void }) {
  const [view, show] = useState(idle), [busy, lock] = useState(false), [error, note] = useState('');
  const [host, setHost] = useState(initial.host), [port, setPort] = useState(initial.port);
  const [username, setUser] = useState(''), [password, setPass] = useState(''), [ca, setCa] = useState('');
  const [target, setTarget] = useState(''), [channel, setChannel] = useState('devkit/test');
  const [outgoing, setOutgoing] = useState('devkit/test'), [qos, setQos] = useState(0), [pubQos, setPubQos] = useState(0);
  const [mode, setMode] = useState('text'), [value, setValue] = useState('');
  const confirm = useConfirmation();
  const seq = useRef(0), client = useRef(''), revision = useRef<number | undefined>(undefined);
  const action = useRef<HTMLButtonElement>(null);
  const connected = view.status === 'connected', running = connected || view.status === 'connecting';
  const ready = connected && !view.waiting && !busy;
  const state = view.status === 'closed' && view.error ? '重连待确认' : states[view.status];
  const hex = mode === 'hex' ? value.replace(/\s/g, '') : '';
  const bytes = mode === 'hex' ? hex.length / 2 : textBytes(value);
  const invalid = !/^(?:[0-9A-Fa-f]{2})*$/.test(hex) ? '十六进制须为成对的字节。' :
    bytes > 65536 ? '载荷超过 64 KiB。' : '';

  useEffect(() => { report(state); }, [state]);
  useEffect(() => () => {
    ++seq.current;
    if (client.current) void request(client.current, 'close').catch(() => {});
  }, []);

  function forget() {
    setUser(''); setPass(''); setValue('');
    revision.current = undefined;
  }
  function accept(next: View) {
    if (next.revision !== undefined) revision.current = next.revision;
    if (next.status === 'closed') {
      forget();
      const previous = client.current;
      client.current = '';
      if (previous) void request(previous, 'close').catch(() => {});
    }
    show(before => {
      if (!next.delta) return { ...next, messages: next.messages ?? before.messages };
      const rows = new Map(before.messages.filter(m => m.serial >= (next.start ?? 0)).map(m => [m.serial, m]));
      for (const packet of next.delta) rows.set(packet.serial, packet);
      return { ...next, messages: Array.from(rows.values()) };
    });
  }
  async function stop() {
    ++seq.current;
    const id = client.current;
    client.current = '';
    lock(false); note(''); forget(); show({ ...idle, status: 'closed' });
    if (id) {
      const token = seq.current;
      try { await request(id, 'close'); }
      catch { if (token === seq.current) note('未能确认断开，已清除本地记录。'); }
    }
  }

  useEffect(() => {
    if (!running || busy) return;
    const foreground = active;
    let live = true, timeout: ReturnType<typeof setTimeout>;
    let reading = false;
    const read = async () => {
      reading = true;
      const n = seq.current;
      try {
        const background = !foreground || document.hidden;
        const next = await request(client.current, 'read', { revision: revision.current, incremental: true, background });
        if (!live || n !== seq.current) return;
        accept(next);
        if (next.status === 'closed') return;
        timeout = setTimeout(read, next.waiting || next.status === 'connecting' ? 320 : background ? 30_000 : 1200);
      } catch {
        if (live && n === seq.current)
          accept({ ...idle, status: 'closed', error: '会话已失效，请检查权限和连接状态。' });
      } finally { reading = false; }
    };
    function wake() {
      if (!document.hidden && foreground && !reading) {
        clearTimeout(timeout);
        void read();
      }
    }
    document.addEventListener('visibilitychange', wake);
    timeout = setTimeout(read, foreground ? 320 : 30_000);
    return () => { live = false; clearTimeout(timeout); document.removeEventListener('visibilitychange', wake); };
  }, [running, busy, active]);

  async function connect() {
    const n = ++seq.current;
    // A new ID for every attempt prevents a late response or a previous
    // connection's cleanup from closing its replacement.
    const id = crypto.randomUUID();
    client.current = id;
    note(''); lock(true);
    const address = { host: host.trim(), port: Number(port), ca };
    try {
      if (!address.host || !/^\d{1,5}$/.test(port)) throw Error('请填写代理地址和有效的端口。');
      if (password && !username) throw Error('使用密码时请同时填写用户名。');
      const plan = await request<Approval>(id, 'prepare', address);
      if (n !== seq.current) { void request(id, 'close').catch(() => {}); return; }
      const allowed = await confirm({
        title: plan.local ? '连接本机测试代理？' : '授权连接外部代理？',
        detail: <span className="mqtt-summary" tabIndex={0}>
          <bdi>{plan.target}</bdi>{'\n'}MQTT 3.1.1 · 临时会话 · 校验 TLS 证书
          {'\n'}{plan.fingerprint ? <span className="mqtt-fingerprint">本次 CA 的 SHA-256 指纹<code>{plan.fingerprint.replace(/((?:[A-Fa-f0-9]{2}:){4})/g,'$1 ')}</code></span> : '默认受信任 CA' }
          {username && '\n验证通过后发送本次登录凭据。'}
          {'\n'}不会自动订阅、发布或重连。
        </span>,
        confirm: plan.local ? '连接' : '授权本次连接', cancel: '取消',
      });
      if (n !== seq.current) return;
      if (!allowed) {
        client.current = '';
        void request(id, 'close').catch(() => {});
        return;
      }
      setTarget(plan.target); setPass(''); setUser(''); setCa('');
      show({ ...idle, status: 'connecting' });
      action.current?.focus();
      const next = await request(id, 'connect', { ...address, username, password, token: plan.token, external: !plan.local });
      if (seq.current === n) accept(next);
      else void request(id, 'close').catch(() => {});
    } catch (failure) {
      if (n === seq.current) {
        accept({ ...idle, status: 'closed', error: (failure as Error).message });
        setCa('');
      }
    } finally { if (n === seq.current) lock(false); }
  }

  async function send(op: 'subscribe' | 'unsubscribe' | 'publish') {
    if (!ready) return;
    const n = ++seq.current;
    note(''); lock(true);
    try {
      const name = op === 'publish' ? outgoing : op === 'unsubscribe' ? view.subscription! : channel;
      if (!name || /[#+\x00-\x1f\x7f]/.test(name) || textBytes(name) > 1024)
        throw Error('请输入明确主题，最多 1024 字节，不含通配符和控制字符。');
      if (op === 'publish') {
        if (invalid) throw Error(invalid);
        if (!await confirm({
          title: '发布这条消息？',
          detail: <span className="mqtt-summary" tabIndex={0}><bdi>{target}</bdi>{'\n'}主题　<bdi>{name}</bdi>
            {'\n'}{bytes} 字节 · QoS {pubQos} · 不保留 · 不自动重发</span>,
          confirm: '发布', cancel: '取消',
        })) return;
      }
      if (n !== seq.current) return;
      const next = await request(client.current, op, {
        channel: name, qos: op === 'publish' ? pubQos : qos, ...(op === 'publish' ? { mode, value } : {}),
      });
      if (n === seq.current) accept(next);
    } catch (failure) { if (n === seq.current) note((failure as Error).message); }
    finally { if (n === seq.current) lock(false); }
  }

  return <div className="mqtt-session">
    <div className="mqtt-status">
      <div><strong>{state}</strong>{running && <span title={target}>{target}</span>}</div>
      <button ref={action} type="button" className={running ? 'secondary-button' : 'run-button'}
        disabled={!running && busy} onClick={() => void (running ? stop() : connect())}>
        {running ? <><Square size={14}/>{connected ? '断开并清空' : '取消连接'}</> :
          busy ? '正在核对' : view.status === 'closed' ? '重新连接' : '连接代理'}
      </button>
    </div>
    <p role="status">{error || view.error || (view.waiting ? '等待代理确认报文 #' + view.waiting :
      running ? '断开将清除本次消息，不会自动重连或重发。' : '默认连接本机测试代理，外部地址需单次授权。')}</p>
    {!running ? <section className="mqtt-section" aria-label="连接设置">
      <div className="mqtt-row">
        <label className="ops-field">代理地址<input data-modal-focus autoComplete="off" spellCheck={false} maxLength={253}
          value={host} onChange={e => setHost(e.target.value)} placeholder="域名或 IP"/></label>
        <label className="ops-field">TLS 端口<input inputMode="numeric" value={port} maxLength={5} onChange={e => setPort(e.target.value)}/></label>
      </div>
      <div className="mqtt-row mqtt-credentials">
        <label className="ops-field">用户名（可选）<input autoComplete="off" maxLength={1024} value={username} onChange={e => setUser(e.target.value)}/></label>
        <label className="ops-field">密码（仅本次）<input type="password" autoComplete="new-password" maxLength={1024} value={password} onChange={e => setPass(e.target.value)}/></label>
      </div>
      <details><summary>使用私有 CA 证书（可选）</summary>
        <label className="ops-field">本次仅信任以下 CA，仍校验主机名。请勿粘贴私钥。
          <textarea rows={4} maxLength={32768} autoComplete="off" spellCheck={false} placeholder="-----BEGIN CERTIFICATE-----"
            value={ca} onChange={e => setCa(e.target.value)}/>
        </label>
      </details>
      <small>使用 MQTT 3.1.1 和 TLS 1.2 以上。账号、证书与消息只用于本次连接，断开后需重新输入。</small>
    </section> : connected ? <>
      <section className="mqtt-section" aria-label="订阅">
        {view.subscription ? <div className="mqtt-actions">
          <strong>订阅中 · <bdi>{view.subscription}</bdi> · QoS {view.granted}</strong>
          <button className="secondary-button" disabled={!ready} onClick={() => void send('unsubscribe')}>取消订阅</button>
        </div> : <div className="mqtt-row">
          <label className="ops-field">订阅主题<input value={channel} maxLength={1024} onChange={e => setChannel(e.target.value)}/></label>
          <Quality label="订阅 QoS" value={qos} change={setQos}/>
          <button className="secondary-button" disabled={!ready || !channel} onClick={() => void send('subscribe')}>订阅指定主题</button>
        </div>}
      </section>
      <section className="mqtt-section" aria-label="手动发布">
        <div className="mqtt-row">
          <label className="ops-field">发布主题<input value={outgoing} maxLength={1024} onChange={e => setOutgoing(e.target.value)}/></label>
          <Quality label="发布 QoS" value={pubQos} change={setPubQos}/>
          <SegmentedControl label="发布格式" options={formats} value={mode} onChange={setMode}/>
        </div>
        <label className="ops-field">手动发布（最多 64 KiB）
          <textarea rows={3} value={value} maxLength={196608} spellCheck={false} placeholder={mode === 'hex' ? '41 42 43' : '输入 UTF-8 文本'}
            onChange={e => setValue(e.target.value)}/>
        </label>
        <div className="mqtt-actions">
          <small>{invalid || bytes + ' 字节 · 不保留消息'}</small>
          <button className="run-button" disabled={!ready || !outgoing || !!invalid} onClick={() => void send('publish')}>核对并发布</button>
        </div>
      </section>
      <Messages view={view}/>
    </> : <small>等待 TLS 和代理确认，最长 12 秒。可以随时取消。</small>}
  </div>;
}

export function MqttSession({ initial = local, close }: { initial?: Settings; close: () => void }) {
  const [tabs, setTabs] = useState([1]), [selected, select] = useState(1);
  const [labels, setLabels] = useState<Record<number, string>>({});
  const prefix = useId(), counter = useRef(1), bar = useRef<HTMLDivElement>(null);
  function choose(id: number) {
    select(id);
    requestAnimationFrame(() => {
      const tab = bar.current?.querySelector<HTMLButtonElement>('[data-tab="' + id + '"]');
      tab?.focus({ preventScroll: true });
      tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }
  function remove() {
    const rest = tabs.filter(id => id !== selected);
    if (!rest.length) { close(); return; }
    setTabs(rest);
    setLabels(previous => { const next = { ...previous }; delete next[selected]; return next; });
    choose(rest[Math.min(tabs.indexOf(selected), rest.length - 1)]);
  }
  return <Modal title="MQTT 会话 · 3.1.1" wide className="mqtt-dialog" close={close} closeLabel="关闭全部会话并清除消息">
    <div className="mqtt-tabs">
      <div ref={bar} role="tablist" aria-label="独立连接">
        {tabs.map((id, index) => <button type="button" key={id} role="tab" data-tab={id}
          id={prefix + '-tab-' + id} aria-controls={prefix + '-view-' + id}
          aria-selected={id === selected} tabIndex={id === selected ? 0 : -1} onClick={() => choose(id)}
          onKeyDown={e => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            choose(tabs[(index + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length]);
          }}>会话 {id} · {labels[id] || '未连接'}</button>)}
      </div>
      <button type="button" className="icon-button" aria-label="新增会话" title="新增会话" disabled={tabs.length >= 12}
        onClick={() => { const id = ++counter.current; setTabs([...tabs, id]); choose(id); }}><Plus size={16}/></button>
      <button type="button" className="icon-button" aria-label="关闭当前会话并清空" title="关闭当前会话并清空"
        onClick={remove}><X size={16}/></button>
    </div>
    <p className="mqtt-scope">关闭单个会话仅清除该连接和消息。关闭窗口会断开全部连接并清空消息。</p>
    {tabs.map(id => <div key={id} role="tabpanel" id={prefix + '-view-' + id}
      aria-labelledby={prefix + '-tab-' + id} hidden={selected !== id}>
      <Session active={selected === id} initial={id === 1 ? initial : local} report={state => setLabels(old => ({ ...old, [id]: state }))}/>
    </div>)}
  </Modal>;
}
