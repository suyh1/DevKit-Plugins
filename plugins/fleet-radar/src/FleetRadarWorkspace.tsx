import '../../../tool-ui/Operations.css';
import './surface.css';
import { useWorkspaceDraft, type DraftSession } from '../../../sdk/workspace-draft';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Download, Plus, Radar, RefreshCw, ScanSearch, Trash2, Upload } from 'lucide-react';
import { useConfirmation } from 'devkit:v1/Confirmation';
import { useDirectoryDetail } from 'devkit:v1/useDirectoryDetail';
import { MotionButton } from 'devkit:v1/Motion';
import { Modal, ModalCancel } from 'devkit:v1/forms';
import Skeleton from 'devkit:v1/Skeleton';
import { saveText } from 'devkit:v1/files';
import { csv } from 'devkit:v1/csv';
import { opsRequest } from 'devkit:v1/operations';
import { parseBaseline } from './baseline';

type AvailableHost = { id: string; name: string; address: string; kind: 'local' | 'ssh' };
type RadarProfile = { id: string; name: string; hostIds: string[]; referenceHostId: string; envKeys: string[]; watchDir: string; updatedAt: string };
type DriftRow = { key: string; label: string; category: string; status: 'match' | 'drift' | 'missing' | 'warn'; values: Record<string, string>; reasons?: Record<string, string> };
type RadarScan = {
  id: string; profileId: string; profileName: string; scannedAt: string;
  hosts: { id: string; name: string; address: string; reachable: boolean; error: string }[];
  matrix: { referenceId: string; rows: DriftRow[]; driftCount: number };
};
type ScanSummary = Pick<RadarScan,'id'|'profileId'|'profileName'|'scannedAt'> & { summary:true; matrix:{driftCount:number} };
type HistoryItem = RadarScan | ScanSummary;

function readableItem(scan: HistoryItem) {
  if (!scan || typeof scan !== 'object') return false;
  if (!('summary' in scan)) return readableScan(scan);
  return scan.summary === true && [scan.id, scan.profileId, scan.profileName, scan.scannedAt].every(value => typeof value === 'string')
    && Number.isInteger(scan.matrix?.driftCount);
}

const statusLabel: Record<DriftRow['status'], { text: string; tone?: string }> = {
  match: { text: '一致', tone: 'ok' },
  drift: { text: '漂移', tone: 'warn' },
  missing: { text: '缺失', tone: 'danger' },
  warn: { text: '告警', tone: 'danger' },
};

// Old hosts can still return a persisted matrix containing objects. Keep the
// rest of the panel usable until the host can quarantine the broken records.
function readableScan(scan: RadarScan) {
  const text = (value: unknown) => typeof value === 'string';
  const cells = (values: Record<string, string>) => values && typeof values === 'object' && Object.values(values).every(text);
  return scan && text(scan.id) && text(scan.profileName) && text(scan.scannedAt)
    && Array.isArray(scan.hosts) && scan.hosts.every(host => host && [host.id, host.name, host.address, host.error].every(text))
    && Number.isInteger(scan.matrix?.driftCount) && Array.isArray(scan.matrix?.rows)
    && scan.matrix.rows.every(row => row && [row.key, row.label, row.category, row.status].every(text)
      && Object.hasOwn(statusLabel, row.status) && cells(row.values) && (!row.reasons || cells(row.reasons)));
}

type RadarDraft = {
  editing: { id?: string; updatedAt?: string; name: string; hostIds: string[]; referenceHostId: string; envKeysText: string; watchDir: string } | null;
  showImport: { id: string; updatedAt: string } | null;
  importBaselineText: string;
};

