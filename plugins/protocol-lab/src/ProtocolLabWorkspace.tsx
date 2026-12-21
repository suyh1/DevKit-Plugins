import '../../../tool-ui/Operations.css';
import './session.css';
import { MqttSession, mqttSeed } from './MqttSession';
import { isCollabDesktop } from 'devkit:v1/collaboration';
import { useWorkspaceDraft, type DraftSession } from '../../../sdk/workspace-draft';
import { JsonValuePreview } from 'devkit:v1/JsonViewer';
import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { Cable, Play, Plus, RefreshCw, Send, Square, Trash2 } from 'lucide-react';
import { useBeforeUnload, useConfirmation } from 'devkit:v1/Confirmation';
import { available, type Providers } from '../../../sdk/contributions';
import { useDirectoryDetail } from 'devkit:v1/useDirectoryDetail';
import SegmentedControl from 'devkit:v1/SegmentedControl';
import { MotionButton } from 'devkit:v1/Motion';
import { Modal, ModalCancel } from 'devkit:v1/forms';
import Skeleton from 'devkit:v1/Skeleton';
import { opsRequest } from 'devkit:v1/operations';
import { useInputSeed, type InputSeed } from 'devkit:v1/useInputSeed';

type AutoReply = { id: string; enabled: boolean; matchMode: 'text' | 'hex'; match: string; replyMode: 'text' | 'hex'; reply: string; delayMs: number };
type ProtocolProfile = {
  id: string; name: string; protocol: 'ws' | 'sse' | 'tcp-client' | 'tcp-server' | 'udp' | 'serial';
  url: string; host: string; port: number; localPort: number;
  serialPath: string; baudRate: number; dataBits: number; stopBits: number; parity: 'none' | 'even' | 'odd';
  specId: string; autoReplies: AutoReply[];
  updatedAt?: string; status?: string; error?: string; peers?: number; frameCount?: number;
};
type FrameSpec = { id: string; name: string; fields: { name: string; type: string; length?: number; bits?: string[] }[] };
type FrameEntry = {
  id: string; at: string; dir: 'tx' | 'rx'; peer: string; bytes: number; hex: string; text: string; truncated?: boolean;
  decoded: { name: string; offset: number; value: string; hex: string }[]; decodeBytes?: number;
};

type FrameHeader = Pick<FrameEntry, 'id' | 'at' | 'dir' | 'peer' | 'bytes' | 'truncated'>;
type Retention = { evictions?: {rows:number;bytes:number}; skipped?: number };
type FramePage = Retention & { frames: FrameHeader[]; reset?: boolean; limit?: number };

const frameTime = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
function FrameRow({ header: f, endpoint, viewMode }: { header: FrameHeader; endpoint: string; viewMode: 'text' | 'hex' }) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<FrameEntry>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) { setDetail(undefined); return; }
    if (detail) return;
    let live = true;
    setError('');
    void opsRequest<{ frame?: FrameEntry; frames?: FrameEntry[] }>('protocol-lab', 'frames', { id: endpoint, detailId: f.id })
      .then(data => {
        if (!live) return;
        const row = data.frame ?? data.frames?.find(item => item.id === f.id);
        if (row) setDetail(row);
        else setError('记录已过期或已清空。');
      }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [open, detail, endpoint, f.id]);
  const at = useMemo(() => frameTime.format(new Date(f.at)), [f.at]);
  return <details className="ops-list-item" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><span>
      <span className="ops-badge" data-tone={f.dir === 'tx' ? 'accent' : 'ok'}>{f.dir === 'tx' ? '发送 TX' : '接收 RX'}</span>{' '}
      <small>{at} · {f.bytes} B · {f.peer}{f.truncated && (viewMode === 'hex' || f.bytes > 4096) && ' · 预览已截断'}</small>
    </span></summary>
    {open && (detail ? <>
      {viewMode === 'hex' || f.bytes > 4096 ? <pre className="ops-pre" style={{ marginTop: 6 }}>{viewMode === 'hex' ? detail.hex : detail.text}</pre>
        : <JsonValuePreview text={detail.text}><pre className="ops-pre">{detail.text}</pre></JsonValuePreview>}
      {detail.decodeBytes && <small>字段仅解码前 {detail.decodeBytes / 1024} KiB。</small>}
      {detail.decoded.length > 0 && <div className="ops-row-actions" style={{ flexWrap: 'wrap', marginTop: 6 }}>
        {detail.decoded.map((d, i) => d.value.length > 128
          ? <div key={i} style={{ minWidth: 0, width: '100%' }}>{d.name}<pre className="ops-pre" style={{ maxHeight: 200, overflow: 'auto' }}>{d.value}</pre></div>
          : <span key={i} className="ops-badge">{d.name}: <strong>{d.value}</strong></span>)}
      </div>}
    </> : <small role="status">{error || '正在读取报文…'}</small>)}
  </details>;
}

