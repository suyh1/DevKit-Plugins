import '../../../tool-ui/Operations.css';
import {IncidentCompare} from './IncidentCompare';
import './review.css';
import { useWorkspaceDraft, type DraftSession } from '../../../sdk/workspace-draft';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, Camera, Download, MessageSquarePlus, RefreshCw, Save, ShieldAlert, Trash2 } from 'lucide-react';
import { useBeforeUnload, useConfirmation } from 'devkit:v1/Confirmation';
import { useDirectoryDetail } from 'devkit:v1/useDirectoryDetail';
import SegmentedControl from 'devkit:v1/SegmentedControl';
import { MotionButton } from 'devkit:v1/Motion';
import { Modal, ModalCancel } from 'devkit:v1/forms';
import Skeleton from 'devkit:v1/Skeleton';
import { saveText } from 'devkit:v1/files';
import { opsRequest } from 'devkit:v1/operations';
import { workspaceRestriction } from 'devkit:v1/related';
import { canWriteTo, type WorkspaceAccess } from '../../../sdk/contributions';

type SnapshotMeta = {
  id: string; title: string; severity: 'P1' | 'P2' | 'P3' | 'info'; project: string;
  capturedAt: string; capturedBy: string; eventCount?: number; serviceCount: number; monitorCount: number; portCount: number;
};
type TimelineEvent = { timeBasis?: string; id: string; at: string; alignedAt: string; shiftMs: number; source: string; level: string; message: string };
type SnapshotDetail = {
  id: string; title: string; severity: 'P1' | 'P2' | 'P3' | 'info'; project: string; rootCause: string;
  capturedAt: string; capturedBy: string;
  host: { hostname: string; platform: string; arch: string; node: string };
  clockOffsets: Record<string, number>;
  timeline: TimelineEvent[];
  annotations: { id: string; at: string; author: string; tag: string; text: string }[];
  coverage?: { ports?: number; incidents?: number; events?: number };
  sections: {
    services: { id: string; name: string; kind: string; running: boolean; pid: number }[];
    nginx: { id: string; name: string; running: boolean; mainConfig: string }[];
    monitors: { id: string; name: string; target: string; status: string; latencyMs: number | null }[];
    containers: { id: string; name: string; image: string; state: string; status: string }[];
    ports: { protocol: string; address: string; port: number; pid: number; process: string }[];
    envSets: { name: string; env: string; project: string; keys: { key: string; secret: boolean }[] }[];
    logSnippets: { source: string; text: string }[];
  };
};

type Review = { id: string; rootCause?: string; note: string; tag: string };
type IncidentDraft = {
  review: Review | null;
  capturing: { priorityService?: string; title: string; severity: SnapshotMeta['severity']; project: string } | null;
};