export default function FleetRadarWorkspace({ active, canEdit = true, canScan = true, draftSession }: {
  draftSession?: DraftSession;
  active: boolean; canEdit?: boolean; canScan?: boolean;
}) {
  const [profiles, setProfiles] = useState<RadarProfile[]>([]);
  const [scans, setScans] = useState<HistoryItem[]>([]);
  const [summary, setSummary] = useState(false);
  const [detail, setDetail] = useState<RadarScan>();
  const [detailError, setDetailError] = useState('');
  const [invalidScanCount, setInvalidScanCount] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);
  const [availableHosts, setAvailableHosts] = useState<AvailableHost[]>([]);
  const [selection, setSelection] = useState<Pick<RadarProfile, 'id' | 'updatedAt'>>();
  const [activeScanId, setActiveScanId] = useState('');
  const [onlyDrift, setOnlyDrift] = useState(false);
  const [restored] = useState(() => draftSession?.read<RadarDraft>('radar-v1'));
  const [editing, setEditing] = useState<RadarDraft['editing']>(canEdit ? restored?.editing ?? null : null);
  const [importBaselineText, setImportBaselineText] = useState(canScan ? restored?.importBaselineText ?? '' : '');
  const [showImport, setShowImport] = useState<RadarDraft['showImport']>(canScan ? restored?.showImport ?? null : null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useWorkspaceDraft<RadarDraft>(draftSession, 'radar-v1', (canEdit && editing) || (canScan && showImport) ? {
    resource: editing?.id || showImport?.id || 'new',
    data: { editing, showImport, importBaselineText },
    save: editing && canEdit ? saveProfile : undefined,
  } : null);
  useEffect(() => {
    if (!canEdit) setEditing(null);
    if (!canScan) { setShowImport(null); setImportBaselineText(''); }
  }, [canEdit, canScan]);
  const directory = useDirectoryDetail('巡检方案');
  const confirm = useConfirmation();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await opsRequest<{ profiles: RadarProfile[]; summary?: boolean; scans: HistoryItem[]; availableHosts: AvailableHost[]; invalidScanCount?: number }>('fleet-radar', 'get',{view:'summary'});
      setProfiles(data.profiles);
      setSummary(data.summary === true);
      setDetail(undefined);
      const readable = data.scans.filter(readableItem);
      setScans(readable);
      setSkippedCount(data.scans.length - readable.length);
      setInvalidScanCount(data.invalidScanCount ?? 0);
      setAvailableHosts(data.availableHosts);
      setSelection(prev => prev ?? data.profiles[0]);
      setActiveScanId(prev => prev || readable[0]?.id || '');
      setError('');
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { if (active) void load(); }, [active, load]);

  async function removeInvalidScans() {
    if (!await confirm({
      title: '移除格式异常的扫描记录？',
      detail: `将永久删除 ${invalidScanCount} 条无法读取的记录，正常扫描记录及巡检方案会保留。`,
      confirm: '移除异常记录', cancel: '取消',
    })) return;
    setBusy(true); setError('');
    try {
      const result = await opsRequest<{ invalidScanCount: number }>('fleet-radar', 'remove-invalid-scans', { count: invalidScanCount });
      setInvalidScanCount(result.invalidScanCount);
      setNotice('已移除异常扫描记录。');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function saveProfile() {
    if (!editing || busy || !canEdit) return false;
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await opsRequest<{ id: string; profiles: RadarProfile[]; availableHosts: AvailableHost[] }>('fleet-radar', 'save-profile', {
        ...(summary && { view:'summary' }),
        id: editing.id, updatedAt: editing.updatedAt,
        name: editing.name,
        hostIds: editing.hostIds.length ? editing.hostIds : ['local'],
        referenceHostId: editing.referenceHostId || editing.hostIds[0] || 'local',
        envKeys: editing.envKeysText,
        watchDir: editing.watchDir,
      });
      setProfiles(res.profiles);
      setAvailableHosts(res.availableHosts);
      setSelection(res.profiles.find(p => p.id === (res.id ?? editing.id)) ?? res.profiles[0]);
      setEditing(null);
      setNotice('巡检方案已保存。');
      return true;
    } catch (e) { setError((e as Error).message); return false; }
    finally { setBusy(false); }
  }

  async function removeProfile(profile: RadarProfile) {
    if (!await confirm({ title: `移除巡检方案「${profile.name}」？`, detail: '将移除该方案配置，已保存的历史扫描矩阵保留。', confirm: '移除方案', cancel: '取消' })) return;
    setBusy(true); setError('');
    try {
      const res = await opsRequest<{ profiles: RadarProfile[] }>('fleet-radar', 'remove-profile', { id: profile.id, updatedAt: profile.updatedAt, ...(summary && { view:'summary' }) });
      setProfiles(res.profiles);
      setSelection(res.profiles[0]);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function runScan(externalBaseline?: unknown) {
    const target = showImport ?? currentProfile;
    if (!target || !canScan) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await opsRequest<{ scan: RadarScan; scans: HistoryItem[]; availableHosts: AvailableHost[] }>('fleet-radar', 'scan', {
        ...(summary && { view:'summary' }),
        id: target.id, updatedAt: target.updatedAt,
        ...(externalBaseline ? { externalBaseline } : {}),
      });
      if (res.scan.profileId !== target.id || !readableScan(res.scan)) throw Error('主机返回的巡检结果不匹配，请刷新或更新主机后重试。');
      setScans(res.scans.filter(readableItem));
      setDetail(res.scan);
      setAvailableHosts(res.availableHosts);
      setActiveScanId(res.scan.id);
      setShowImport(null);
      setImportBaselineText('');
      setNotice(`采集完成：${res.scan.hosts.length} 台主机，发现 ${res.scan.matrix.driftCount} 项漂移/告警。`);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function exportBaseline() {
    if (!currentProfile || !canScan) return;
    setBusy(true); setError('');
    try {
      const res = await opsRequest<{ text: string; filename: string }>('fleet-radar', 'export-baseline', { id: currentProfile.id, updatedAt: currentProfile.updatedAt, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      setNotice(await saveText(res.text, res.filename));
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function exportReport(format: 'md' | 'csv') {
    if (!currentScan) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await opsRequest<{ id: string; text: string; filename: string; scan?: RadarScan }>('fleet-radar', 'export-report', {
        id: currentScan.id, format, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      if (res.id !== currentScan.id || (format === 'csv' && res.scan?.id !== currentScan.id)) throw Error('无法核对所选历史扫描，请刷新或更新主机后重试。');
      setNotice(await saveText(res.scan ? matrixCsv(res.scan) : res.text, res.filename));
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  function matrixCsv(scan: RadarScan) {
    const safeCell = (value: unknown) => {
      const text = String(value ?? '');
      return /^\s*[=+\-@]/.test(text) && !/^[+-]?\d+(?:\.\d+)?(?:\s?ms)?$/.test(text) ? "'" + text : text;
    };
    const rows = [
      ['检查维度', '分类', '状态', ...scan.hosts.map(host => host.name)],
      ...scan.matrix.rows.map(row => [row.label, row.category, statusLabel[row.status]?.text ?? '需检查', ...scan.hosts.map(host => {
        const reason = row.reasons?.[host.id];
        return (row.values[host.id] ?? '') + (reason ? `（${reason}）` : '');
      })]),
    ];
    return csv(rows.map(row => row.map(safeCell)));
  }

  const currentProfile = profiles.find(p => p.id === selection?.id && p.updatedAt === selection.updatedAt);
  const [listQuery, setListQuery] = useState('');
  const filtered = profiles.filter(p => (p.name).toLowerCase().includes(listQuery.trim().toLowerCase()));
  const selected = scans.find((s) => s.id === activeScanId);
  const showMatrix = active && directory.split?.['data-detail-open'] !== false;
  const currentScan = selected && ('summary' in selected ? detail?.id === selected.id ? detail : undefined : selected);
  useEffect(() => {
    setDetailError('');
    if (!showMatrix || loading || !selected || currentScan) return;
    let live = true;
    void opsRequest<{scan: RadarScan}>('fleet-radar','get',{view:'detail', id:selected.id}).then(({scan})=>{
      if (!live) return;
      if (scan?.id !== selected.id || !readableScan(scan)) throw Error('未能核对所选扫描，请刷新后重试。');
      setDetail(scan);
    }).catch(error=>{ if (live) setDetailError(error.message); });
    return () => { live = false; };
  },[showMatrix, loading, selected, currentScan]);
  const visibleRows = useMemo(() => currentScan ? currentScan.matrix.rows.filter(r => !onlyDrift || r.status !== 'match') : [], [currentScan, onlyDrift]);
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const surface = useRef<HTMLElement>(null);
  const [narrow,setNarrow] = useState(false);
  const [page,setPage] = useState(0);
  const pageCount = Math.ceil(visibleRows.length / 64);
  const pageRows = visibleRows.slice(page * 64, (page + 1) * 64);
  useLayoutEffect(() => {
    const node = surface.current;
    if (!node || !showMatrix) return;
    const measure = (width:number) => { if (width > 0) setNarrow(width <= 740); };
    measure(node.clientWidth);
    const observer = new ResizeObserver(([entry]) => measure(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, [showMatrix]);
  useLayoutEffect(() => { setOpened(new Set()); setPage(0); },[activeScanId, onlyDrift]);

  return (
    <section ref={surface} data-plugin-panel="" className="ops-workspace radar-surface">
      <header className="ops-header workspace-banner">
        <div className="ops-title-group">
          <span className="tool-icon"><Radar size={20} /></span>
          <div>
            <h1>多机环境基线比对</h1>
            <p>并发采集本机、SSH 主机或离线导入的环境基线指纹，横向矩阵标红 OS/glibc/运行时/时钟偏移/文件哈希漂移。</p>
          </div>
        </div>
        <div className="ops-header-actions">
          <button className="secondary-button" onClick={() => void load()} disabled={busy}><RefreshCw size={14} />刷新</button>
          {canScan && <button className="secondary-button" onClick={() => void exportBaseline()} disabled={busy || !currentProfile}><Download size={14} />导出本机基线</button>}
          {canScan && <button className="secondary-button" onClick={() => currentProfile && setShowImport({ id: currentProfile.id, updatedAt: currentProfile.updatedAt })} disabled={busy || !currentProfile}><Upload size={14} />导入离线基线对比</button>}
          {canEdit && (
            <MotionButton className="run-button" onClick={() => setEditing({
              name: '', hostIds: ['local'], referenceHostId: 'local', envKeysText: 'NODE_ENV, JAVA_HOME', watchDir: '',
            })}><Plus size={14} />新建方案</MotionButton>
          )}
        </div>
      </header>

      {error && <div className="ops-banner-note" data-tone="error" role="alert">{error}</div>}
      {skippedCount > 0 && <div className="ops-banner-note" role="status">已跳过 {skippedCount} 条格式异常的扫描记录，请更新主机后清理。</div>}
      {invalidScanCount > 0 && <div className="ops-banner-note" role="status">
        已跳过 {invalidScanCount} 条格式异常的扫描记录。
        {canEdit && <button className="text-button" disabled={busy} onClick={() => void removeInvalidScans()}>移除异常记录</button>}
      </div>}
      {notice && <div className="ops-banner-note" role="status">{notice}</div>}

      <div className="ops-split" {...directory.split}>
        <aside className="ops-card">
          {!!scans.length&&<button className="secondary-button" onClick={e=>directory.open(e.currentTarget)}>打开历史矩阵 · {scans.length}</button>}
          <label className="ops-field">筛选巡检方案<input value={listQuery} onChange={event => setListQuery(event.target.value)} /></label>
          {loading ? <Skeleton kind="list" label="读取巡检方案" /> : filtered.length ? (
            <div className="ops-list">
              {filtered.map((p) => (
                <button key={p.id} className="ops-list-item" aria-current={p.id === currentProfile?.id} disabled={busy} onClick={(e) => { directory.open(e.currentTarget);setActiveScanId(scans.find(s=>s.profileId===p.id)?.id??''); setSelection(p); setError(''); }}>
                  <div className="ops-list-item-head">
                    <strong>{p.name}</strong>
                    <span className="ops-badge">{p.hostIds.length} 台主机</span>
                  </div>
                  <small>关注环境变量：{p.envKeys.join(', ') || '无'}{p.watchDir ? ` · 目录 ${p.watchDir}` : ''}</small>
                </button>
              ))}
            </div>
          ) : <div className="ops-empty">暂无巡检方案。</div>}
        </aside>

        <div className="ops-card">
          {directory.back}
          {selection && !currentProfile && <div className="ops-empty" role="status">原巡检方案已移除或变更，请在列表中重新选择。</div>}
          {currentProfile && (
            <div className="ops-toolbar">
              <div>
                <strong>{currentProfile.name}</strong>{' '}
                <span className="ops-badge">{currentProfile.hostIds.length} 目标主机</span>
              </div>
              <div className="ops-row-actions">
                {canScan && <MotionButton className="run-button" busy={busy} onClick={() => void runScan()}><ScanSearch size={14} />一键采集对比</MotionButton>}
                {canEdit && (
                  <button className="secondary-button" onClick={() => setEditing({
                    id: currentProfile.id, updatedAt: currentProfile.updatedAt, name: currentProfile.name, hostIds: [...currentProfile.hostIds],
                    referenceHostId: currentProfile.referenceHostId, envKeysText: currentProfile.envKeys.join(', '), watchDir: currentProfile.watchDir,
                  })}>编辑方案</button>
                )}
                {canEdit && profiles.length > 1 && <button className="text-button" onClick={() => void removeProfile(currentProfile)}><Trash2 size={14} />移除</button>}
              </div>
            </div>
          )}

          {!scans.length ? <div className="ops-empty">{canScan?'采集主机状态或导入离线基线后，即可查看对比结果。':'尚无可查看的历史扫描。'}</div> : (
            <>
              <div className="ops-toolbar">
                <div className="ops-row-actions">
                  <select aria-label="选择历史扫描" value={selected?.id ?? ''} disabled={busy} onChange={(e) => setActiveScanId(e.target.value)}>
                    {!selected && <option value="" disabled>{activeScanId?'原扫描已过期，请重新选择':'当前方案暂无扫描，可选择其他历史记录'}</option>}
                    {scans.map((s) => (
                      <option key={s.id} value={s.id}>{new Date(s.scannedAt).toLocaleString('zh-CN', { hour12: false })} · {s.profileName} ({s.matrix.driftCount} 项漂移)</option>
                    ))}
                  </select>
                  <label className="ops-check-row"><input type="checkbox" className="form-check" checked={onlyDrift} onChange={(e) => setOnlyDrift(e.target.checked)} /><span>仅显示漂移/告警项 ({selected?.matrix.driftCount ?? 0})</span></label>
                </div>
                <div className="ops-row-actions">
                  <button className="secondary-button" disabled={busy || !currentScan} onClick={() => void exportReport('md')}><Download size={13} />导出验收报告 MD</button>
                  <button className="secondary-button" disabled={busy || !currentScan} onClick={() => void exportReport('csv')}><Download size={13} />导出完整矩阵 CSV</button>
                </div>
              </div>

              {showMatrix && selected && !currentScan && (detailError
                ? <div role="alert">{detailError} <button className="text-button" onClick={()=>void load()}>刷新重试</button></div>
                : <Skeleton kind="list" label="读取巡检矩阵" />)}
              {currentScan&&!visibleRows.length&&<p role="status">{onlyDrift?'没有漂移或告警项。':'本次扫描没有检查数据。'}</p>}
              {showMatrix && pageCount>1 && <div className="ops-row-actions">
                <button className="secondary-button" disabled={!page} onClick={()=>setPage(page-1)}>上一页</button>
                <span role="status">第 {page+1} / {pageCount} 页 · 共 {visibleRows.length} 项</span>
                <button className="secondary-button" disabled={page+1>=pageCount} onClick={()=>setPage(page+1)}>下一页</button>
              </div>}
              {showMatrix && narrow && currentScan&&<div className="ops-list radar-dimensions" key={currentScan.id+':'+page}>
                {pageRows.map(row=><details key={row.key} open={opened.has(row.key)} className="ops-list-item" onToggle={event => {
                    const expanded = event.currentTarget.open;
                    setOpened(old => { const copy = new Set(old); if (expanded) copy.add(row.key); else copy.delete(row.key); return copy; });
                  }}>
                  <summary>{row.label} · {statusLabel[row.status].text}</summary>
                  {opened.has(row.key) && currentScan.hosts.map(h=><p key={h.id}>
                    <b>{h.name}{h.id===currentScan.matrix.referenceId?' · 基准':''}</b><br/>
                    {!h.reachable?'不可达 · '+(h.error||'无返回'):row.values[h.id]??'缺少数据'} {row.reasons?.[h.id]}
                  </p>)}
                </details>)}
              </div>}
              {showMatrix && !narrow && currentScan && <div className="ops-table-wrap radar-matrix" key={currentScan.id+':'+page}>
                <table className="ops-table">
                  <thead>
                    <tr>
                      <th>检查维度</th>
                      <th>状态</th>
                      {currentScan.hosts.map((h) => (
                        <th key={h.id} data-reference={h.id === currentScan.matrix.referenceId}>
                          {h.name}{h.id === currentScan.matrix.referenceId ? ' (基准)' : ''}
                          <div><small style={{ color: 'var(--muted)' }}>{h.address}</small></div>
                          {!h.reachable && <details><summary>不可达</summary><small>{h.error || '目标主机未返回状态'}</small></details>}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((row) => {
                      const st = statusLabel[row.status];
                      return (
                        <tr key={row.key}>
                          <td><strong>{row.label}</strong><div><small style={{ color: 'var(--muted)' }}>{row.category}</small></div></td>
                          <td><span className="ops-badge" data-tone={st.tone}>{st.text}</span></td>
                          {currentScan.hosts.map((h) => (
                            <td key={h.id}>
                              <code>{row.values[h.id] ?? '-'}</code>
                              {row.reasons?.[h.id] && <div><small>{row.reasons[h.id]}</small></div>}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>}
            </>
          )}
        </div>
      </div>

      {canEdit && editing && (
        <Modal title={editing.id ? '编辑环境漂移巡检方案' : '新建巡检方案'} closeLabel="关闭" close={() => setEditing(null)} draft={editing} busy={busy} feedback={error} wide
          footer={<footer><ModalCancel>取消</ModalCancel><MotionButton className="run-button" busy={busy} onClick={() => void saveProfile()}>保存方案</MotionButton></footer>}>
          <div className="ops-form-grid">
            <label className="ops-field full">方案名称<input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="例如：测试机 vs 麒麟 ARM64 交付验收" /></label>
            <div className="ops-field full">
              <span>选择参与对比的主机（支持本机 + 已保存的 SSH 主机）</span>
              <div className="ops-list" style={{ maxHeight: 160 }}>
                {availableHosts.map((h) => (
                  <label key={h.id} className="ops-check-row">
                    <input type="checkbox" className="form-check" checked={editing.hostIds.includes(h.id)} onChange={(e) => {
                      const next = e.target.checked ? [...editing.hostIds, h.id] : editing.hostIds.filter((id) => id !== h.id);
                      setEditing({ ...editing, hostIds: next.length ? next : ['local'] });
                    }} />
                    <span>{h.name} <code>{h.address}</code></span>
                  </label>
                ))}
              </div>
            </div>
            <label className="ops-field full">基准主机<select value={editing.hostIds.includes(editing.referenceHostId) ? editing.referenceHostId : editing.hostIds[0]} onChange={event => setEditing({ ...editing, referenceHostId: event.target.value })}>
              {availableHosts.filter(host => editing.hostIds.includes(host.id)).map(host => <option key={host.id} value={host.id}>{host.name}</option>)}
            </select></label>
            <label className="ops-field full">关注环境变量键（逗号分隔，只计算哈希指纹，绝不保存明文）
              <input value={editing.envKeysText} onChange={(e) => setEditing({ ...editing, envKeysText: e.target.value })} placeholder="NODE_ENV, JAVA_HOME, SPRING_PROFILES_ACTIVE" />
            </label>
            <label className="ops-field full">关注目录（可选，计算目录内文件 SHA-256 指纹）
              <input value={editing.watchDir} onChange={(e) => setEditing({ ...editing, watchDir: e.target.value })} placeholder="例如：/srv/app/config 或 D:\app\conf" />
            </label>
          </div>
        </Modal>
      )}

      {canScan && showImport && (
        <Modal title="导入离线主机基线 JSON 横向对比" closeLabel="关闭" close={() => { setShowImport(null); setImportBaselineText(''); }} draft={importBaselineText} busy={busy} feedback={error} wide
          footer={<footer><ModalCancel>取消</ModalCancel><MotionButton className="run-button" busy={busy} disabled={!importBaselineText.trim()} onClick={() => {
            try { void runScan(parseBaseline(importBaselineText)); }
            catch (e) { setError((e as Error).message); }
          }}>开始离线对比</MotionButton></footer>}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>在目标离线机器上点击「导出本机基线」获得 JSON 后，粘贴到下方即可与本机直接生成漂移矩阵。</p>
          <label className="ops-field">选择基线 JSON 文件<input type="file" accept=".json,application/json" onChange={async event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            if (file.size > 2 * 1024 * 1024) { setError('基线文件不得超过 2 MiB。'); return; }
            try { setImportBaselineText(await file.text()); setError(''); }
            catch { setError('无法读取选择的基线文件。'); }
          }} /></label>
          <textarea rows={10} placeholder='也可粘贴基线 JSON 内容…' value={importBaselineText} onChange={(e) => setImportBaselineText(e.target.value)} />
        </Modal>
      )}
    </section>
  );
}