const protocolLabels: Record<ProtocolProfile['protocol'], string> = {
  ws: 'WebSocket', sse: 'SSE 事件流', 'tcp-client': 'TCP 客户端', 'tcp-server': 'TCP 模拟服务端', udp: 'UDP 数据报', serial: '串口 (Serial)',
};

const emptyProfile: ProtocolProfile = {
  id: '', name: '', protocol: 'ws', url: 'ws://127.0.0.1:8080/ws', host: '127.0.0.1', port: 9000, localPort: 0,
  serialPath: '', baudRate: 9600, dataBits: 8, stopBits: 1, parity: 'none', specId: '', autoReplies: [],
};

type Outbox = { text: string; mode: 'text' | 'hex' };
type ProtocolDraft = {
  selectedId: string | null; outboxes: Record<string, Outbox>;
  editing: ProtocolProfile | null; serialDraft: ProtocolProfile | null;
  editingSpec: { id?: string; name: string; json: string } | null;
};

export default function ProtocolLabWorkspace({ active, seed, canEdit = true, canConnect = true, protocols, draftSession, portal=false }: {
  draftSession?: DraftSession; portal?:boolean;
  active: boolean; seed?: InputSeed; canEdit?: boolean; canConnect?: boolean; protocols?: Providers;
}) {
  const [mqtt, openMqtt] = useState<{ host: string; port: string }>();
  const mqttReady = !portal && canConnect && isCollabDesktop() && typeof crypto.randomUUID === 'function';
  useEffect(() => { if (!mqttReady) openMqtt(undefined); }, [mqttReady]);
  const serial = available(protocols, 'serial');
  const [restored] = useState(() => canEdit || canConnect ? draftSession?.read<ProtocolDraft>('protocol-v1') : undefined);
  const [profiles, setProfiles] = useState<ProtocolProfile[]>([]);
  const [specs, setSpecs] = useState<FrameSpec[]>([]);
  const [serialPorts, setSerialPorts] = useState<{ path: string; manufacturer: string }[]>([]);
  // Empty string is the first visit only. Null means the selected endpoint
  // disappeared and a person must explicitly choose the next recipient.
  const [selectedId, setSelectedId] = useState<string | null>(restored ? restored.selectedId : '');
  const [outboxes, setOutboxes] = useState<Record<string, Outbox>>(canConnect && restored?.outboxes || {});
  const [capture, setCapture] = useState<Retention & { id: string; frames: FrameHeader[] }>();
  const [offline, setOffline] = useState('');
  const captureRef = useRef(capture);
  function receive(id: string, data: FramePage) {
    const previous = captureRef.current?.id === id ? captureRef.current.frames : [];
    if (!data.frames.length && (data.skipped || 0) === (captureRef.current?.skipped || 0) && (!previous.length || (data.reset === false && previous.length <= (data.limit ?? Infinity)))) return;
    const frames = data.reset === false ? data.frames.concat(previous).slice(0, data.limit) : data.frames;
    captureRef.current = { id, frames, evictions: data.evictions, skipped: data.skipped };
    setCapture(captureRef.current);
  }
  const [viewMode, setViewMode] = useState<'text' | 'hex'>('text');
  const [editing, setEditing] = useState<ProtocolProfile | null>(canEdit ? restored?.editing ?? null : null);
  const [serialDraft, setSerialDraft] = useState<ProtocolProfile | null>(canEdit ? restored?.serialDraft ?? null : null);
  const [editingSpec, setEditingSpec] = useState<ProtocolDraft['editingSpec']>(canEdit ? restored?.editingSpec ?? null : null);
  const unsent = canConnect && Object.values(outboxes).some(box => !!box.text);
  useWorkspaceDraft<ProtocolDraft>(draftSession, 'protocol-v1', unsent || (canEdit && (editing || serialDraft || editingSpec)) ? {
    resource: editing?.id || serialDraft?.id || editingSpec?.id || selectedId || 'new',
    data: { editing: canEdit ? editing : null, serialDraft: canEdit ? serialDraft : null,
      editingSpec: canEdit ? editingSpec : null, selectedId, outboxes: canConnect ? outboxes : {} },
  } : null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const directory = useDirectoryDetail('端点列表');
  const confirm = useConfirmation();

  const pollEpoch = useRef(0);
  const readEpoch = useRef(0);
  const load = useCallback(async () => {
    const epoch = ++readEpoch.current;
    pollEpoch.current++;
    setLoading(true);
    try {
      const data = await opsRequest<{ profiles: ProtocolProfile[]; specs: FrameSpec[] }>('protocol-lab', 'get');
      if (epoch !== readEpoch.current) return;
      setProfiles(data.profiles);
      setSpecs(data.specs);
      setSelectedId(prev => prev === '' ? data.profiles.find(p => serial || p.protocol !== 'serial')?.id || '' : prev);
      setError('');
    } catch (e) { if (epoch === readEpoch.current) setError((e as Error).message); }
    finally { if (epoch === readEpoch.current) setLoading(false); }
  }, [serial]);

  useEffect(() => {
    if (!active) return;
    void load();
    return () => { readEpoch.current++; };
  }, [active, load]);

  const visible = useMemo(() => serial ? profiles : profiles.filter(p => p.protocol !== 'serial'), [serial,profiles]);
  const current = visible.find(p => p.id === selectedId);
  useEffect(() => {
    if (!loading && selectedId && !current) setSelectedId(null);
  }, [loading, selectedId, current]);
  useEffect(() => {
    if (!canConnect) setOutboxes({});
    if (!canEdit) { setEditing(null); setSerialDraft(null); setEditingSpec(null); }
  }, [canConnect, canEdit]);
  const { text: payloadText, mode: sendMode } = current && canConnect && Object.hasOwn(outboxes, current.id)
    ? outboxes[current.id] : { text: '', mode: 'text' };
  function updateOutbox(patch: Partial<Outbox>) {
    if (current && canConnect) setOutboxes(previous => ({
      ...previous, [current.id]: { ...(previous[current.id] ?? { text: '', mode: 'text' }), ...patch },
    }));
  }
  const canSend = canConnect && !!current && current.protocol !== 'sse' && current.status === 'connected'
    && !loading && !busy && !!payloadText.trim();
  const currentId = current?.id;
  const revision = current?.updatedAt;
  const frames = capture?.id === currentId ? capture?.frames ?? [] : [];
  const [listQuery, setListQuery] = useState('');
  const filtered = useMemo(() => {
    const term = listQuery.trim().toLowerCase();
    return term ? visible.filter(p => [p.name, p.url, p.host, p.serialPath].join(' ').toLowerCase().includes(term)) : visible;
  }, [visible,listQuery]);
  useInputSeed(active && !editing && !mqtt && (canEdit || canConnect), seed, text => {
    try {
      const connection = mqttSeed(text);
      if (connection) {
        if (mqttReady) openMqtt(connection);
        else setError('MQTT 需要桌面端和建立连接权限。');
        return;
      }
      if (!canEdit) return;
      const url = new URL(text);
      const profile = { ...emptyProfile, name: url.hostname };
      if (url.protocol === 'udp:') setEditing({ ...profile, protocol: 'udp', host: url.hostname, port: Number(url.port) || 0 });
      else setEditing({ ...profile, protocol: 'ws', url: text });
    } catch { setError('无法解析连接地址。MQTT 仅支持 mqtts://主机:端口，不含账号、密码、路径或参数。'); }
  });

  useEffect(() => {
    if (!active || !currentId) { captureRef.current = undefined; setCapture(undefined); return; }
    if (busy || loading) return;
    let live = true;
    let timer: number;
    let interval = 1500, reading = false, lastRead = 0;
    setOffline('');
    const poll = async () => {
      if (reading || !live) return;
      reading = true;
      try {
        if (document.hidden) return;
        const epoch = pollEpoch.current;
        const cursor = captureRef.current?.id === currentId ? captureRef.current.frames[0]?.id : undefined;
        const res = await opsRequest<FramePage & { profile: Partial<ProtocolProfile> | null }>('protocol-lab', 'frames',
          { id: currentId, summary: true, cursor, revision });
        if (!live || epoch !== pollEpoch.current) return;
        receive(currentId, res);
        lastRead = Date.now(); setOffline('');
        const profile = res.profile;
        interval = profile?.status === 'connected' || profile?.status === 'connecting' ? 1500 : 10_000;
        if (profile) setProfiles(old => {
          const prev = old.find(p => p.id === currentId);
          if (!prev || (prev.updatedAt === profile.updatedAt && prev.specId === profile.specId && prev.status === profile.status &&
            prev.frameCount === profile.frameCount && prev.peers === profile.peers &&
            prev.error === profile.error && prev.port === profile.port)) return old;
          return old.map(p => p.id === currentId ? { ...p, ...profile } : p);
        });
        else setProfiles(old => old.filter(p => p.id !== currentId));
      } catch {
        if (live) setOffline('同步失败，稍后重试。' + (lastRead ? '上次更新 ' + new Date(lastRead).toLocaleTimeString() : ''));
        interval = 5000;
      } finally { reading = false; if (live) timer = window.setTimeout(poll, interval); }
    };
    function wake() { if (!document.hidden) { window.clearTimeout(timer); void poll(); } }
    document.addEventListener('visibilitychange', wake);
    void poll();
    return () => { live = false; document.removeEventListener('visibilitychange', wake); window.clearTimeout(timer); };
  }, [active, currentId, revision, busy, loading]);

  async function clearFrames(id: string) {
    pollEpoch.current++;
    setBusy(true);
    try {
      await opsRequest('protocol-lab', 'clear-frames', { id });
      receive(id, { frames: [] });
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  useBeforeUnload(!!serialDraft || unsent);
  useEffect(() => {
    if (!serial && editing?.protocol === 'serial') {
      setSerialDraft(editing);
      setEditing(null);
    } else if (active && serial && serialDraft && !editing) {
      setEditing(serialDraft);
      setSerialDraft(null);
    }
  }, [active, serial, serialDraft, editing]);

  useEffect(() => {
    if (!active || !serial || editing?.protocol !== 'serial') return;
    let live = true;
    void opsRequest<{ ports: { path: string; manufacturer: string }[] }>('protocol-lab', 'list-serial-ports')
      .then(res => { if (live) setSerialPorts(res.ports); })
      .catch(() => { if (live) setSerialPorts([]); });
    return () => { live = false; };
  }, [active, serial, editing?.protocol]);

  function openEditor(draft: ProtocolProfile) {
    setEditing({ ...draft, autoReplies: (draft.autoReplies || []).map((r) => ({ ...r })) });
  }

  async function saveProfile() {
    if (!editing) return;
    pollEpoch.current++;
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await opsRequest<{ profiles: ProtocolProfile[]; specs: FrameSpec[]; reconfigured: boolean }>('protocol-lab', 'save-profile', editing);
      setProfiles(res.profiles);
      setSpecs(res.specs);
      if (selectedId === '') setSelectedId(res.profiles.find(p => serial || p.protocol !== 'serial')?.id || '');
      setEditing(null);
      setNotice(res.reconfigured ? '端点已保存，旧连接已断开。点击连接可使用新参数。' : '协议端点档案已保存。');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function removeProfile(p: ProtocolProfile) {
    if (!await confirm({ title: `移除协议端点「${p.name}」？`, detail: '将断开当前连接并删除该端点档案、发送草稿及自动应答规则。', confirm: '移除端点', cancel: '取消' })) return;
    pollEpoch.current++;
    setBusy(true); setError('');
    try {
      const res = await opsRequest<{ profiles: ProtocolProfile[]; specs: FrameSpec[] }>('protocol-lab', 'remove-profile', { id: p.id });
      setProfiles(res.profiles);
      setSelectedId(prev => prev === p.id ? null : prev);
      setOutboxes(previous => {
        const next = { ...previous };
        delete next[p.id];
        return next;
      });
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function toggleConnect(connect: boolean) {
    if (!current) return;
    pollEpoch.current++;
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await opsRequest<{ profiles: ProtocolProfile[]; frames?: FrameHeader[] }>('protocol-lab', connect ? 'connect' : 'disconnect', { id: current.id, summary: true });
      setProfiles(res.profiles);
      if (res.frames) receive(current.id, { frames: res.frames });
      setNotice(connect ? `「${current.name}」已建立连接。` : `「${current.name}」已断开。`);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function sendPayload() {
    if (!current || !canSend) return;
    pollEpoch.current++;
    setBusy(true); setError('');
    try {
      const res = await opsRequest<FramePage>('protocol-lab', 'send', { id: current.id, mode: sendMode, data: payloadText, summary: true, cursor: frames[0]?.id });
      receive(current.id, res);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function removeSpec(spec: FrameSpec) {
    if (!await confirm({ title: `删除帧模板「${spec.name}」？`, detail: '使用它的端点将显示原始报文。', confirm: '删除模板', cancel: '取消' })) return;
    pollEpoch.current++;
    setBusy(true);
    try {
      const data = await opsRequest<{ specs: FrameSpec[]; profiles: ProtocolProfile[] }>('protocol-lab', 'remove-spec', { id: spec.id });
      setSpecs(data.specs); setProfiles(data.profiles); setNotice('帧模板已删除。');
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  async function saveSpec() {
    if (!editingSpec) return;
    pollEpoch.current++;
    setBusy(true); setError('');
    try {
      const fields = JSON.parse(editingSpec.json);
      if (Array.isArray(fields) && fields.length > 64) throw Error('帧模板最多支持 64 个字段，当前为 ' + fields.length + ' 个。');
      const res = await opsRequest<{ specs: FrameSpec[] }>('protocol-lab', 'save-spec', { id: editingSpec.id, name: editingSpec.name, fields });
      setSpecs(res.specs);
      setEditingSpec(null);
      setNotice('二进制帧解码模板已保存。');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <section data-plugin-panel="" className="ops-workspace">
      {mqtt && mqttReady && <MqttSession initial={mqtt} close={() => openMqtt(undefined)}/>}
      <header className="ops-header workspace-banner">
        <div className="ops-title-group">
          <span className="tool-icon"><Cable size={20} /></span>
          <div>
            <h1>{serial ? '网络与串口协议调试' : '网络协议调试'}</h1>
            <p>调试实时网络连接{serial && '和本机串口'}，查看收发报文、解码二进制帧并配置自动应答。</p>
          </div>
        </div>
        <div className="ops-header-actions">
          {mqttReady && <button className="secondary-button" onClick={() => openMqtt({ host: '127.0.0.1', port: '8883' })}>MQTT 会话</button>}
          {!portal && canConnect && !mqttReady && <small>MQTT 需要支持安全会话的桌面运行环境。</small>}
          <button className="secondary-button" onClick={() => void load()} disabled={busy}><RefreshCw size={14} />刷新</button>
          {canEdit && (<>
            <button className="secondary-button" onClick={() => setEditingSpec({
              name: '', json: JSON.stringify([{ name: 'head', type: 'u16be' }, { name: 'cmd', type: 'u8' }, { name: 'len', type: 'u8' }, { name: 'crc', type: 'crc16-modbus' }], null, 2),
            })}>新建帧模板</button>
            {!!specs.length && <details className="ops-intro"><summary>管理帧模板</summary>
              <div className="ops-list">{specs.map(spec => <div className="ops-row-actions" key={spec.id}>
                <span>{spec.name}</span>
                <button disabled={busy} className="text-button" onClick={() => setEditingSpec({ id: spec.id, name: spec.name, json: JSON.stringify(spec.fields, null, 2) })}>编辑</button>
                <button disabled={busy} className="text-button" onClick={() => void removeSpec(spec)}>删除</button>
              </div>)}</div>
            </details>}
          </>)}
          {canEdit && <MotionButton className="run-button" onClick={() => void openEditor(emptyProfile)}><Plus size={14} />新建端点</MotionButton>}
        </div>
      </header>

      {error && <div className="ops-banner-note" data-tone="error" role="alert">{error}</div>}
      {notice && <div className="ops-banner-note" role="status">{notice}</div>}

      {selectedId === null && <div className="ops-banner-note" role="status">原端点已不可用。请从列表选择发送目标，各端点的发送内容互不共用。</div>}
      <div className="ops-split protocol-session" data-selected={!!current} {...directory.split}>
        <aside className="ops-card">
          <label className="ops-field">筛选端点<input value={listQuery} onChange={event => setListQuery(event.target.value)} /></label>
          {loading ? <Skeleton kind="list" label="读取协议端点" /> : filtered.length ? (
            <div className="ops-list">
              {filtered.map((p) => (
                <button key={p.id} className="ops-list-item" aria-current={p.id === currentId} onClick={(e) => { directory.open(e.currentTarget); setSelectedId(p.id); }}>
                  <div className="ops-list-item-head">
                    <strong>{p.name}</strong>
                    <span className="ops-badge" data-tone={p.status === 'connected' ? 'ok' : p.status === 'error' ? 'danger' : 'accent'}>
                      {p.status === 'connected' ? '在线' : protocolLabels[p.protocol]}
                    </span>
                  </div>
                  <small>{p.protocol === 'ws' || p.protocol === 'sse' ? p.url : p.protocol === 'serial' ? `${p.serialPath} @ ${p.baudRate}` : `${p.host}:${p.port}`}</small>
                </button>
              ))}
            </div>
          ) : <div className="ops-empty">{listQuery.trim() ? "没有匹配项。" : "暂无协议端点。"}</div>}
        </aside>

        <div className="ops-card">
          {directory.back}
          {!current ? <div className="ops-empty">选择一个协议端点建立连接并实时查看收发报文与字段解码。</div> : (
            <>
              <div className="ops-toolbar protocol-target">
                <div>
                  <strong>{current.name}</strong>{' '}
                  <span className="ops-badge" data-tone="accent">{protocolLabels[current.protocol]}</span>{' '}
                  <span className="ops-badge" data-tone={current.status === 'connected' ? 'ok' : undefined}>
                    {current.status === 'connected' ? `已连接${current.protocol === 'tcp-server' ? ` (${current.peers || 0} 客户端)` : ''}` : '未连接'}
                  </span>
                </div>
                <div className="ops-row-actions">
                  {canConnect && (
                    current.status === 'connected'
                      ? <MotionButton className="secondary-button" busy={busy} onClick={() => void toggleConnect(false)}><Square size={14} />断开</MotionButton>
                      : <MotionButton className="run-button" busy={busy} onClick={() => void toggleConnect(true)}><Play size={14} />连接 / 监听</MotionButton>
                  )}
                  {canEdit && <button className="secondary-button" onClick={() => void openEditor(current)}>配置与自动应答</button>}
                  {canEdit && <button className="text-button" onClick={() => void removeProfile(current)}><Trash2 size={14} />移除</button>}
                </div>
              </div>

              {current.protocol !== 'sse' && canConnect && (
                <div className="ops-card protocol-outbox" style={{ background: 'var(--soft)' }}>
                  <div className="ops-toolbar">
                    <SegmentedControl label="发送格式" value={sendMode}
                      options={[{ value: 'text', label: 'UTF-8 文本' }, { value: 'hex', label: '十六进制 HEX' }]}
                      onChange={(v) => updateOutbox({ mode: v as Outbox['mode'] })} />
                    <MotionButton className="run-button" busy={busy} disabled={!canSend} onClick={() => void sendPayload()}>
                      <Send size={14} />发送帧
                    </MotionButton>
                  </div>
                  <textarea aria-label={'发送到「' + current.name + '」的内容'} rows={2} placeholder={sendMode === 'hex' ? '输入 HEX 字节，例如：01 03 00 00 00 02 C4 0B' : '输入文本或 JSON 载荷…'} value={payloadText} onChange={(e) => updateOutbox({ text: e.target.value })} />
                </div>
              )}

              <div className="ops-toolbar">
                <SegmentedControl label="报文视图" value={viewMode}
                  options={[{ value: 'text', label: '文本视图' }, { value: 'hex', label: 'HEX 字节流' }]}
                  onChange={(v) => setViewMode(v as 'text' | 'hex')} />
                {canConnect && frames.length > 0 && (
                  <button className="text-button" disabled={busy} onClick={() => void clearFrames(current.id)}>清空记录</button>
                )}
              </div>

              {offline && <small role="status">{offline}</small>}
              {capture?.id === current.id && capture.evictions && <small>保留 {frames.length} 帧 · 数量上限移出 {capture.evictions.rows} 帧，容量上限移出 {capture.evictions.bytes} 帧</small>}
              {capture?.id === current.id && !!capture.skipped && <small role="status">待发队列已满，跳过 {capture.skipped} 次自动回复。</small>}
              {frames.length ? (
                <div className="ops-list" style={{ maxHeight: 420 }}>
                  {frames.map(f => <FrameRow key={f.id} header={f} endpoint={current.id} viewMode={viewMode} />)}
                </div>
              ) : <div className="ops-empty">暂无收发帧。建立连接后发送数据或等待对端推送即可实时展示。</div>}
            </>
          )}
        </div>
      </div>

      {editing && (serial || editing.protocol !== 'serial') && (
        <Modal title={editing.id ? '编辑协议端点' : '新建协议端点'} closeLabel="关闭" close={() => setEditing(null)} draft={editing} busy={busy} feedback={error} wide
          footer={<footer><ModalCancel>取消</ModalCancel><MotionButton className="run-button" busy={busy} onClick={() => void saveProfile()}>保存端点</MotionButton></footer>}>
          <div className="ops-form-grid">
            <label className="ops-field">端点名称<input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="例如：物联网传感器模拟服务端" /></label>
            <label className="ops-field">协议类型
              <select value={editing.protocol} onChange={(e) => setEditing({ ...editing, protocol: e.target.value as ProtocolProfile['protocol'] })}>
                <option value="ws">WebSocket 客户端</option>
                <option value="sse">SSE 事件流客户端</option>
                <option value="tcp-client">TCP 客户端</option>
                <option value="tcp-server">TCP 模拟服务端 (Mock)</option>
                <option value="udp">UDP 数据报</option>
                {serial && <option value="serial">本机串口 (Serial)</option>}
              </select>
            </label>
            {(editing.protocol === 'ws' || editing.protocol === 'sse') && (
              <label className="ops-field full">目标 URL<input value={editing.url} onChange={(e) => setEditing({ ...editing, url: e.target.value })} placeholder={editing.protocol === 'ws' ? 'ws://127.0.0.1:8080/ws' : 'http://127.0.0.1:8080/events'} /></label>
            )}
            {['tcp-client', 'tcp-server', 'udp'].includes(editing.protocol) && (
              <>
                <label className="ops-field">{editing.protocol === 'tcp-server' ? '监听网卡' : '目标主机'}<input value={editing.host} onChange={(e) => setEditing({ ...editing, host: e.target.value })} /></label>
                <label className="ops-field">{editing.protocol === 'tcp-server' ? '监听端口 (0 为自动)' : '目标端口'}<input type="number" value={editing.port} onChange={(e) => setEditing({ ...editing, port: Number(e.target.value) })} /></label>
              </>
            )}
            {editing.protocol === 'udp' && <label className="ops-field">本地端口 (0 为自动)<input type="number" min="0" max="65535" value={editing.localPort} onChange={event => setEditing({ ...editing, localPort: Number(event.target.value) })} /></label>}
            {editing.protocol === 'serial' && (
              <>
                <label className="ops-field">串口设备
                  <input list="devkit-serial-list" value={editing.serialPath} onChange={(e) => setEditing({ ...editing, serialPath: e.target.value })} placeholder="COM3 / /dev/ttyUSB0 / /dev/cu.usbserial-*" />
                  <datalist id="devkit-serial-list">{serialPorts.map((sp) => <option key={sp.path} value={sp.path}>{sp.manufacturer}</option>)}</datalist>
                </label>
                <label className="ops-field">波特率<input type="number" value={editing.baudRate} onChange={(e) => setEditing({ ...editing, baudRate: Number(e.target.value) })} /></label>
                <label className="ops-field">数据位<select value={editing.dataBits} onChange={event => setEditing({ ...editing, dataBits: Number(event.target.value) })}>
                  {[5, 6, 7, 8].map(value => <option key={value}>{value}</option>)}
                </select></label>
                <label className="ops-field">停止位<select value={editing.stopBits} onChange={event => setEditing({ ...editing, stopBits: Number(event.target.value) })}>
                  <option>1</option><option>2</option>
                </select></label>
                <label className="ops-field">校验位<select value={editing.parity} onChange={event => setEditing({ ...editing, parity: event.target.value as ProtocolProfile['parity'] })}>
                  <option value="none">无校验</option><option value="even">偶校验</option><option value="odd">奇校验</option>
                </select></label>
              </>
            )}
            <label className="ops-field full">二进制帧解码模板（可选）
              <select value={editing.specId} onChange={(e) => setEditing({ ...editing, specId: e.target.value })}>
                <option value="">不自动解码（仅展示原始文本/HEX）</option>
                {specs.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.fields.length} 字段)</option>)}
              </select>
            </label>
            <div className="ops-field full">
              <div className="ops-toolbar">
                <strong>自动应答 Mock 规则 ({editing.autoReplies.length})</strong>
                <button type="button" className="secondary-button" onClick={() => setEditing({
                  ...editing,
                  autoReplies: [...editing.autoReplies, { id: `r-${Date.now()}`, enabled: true, matchMode: 'text', match: 'PING', replyMode: 'text', reply: 'PONG', delayMs: 20 }],
                })}><Plus size={13} />添加应答规则</button>
              </div>
              {editing.autoReplies.map((rule, idx) => (
                <div key={rule.id || idx} className="ops-row-actions" style={{ flexWrap: 'wrap' }}>
                  <label><input type="checkbox" checked={rule.enabled} onChange={event => setEditing({
                    ...editing, autoReplies: editing.autoReplies.map((row, i) => i === idx ? { ...row, enabled: event.target.checked } : row),
                  })} />启用应答</label>
                  <select aria-label="匹配格式" value={rule.matchMode} onChange={(e) => setEditing({ ...editing, autoReplies: editing.autoReplies.map((r, i) => i === idx ? { ...r, matchMode: e.target.value as 'text' | 'hex' } : r) })}>
                    <option value="text">匹配文本</option><option value="hex">匹配 HEX</option>
                  </select>
                  <input style={{ flex: 1 }} placeholder="收到内容包含" value={rule.match} onChange={(e) => setEditing({ ...editing, autoReplies: editing.autoReplies.map((r, i) => i === idx ? { ...r, match: e.target.value } : r) })} />
                  <select value={rule.replyMode} onChange={(e) => setEditing({ ...editing, autoReplies: editing.autoReplies.map((r, i) => i === idx ? { ...r, replyMode: e.target.value as 'text' | 'hex' } : r) })}>
                    <option value="text">回复文本</option><option value="hex">回复 HEX</option>
                  </select>
                  <input style={{ flex: 1 }} placeholder="自动回复内容" value={rule.reply} onChange={(e) => setEditing({ ...editing, autoReplies: editing.autoReplies.map((r, i) => i === idx ? { ...r, reply: e.target.value } : r) })} />
                  <button type="button" className="icon-button" aria-label="删除应答规则" onClick={() => setEditing({ ...editing, autoReplies: editing.autoReplies.filter((_, i) => i !== idx) })}><Trash2 size={13} /></button>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {editingSpec && (
        <Modal title="定义二进制帧解码模板" closeLabel="关闭" close={() => setEditingSpec(null)} draft={editingSpec} busy={busy} feedback={error} wide
          footer={<footer><ModalCancel>取消</ModalCancel><MotionButton className="run-button" busy={busy} onClick={() => void saveSpec()}>保存模板</MotionButton></footer>}>
          <div className="ops-form-grid">
            <label className="ops-field full">模板名称<input value={editingSpec.name} onChange={(e) => setEditingSpec({ ...editingSpec, name: e.target.value })} placeholder="例如：自定义传感器上报帧" /></label>
            <label className="ops-field full">字段数组 JSON（支持 u8/i8/u16be/u16le/u32be/u32le/f32le/ascii/utf8/bytes/bits/crc16-modbus）
              <textarea rows={8} value={editingSpec.json} onChange={(e) => setEditingSpec({ ...editingSpec, json: e.target.value })} />
            </label>
          </div>
        </Modal>
      )}
    </section>
  );
}