export default function IncidentBlackboxWorkspace({ active, canEdit = true, canCapture = true, draftSession, ...access }: WorkspaceAccess & {
  draftSession?: DraftSession;
  active: boolean; canEdit?: boolean; canCapture?: boolean;
}) {
  const canPublish = canEdit && canWriteTo(access, 'suyh1/documents/workspaces/knowledge');
  // A source grant can change independently of the snapshot workspace.
  // Discard old projections and request the current visible data from the service.
  const scope = JSON.stringify([workspaceRestriction('jar'),workspaceRestriction('jar','backend'),
    workspaceRestriction('monitor'),workspaceRestriction('containers'),access.workspaces?.containers]);
  const listVersion = useRef(0);
  const [items, setItems] = useState<SnapshotMeta[]>([]);
  const [listQuery, setListQuery] = useState('');
  const filtered = items.filter(item => (`${item.title} ${item.project} ${item.severity}`).toLowerCase().includes(listQuery.trim().toLowerCase()));
  const [restored] = useState(() => draftSession?.read<IncidentDraft>('incident-v1'));
  const [restoreDetail,showRestored]=useState(!!(canEdit&&restored?.review));
  const [review, setReview] = useState<Review | null>(canEdit ? restored?.review ?? null : null);
  const [selection, setSelectedId] = useState(review?.id || '');
  const selectedId = review?.id ?? selection;
  const [detail, setDetail] = useState<SnapshotDetail | null>(null);
  const [subTab, setSubTab] = useState<'timeline' | 'runtime' | 'logs' | 'compare'>('timeline');
  const [capturing, setCapturing] = useState<IncidentDraft['capturing']>(canCapture ? restored?.capturing ?? null : null);
  const noteText = review?.note ?? '';
  const noteTag = review?.tag ?? '线索';
  const rootCauseDraft = review?.rootCause ?? detail?.rootCause ?? '';
  function editReview(change: Partial<Review>) {
    if (!detail || !canEdit) return;
    setReview(previous => ({ id: detail.id, note: '', tag: '线索', ...previous, ...change }));
  }
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const directory = useDirectoryDetail('快照列表');
  const confirm = useConfirmation();
  const dirty = canEdit && !!review && (review.rootCause !== undefined || !!review.note.trim());
  useBeforeUnload(dirty);
  useWorkspaceDraft<IncidentDraft>(draftSession, 'incident-v1', dirty || capturing ? {
    resource: selectedId || 'new', data: { review, capturing },
    save: !capturing && detail && !busy ? async () => {
      if (review?.rootCause !== undefined && !await saveRootCause()) return false;
      return !noteText.trim() || !!await addAnnotation();
    } : undefined,
  } : null);
  useEffect(() => {
    if (!canEdit) setReview(null);
    if (!canCapture) setCapturing(null);
  }, [canEdit, canCapture]);
  const allowSwitch = () => !dirty || confirm({
    title: '放弃当前故障记录草稿？', detail: '当前快照有未保存的根因或批注。', confirm: '放弃并继续', cancel: '返回编辑',
  });

  const loadList = useCallback(async () => {
    const token = ++listVersion.current;
    setLoading(true);
    try {
      const res = await opsRequest<{ items: SnapshotMeta[] }>('incident-blackbox', 'get');
      if(token!==listVersion.current)return;
      setItems(res.items);
      setSelectedId((prev) => (prev && res.items.some((i) => i.id === prev) ? prev : res.items[0]?.id || ''));
      setError('');
    } catch (e) {
      if(token===listVersion.current){setItems([]);setError((e as Error).message)}
    }
    finally { if(token===listVersion.current)setLoading(false); }
  }, []);

  useLayoutEffect(() => {
    if(active)void loadList();
    return ()=>{++listVersion.current};
  }, [active, loadList,scope]);

  useLayoutEffect(() => {
    setDetail(null);
    if (!active||!selectedId) return;
    let mounted = true;
    void opsRequest<{ snapshot: SnapshotDetail }>('incident-blackbox', 'detail', { id: selectedId })
      .then((res) => { if (mounted) setDetail(res.snapshot); })
      .catch((e) => { if (mounted) setError((e as Error).message); });
    return () => { mounted = false; };
  }, [active,selectedId,scope]);

  async function runCapture() {
    if (!capturing) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await opsRequest<{ snapshot: SnapshotDetail; items: SnapshotMeta[] }>('incident-blackbox', 'capture', capturing);
      setItems(res.items);
      setSelectedId(res.snapshot.id);
      setDetail(res.snapshot);
      setReview(null);
      setCapturing(null);
      setNotice('故障现场黑匣子快照已冻结保存（敏感密钥已自动隔离，日志已脱敏）。');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function addAnnotation() {
    if (!detail || !noteText.trim()) return;
    setBusy(true); setError('');
    try {
      const res = await opsRequest<{ snapshot: SnapshotDetail }>('incident-blackbox', 'annotate', { id: detail.id, tag: noteTag, text: noteText });
      setDetail(res.snapshot);
      setReview(previous => previous?.rootCause !== undefined ? { ...previous, note: '' } : null);
      setNotice('时间线批注已写入。');
      return true;
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function saveRootCause() {
    if (!detail) return;
    setBusy(true); setError('');
    try {
      const res = await opsRequest<{ snapshot: SnapshotDetail; items: SnapshotMeta[] }>('incident-blackbox', 'update-meta', { id: detail.id, rootCause: rootCauseDraft });
      setDetail(res.snapshot);
      setItems(res.items);
      setReview(previous => previous?.note.trim() ? { ...previous, rootCause: undefined } : null);
      setNotice('根因结论已更新。');
      return true;
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function adjustOffset(source: string, shiftMs: number) {
    if (!detail) return;
    const id = detail.id;
    try {
      const res = await opsRequest<{ snapshot: SnapshotDetail }>('incident-blackbox', 'update-meta', { id, clockOffsets: { [source]: shiftMs } });
      setDetail(current => current?.id === id ? res.snapshot : current);
    } catch (e) { setError((e as Error).message); }
  }

  async function exportReport(action: 'export-markdown' | 'export-bundle') {
    if (!detail) return;
    setBusy(true); setError('');
    try {
      const res = await opsRequest<{ text: string; filename: string }>('incident-blackbox', action, { id: detail.id, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      setNotice(await saveText(res.text, res.filename));
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function pushToKnowledge() {
    if (!detail || !canPublish) return;
    if(!await confirm({title:'写入团队知识库？',detail:'将在“故障复盘”目录创建「故障复盘：'+detail.title+'」，包含当前可见的现场摘要、时间线和批注。',confirm:'创建文档'}))return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await opsRequest<{ title: string; folder: string }>('incident-blackbox', 'save-to-knowledge', { id: detail.id, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      setNotice(`已写入团队知识库 → ${result.folder} → ${result.title}`);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function removeSnapshot(meta: SnapshotMeta) {
    if (!await confirm({ title: `删除故障快照「${meta.title}」？`, detail: '删除后该现场快照、时间线与批注将不可恢复。', confirm: '删除快照', cancel: '取消' })) return;
    setBusy(true); setError('');
    try {
      const res = await opsRequest<{ items: SnapshotMeta[] }>('incident-blackbox', 'remove', { id: meta.id });
      setItems(res.items);
      setReview(null);
      setSelectedId(res.items[0]?.id || '');
      directory.returnToList();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  const timelineSources = detail ? [...new Set(detail.timeline.map((e) => e.source))] : [];

  return (
    <section data-plugin-panel="" className="ops-workspace">
      <header className="ops-header workspace-banner">
        <div className="ops-title-group">
          <span className="tool-icon"><ShieldAlert size={20} /></span>
          <div>
            <h1>故障快照与复盘</h1>
            <p>保存故障现场快照，按时间线协作复盘并导出报告。{canPublish && '也可以将报告写入团队知识库。'}</p>
          </div>
        </div>
        <div className="ops-header-actions">
          <button className="secondary-button" onClick={() => void loadList()} disabled={busy}><RefreshCw size={14} />刷新</button>
          {canCapture && (
            <MotionButton className="run-button" onClick={async () => {
              if (!await allowSwitch()) return;
              setCapturing({ title: `故障现场 ${new Date().toLocaleString('zh-CN', { hour12: false })}`, severity: 'P2', project: '' });
            }}>
              <Camera size={14} />一键抓取现场快照
            </MotionButton>
          )}
        </div>
      </header>

      {error && <div className="ops-banner-note" data-tone="error" role="alert">{error}</div>}
      {notice && <div className="ops-banner-note" role="status">{notice}</div>}

      <div className="ops-split incident-review" {...directory.split} data-review={restoreDetail||undefined}>
        <aside className="ops-card">
          <label className="ops-field">筛选故障快照<input value={listQuery} onChange={event => setListQuery(event.target.value)} /></label>
          {loading ? <Skeleton kind="list" label="读取故障快照列表" /> : filtered.length ? (
            <div className="ops-list">
              {filtered.map((item) => (
                <button key={item.id} className="ops-list-item" disabled={busy} aria-current={item.id === selectedId} onClick={async (event) => {
                  const button = event.currentTarget;
                  if (item.id !== selectedId && !await allowSwitch()) return;
                  if (item.id !== selectedId) setReview(null);
                  showRestored(false);
                  const root=button.closest('.incident-review'); directory.open(button); setSelectedId(item.id);
                  requestAnimationFrame(()=>root?.querySelector<HTMLButtonElement>('.ops-directory-back')?.focus());
                }}>
                  <div className="ops-list-item-head">
                    <strong>{item.title}</strong>
                    <span className="ops-badge" data-tone={item.severity === 'P1' ? 'danger' : item.severity === 'P2' ? 'warn' : 'accent'}>{item.severity}</span>
                  </div>
                  <small>{new Date(item.capturedAt).toLocaleString('zh-CN', { hour12: false })}{item.eventCount !== undefined && ` · ${item.eventCount} 事件`} · {item.portCount} 端口</small>
                </button>
              ))}
            </div>
          ) : <div className="ops-empty">{listQuery.trim()?<button className="secondary-button" onClick={()=>setListQuery('')}>没有匹配结果，清除筛选</button>:canCapture?'暂无故障快照，可选择「一键抓取现场快照」。':'暂无可见的故障快照。'}</div>}
        </aside>

        <div className="ops-card">
          {restoreDetail?<button className="secondary-button" onClick={()=>{showRestored(false);directory.returnToList()}}>返回快照列表</button>:directory.back}
          {review && dirty && !loading && !items.some(item => item.id === review.id) && (
            <div role="alert" className="ops-banner-note">
              对应快照已不可用，请复制保留的根因与批注后再切换快照。
              <textarea readOnly value={[review.rootCause, review.note].filter(Boolean).join('\n')} />
            </div>
          )}
          {!detail ? <div className="ops-empty">选择一份故障快照查看统一时间线与现场状态。</div> : (
            <>
              <div className="ops-toolbar">
                <div>
                  <strong>{detail.title}</strong>{' '}
                  <span className="ops-badge" data-tone={detail.severity === 'P1' ? 'danger' : 'warn'}>{detail.severity}</span>{' '}
                  <span className="ops-badge">{detail.host.hostname} ({detail.host.platform}/{detail.host.arch})</span>
                </div>
                <div className="ops-row-actions">
                  <button className="secondary-button" disabled={busy} onClick={() => void exportReport('export-markdown')}><Download size={13} />导出复盘 MD</button>
                  <button className="secondary-button" disabled={busy} onClick={() => void exportReport('export-bundle')}><Download size={13} />导出离线包</button>
                  {canPublish && <button className="secondary-button" disabled={busy} onClick={() => void pushToKnowledge()}><BookOpen size={13} />写入知识库</button>}
                  {canEdit && items.some(item => item.id === detail.id) && <button className="text-button" disabled={busy} onClick={() => void removeSnapshot(items.find((i) => i.id === detail.id)!)}><Trash2 size={13} />删除</button>}
                </div>
              </div>

              <div className="ops-row-actions">
                <input style={{ flex: 1 }} readOnly={!canEdit} placeholder="记录初步根因与止血结论…" value={rootCauseDraft} disabled={busy} onChange={(e) => editReview({ rootCause: e.target.value === detail.rootCause ? undefined : e.target.value })} />
                {canEdit && <button className="secondary-button" disabled={busy} onClick={() => void saveRootCause()}><Save size={13} />保存根因</button>}
              </div>

              <SegmentedControl label="快照详情视图" value={subTab}
                options={[
                  { value: 'timeline', label: `统一时间线 (${detail.timeline.length})` },
                  { value: 'compare', label:'快照对照' },
                  { value: 'runtime', label: `现场状态 (${detail.sections.services.length}服务/${detail.sections.ports.length}端口)` },
                  { value: 'logs', label: `脱敏日志与配置键 (${detail.sections.logSnippets.length})` },
                ]}
                onChange={(v) => setSubTab(v as 'timeline' | 'runtime' | 'logs' | 'compare')} />
              {active && subTab==='compare' && <IncidentCompare key={detail.id} items={items} id={detail.id} refreshing={loading}/>}

              {subTab === 'timeline' && (
                <>
                  {detail.coverage?.events && detail.coverage.events > 300 ? <p>原始事件共 {detail.coverage.events} 条，留存前 300 条。报告包含当前可见的完整时间线。</p> : null}
                  {(detail.coverage?.incidents || 0) > 25 && <p>监控故障共 {detail.coverage?.incidents} 起，收录最近 25 起。</p>}
                  {canEdit && timelineSources.length > 0 && (
                    <details>
                      <summary>多源时钟偏移校准（毫秒，用于对齐跨主机时间差）</summary>
                      <div className="ops-form-grid" style={{ marginTop: 8 }}>
                        {timelineSources.map((src) => (
                          <label key={src} className="ops-field">{src} 偏移 (ms)
                            <input key={detail.id} type="number" step="1" min={-86400000} max={86400000} defaultValue={detail.clockOffsets[src] || 0} onBlur={e => {
                              if (!e.currentTarget.validity.valid) {
                                setError('时钟偏移须为 ±86,400,000 毫秒以内的整数。');
                                return;
                              }
                              const value = e.currentTarget.valueAsNumber || 0;
                              if (value !== (detail.clockOffsets[src] || 0)) void adjustOffset(src, value);
                            }} />
                          </label>
                        ))}
                      </div>
                    </details>
                  )}
                  <div className="ops-table-wrap incident-timeline">
                    <table className="ops-table">
                      <thead><tr><th>校准时间</th><th>来源</th><th>级别</th><th>事件明细</th></tr></thead>
                      <tbody>
                        {detail.timeline.map((ev) => (
                          <tr key={ev.id}>
                            <td><small>{ev.timeBasis === 'capture' && '采集于 '}{new Date(ev.alignedAt).toLocaleTimeString('zh-CN', { hour12: false })}{ev.shiftMs ? ` (${ev.shiftMs > 0 ? '+' : ''}${ev.shiftMs}ms)` : ''}</small></td>
                            <td><span className="ops-badge">{ev.source}</span></td>
                            <td><span className="ops-badge" data-tone={ev.level === 'error' ? 'danger' : ev.level === 'warn' ? 'warn' : undefined}>{ev.level}</span></td>
                            <td>{ev.message.length>64?<details><summary>查看事件 · {ev.message.slice(0,28)}…</summary><pre className="ops-pre">{ev.message}</pre></details>:ev.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {canEdit && (
                    <div className="ops-row-actions">
                      <select value={noteTag} disabled={busy} onChange={(e) => editReview({ tag: e.target.value })}>
                        <option value="线索">线索</option><option value="根因">根因</option><option value="止血">止血</option><option value="待跟进">待跟进</option>
                      </select>
                      <input style={{ flex: 1 }} placeholder="向时间线追加协作排查批注…" value={noteText} disabled={busy} onChange={(e) => editReview({ note: e.target.value })} />
                      <MotionButton className="run-button" busy={busy} disabled={!noteText.trim()} onClick={() => void addAnnotation()}><MessageSquarePlus size={14} />追加批注</MotionButton>
                    </div>
                  )}
                </>
              )}

              {subTab === 'runtime' && (
                <div className="ops-list">
                  {(detail.coverage?.ports || 0) > 120 && <p>现场端口共 {detail.coverage?.ports} 项，收录前 120 项。</p>}
                  <details open><summary>应用服务 ({detail.sections.services.length})</summary>
                    <pre className="ops-pre">{detail.sections.services.length ? detail.sections.services.map((s) => `${s.name} [${s.kind}] ${s.running ? `运行中 PID=${s.pid}` : '未运行'}`).join('\n') : '无已登记服务'}</pre>
                  </details>
                  <details open><summary>监控状态 ({detail.sections.monitors.length})</summary>
                    <pre className="ops-pre">{detail.sections.monitors.length ? detail.sections.monitors.map((m) => `${m.name} (${m.target}) -> ${m.status}${m.latencyMs != null ? ` ${m.latencyMs}ms` : ''}`).join('\n') : '无监控项'}</pre>
                  </details>
                  <details><summary>容器快照 ({detail.sections.containers.length})</summary>
                    <pre className="ops-pre">{detail.sections.containers.length ? detail.sections.containers.map((c) => `${c.name} (${c.image}) · ${c.status || c.state}`).join('\n') : '无容器数据'}</pre>
                  </details>
                  <details><summary>本机监听端口 ({detail.sections.ports.length})</summary>
                    <pre className="ops-pre">{detail.sections.ports.map((p) => `${p.protocol} ${p.address}:${p.port}  PID=${p.pid}  ${p.process}`).join('\n') || '无'}</pre>
                  </details>
                </div>
              )}

              {subTab === 'logs' && (
                <div className="ops-list">
                  <p>已采集 {detail.sections.logSnippets.length} 份脱敏日志，现场共 {detail.sections.services.length} 个可见服务。每份最多读取末尾 60 行。</p>
                  {detail.sections.logSnippets.map((snip, idx) => (
                    <details key={idx} open><summary>{snip.source}（已脱敏）</summary><pre className="ops-pre">{snip.text}</pre></details>
                  ))}
                  <details open><summary>环境配置键摘要（绝不包含明文密钥 · {detail.sections.envSets.length} 套）</summary>
                    <pre className="ops-pre">{detail.sections.envSets.map((s) => `[${s.env}] ${s.name}: ${s.keys.map((k) => k.key + (k.secret ? '(密钥)' : '')).join(', ')}`).join('\n') || '无配置集'}</pre>
                  </details>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {capturing && (
        <Modal title="抓取故障现场黑匣子快照" closeLabel="关闭" close={() => setCapturing(null)} draft={capturing} busy={busy} feedback={error}
          footer={<footer><ModalCancel>取消</ModalCancel><MotionButton className="run-button" busy={busy} onClick={() => void runCapture()}>立即采集现场</MotionButton></footer>}>
          <div className="ops-form-grid">
            <label className="ops-field full">故障标题<input value={capturing.title} onChange={(e) => setCapturing({ ...capturing, title: e.target.value })} /></label>
            <label className="ops-field">严重级别
              <select value={capturing.severity} onChange={(e) => setCapturing({ ...capturing, severity: e.target.value as SnapshotMeta['severity'] })}>
                <option value="P1">P1（严重故障）</option><option value="P2">P2（主要异常）</option><option value="P3">P3（一般排查）</option><option value="info">日常巡检快照</option>
              </select>
            </label>
            <label className="ops-field full">优先采集日志的服务名称（可选）<input value={capturing.priorityService ?? ''} onChange={e => setCapturing({ ...capturing, priorityService: e.target.value })} placeholder="完整服务名，最多采集 4 个服务的日志" /></label>
            <label className="ops-field">关联项目<input value={capturing.project} onChange={(e) => setCapturing({ ...capturing, project: e.target.value })} placeholder="可选" /></label>
          </div>
        </Modal>
      )}
    </section>
  );
}
