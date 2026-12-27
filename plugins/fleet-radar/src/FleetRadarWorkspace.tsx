import { useActionFocus } from '../../../tool-ui/useActionFocus';
import '../../../tool-ui/Operations.css';
import './surface.css';
import { useWorkspaceDraft, type DraftSession } from '../../../sdk/workspace-draft';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Download, Plus, Radar, RefreshCw, ScanSearch, Trash2, Upload, History, Pencil } from 'lucide-react';
import { useConfirmation } from 'devkit:v1/Confirmation';
import { useDirectoryDetail } from 'devkit:v1/useDirectoryDetail';
import { MotionButton } from 'devkit:v1/Motion';
import { Modal, ModalCancel } from 'devkit:v1/forms';
import Skeleton from 'devkit:v1/Skeleton';
import { saveText } from 'devkit:v1/files';
import { csv } from 'devkit:v1/csv';
import { opsRequest } from 'devkit:v1/operations';
import { parseBaseline } from './baseline';

import { type RadarProfile, type AvailableHost, type RadarScan, type HistoryItem, statusLabel, safeValue } from './matrix';
import DriftPanel from './DriftPanel';
import WorkspaceMenu from '../../../tool-ui/WorkspaceMenu';

function readableItem(scan: HistoryItem) {
  if (!scan || typeof scan !== 'object') return false;
  if (!('summary' in scan)) return readableScan(scan);
  return (
    scan.summary === true &&
    [scan.id, scan.profileId, scan.profileName, scan.scannedAt].every((value) => typeof value === 'string') &&
    Number.isInteger(scan.matrix?.driftCount)
  );
}

// Old hosts can still return a persisted matrix containing objects. Keep the
// rest of the panel usable until the host can quarantine the broken records.
function readableScan(scan: RadarScan) {
  const text = (value: unknown) => typeof value === 'string';
  const cells = (values: Record<string, string>) => values && typeof values === 'object' && Object.values(values).every(text);
  return (
    scan &&
    text(scan.id) &&
    text(scan.profileName) &&
    text(scan.scannedAt) &&
    Array.isArray(scan.hosts) &&
    scan.hosts.every((host) => host && [host.id, host.name, host.address, host.error].every(text)) &&
    Number.isInteger(scan.matrix?.driftCount) &&
    Array.isArray(scan.matrix?.rows) &&
    scan.matrix.rows.every(
      (row) =>
        row &&
        [row.key, row.label, row.category, row.status].every(text) &&
        Object.hasOwn(statusLabel, row.status) &&
        cells(row.values) &&
        (!row.reasons || cells(row.reasons)),
    )
  );
}

type RadarDraft = {
  editing: {
    id?: string;
    updatedAt?: string;
    name: string;
    hostIds: string[];
    referenceHostId: string;
    envKeysText: string;
    watchDir: string;
  } | null;
  showImport: { id: string; updatedAt: string } | null;
  importBaselineText: string;
};

export default function FleetRadarWorkspace({
  active,
  canEdit = true,
  canScan = true,
  draftSession,
}: {
  draftSession?: DraftSession;
  active: boolean;
  canEdit?: boolean;
  canScan?: boolean;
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
  const [reference, compare] = useState('');
  const [fileName, nameFile] = useState('');
  const [fileError, failFile] = useState('');
  const fileRead = useRef(0);
  const [restored] = useState(() => draftSession?.read<RadarDraft>('radar-v1'));
  const [editing, setEditing] = useState<RadarDraft['editing']>(canEdit ? (restored?.editing ?? null) : null);
  const [importBaselineText, setImportBaselineText] = useState(canScan ? (restored?.importBaselineText ?? '') : '');
  const [showImport, setShowImport] = useState<RadarDraft['showImport']>(canScan ? (restored?.showImport ?? null) : null);
  const metadata = useMemo(() => {
    try {
      const { name, address, collectedAtMs } = parseBaseline(importBaselineText) as {
        name?: string;
        address?: string;
        collectedAtMs?: number;
      };
      if (typeof name === 'string' && typeof address === 'string' && typeof collectedAtMs === 'number')
        return { name, address, at: new Date(collectedAtMs).toLocaleString('zh-CN', { hour12: false }) };
    } catch {
      /* Report parse errors at the active input on submit. */
    }
  }, [importBaselineText]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const returnToExport = useActionFocus(busy);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useWorkspaceDraft<RadarDraft>(
    draftSession,
    'radar-v1',
    (canEdit && editing) || (canScan && showImport)
      ? {
          resource: editing?.id || showImport?.id || 'new',
          data: { editing, showImport, importBaselineText },
          save: editing && canEdit ? saveProfile : undefined,
        }
      : null,
  );
  useEffect(() => {
    if (!canEdit) setEditing(null);
    if (!canScan) {
      setShowImport(null);
      setImportBaselineText('');
    }
  }, [canEdit, canScan]);
  const directory = useDirectoryDetail('巡检方案');
  const confirm = useConfirmation();
  const surface = useRef<HTMLElement>(null);
  const directoryTitle = useRef<HTMLButtonElement>(null);
  const restoreTarget = useRef('');
  function scanAt(id: string) {
    compare('');
    setActiveScanId(id);
    setNotice('');
    setError('');
  }
  function closeImport() {
    fileRead.current++;
    setShowImport(null);
    setImportBaselineText('');
    nameFile('');
    failFile('');
    setError('');
  }
  function openImport(profile: RadarProfile) {
    setSelection(profile);
    setShowImport({ id: profile.id, updatedAt: profile.updatedAt });
    setError('');
    failFile('');
    nameFile('');
  }
  function showProfile(item: RadarProfile, node: HTMLButtonElement) {
    directory.open(node);
    scanAt(scans.find((s) => s.profileId === item.id)?.id ?? '');
    setSelection(item);
  }

  const load = useCallback(async () => {
    setLoading(true);
    setNotice('');
    try {
      const data = await opsRequest<{
        profiles: RadarProfile[];
        summary?: boolean;
        scans: HistoryItem[];
        availableHosts: AvailableHost[];
        invalidScanCount?: number;
      }>('fleet-radar', 'get', { view: 'summary' });
      setProfiles(data.profiles);
      setSummary(data.summary === true);
      setDetail(undefined);
      const readable = data.scans.filter(readableItem);
      setScans(readable);
      setSkippedCount(data.scans.length - readable.length);
      setInvalidScanCount(data.invalidScanCount ?? 0);
      setAvailableHosts(data.availableHosts);
      setSelection((prev) => prev ?? data.profiles[0]);
      setActiveScanId((prev) => prev || readable[0]?.id || '');
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (active) void load();
  }, [active, load]);

  async function removeInvalidScans() {
    if (
      !(await confirm({
        title: '移除格式异常的扫描记录？',
        detail: `将永久删除 ${invalidScanCount} 条无法读取的记录，正常扫描记录及巡检方案会保留。`,
        confirm: '移除异常记录',
        cancel: '取消',
      }))
    )
      return;
    setBusy(true);
    setError('');
    try {
      const result = await opsRequest<{ invalidScanCount: number }>('fleet-radar', 'remove-invalid-scans', {
        count: invalidScanCount,
      });
      setInvalidScanCount(result.invalidScanCount);
      setNotice('已移除异常扫描记录。');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveProfile() {
    if (!editing || busy || !canEdit) return false;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await opsRequest<{ id: string; profiles: RadarProfile[]; availableHosts: AvailableHost[] }>(
        'fleet-radar',
        'save-profile',
        {
          ...(summary && { view: 'summary' }),
          ...(editing.id && { id: editing.id, updatedAt: editing.updatedAt }),
          name: editing.name,
          hostIds: editing.hostIds.length ? editing.hostIds : ['local'],
          referenceHostId: editing.referenceHostId || editing.hostIds[0] || 'local',
          envKeys: editing.envKeysText,
          watchDir: editing.watchDir,
        },
      );
      setProfiles(res.profiles);
      setAvailableHosts(res.availableHosts);
      const saved = res.profiles.find((p) => p.id === (res.id ?? editing.id)) ?? res.profiles[0];
      setSelection(saved);
      if (!editing.id) {
        setListQuery('');
        scanAt('');
        restoreTarget.current = saved.id;
        directory.reset();
      }
      setEditing(null);
      setNotice('巡检方案已保存。');
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function removeProfile(profile: RadarProfile) {
    if (
      !(await confirm({
        title: '移除巡检方案？',
        context: profile.name,
        detail: '将移除该方案配置，已保存的历史扫描矩阵保留。',
        confirm: '移除方案',
        cancel: '取消',
      }))
    )
      return;
    setBusy(true);
    setError('');
    try {
      const res = await opsRequest<{ profiles: RadarProfile[] }>('fleet-radar', 'remove-profile', {
        id: profile.id,
        updatedAt: profile.updatedAt,
        ...(summary && { view: 'summary' }),
      });
      setProfiles(res.profiles);
      const next = res.profiles[Math.min(profiles.indexOf(profile), res.profiles.length - 1)] ?? res.profiles[0];
      setSelection(next);
      restoreTarget.current = next?.id ?? '';
      directory.reset();
      setNotice('已移除方案，历史扫描可在「历史矩阵」查看。');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function runScan(externalBaseline?: unknown) {
    const target = showImport ?? currentProfile;
    if (!target || !canScan) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await opsRequest<{ scan: RadarScan; scans: HistoryItem[]; availableHosts: AvailableHost[] }>(
        'fleet-radar',
        'scan',
        {
          ...(summary && { view: 'summary' }),
          id: target.id,
          updatedAt: target.updatedAt,
          ...(externalBaseline ? { externalBaseline } : {}),
        },
      );
      if (res.scan.profileId !== target.id || !readableScan(res.scan))
        throw Error('主机返回的巡检结果不匹配，请刷新或更新主机后重试。');
      setScans(res.scans.filter(readableItem));
      setDetail(res.scan);
      setAvailableHosts(res.availableHosts);
      scanAt(res.scan.id);
      closeImport();
      if (!showMatrix) {
        const node =
          [...(surface.current?.querySelectorAll<HTMLButtonElement>('[data-radar-profile]') ?? [])].find(
            (el) => el.dataset.radarProfile === target.id,
          ) ?? directoryTitle.current;
        if (node) directory.open(node);
      }
      setNotice(`采集完成：${res.scan.hosts.length} 台主机，发现 ${res.scan.matrix.driftCount} 项漂移/告警。`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function exportBaseline() {
    if (!currentProfile || !canScan) return;
    returnToExport();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await opsRequest<{ text: string; filename: string }>('fleet-radar', 'export-baseline', {
        id: currentProfile.id,
        updatedAt: currentProfile.updatedAt,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      setNotice(await saveText(res.text, res.filename));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function exportReport(format: 'md' | 'csv') {
    if (!currentScan) return;
    returnToExport();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await opsRequest<{ id: string; text: string; filename: string; scan?: RadarScan }>(
        'fleet-radar',
        'export-report',
        {
          id: currentScan.id,
          format,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      );
      if (
        res.id !== currentScan.id ||
        (format === 'csv' &&
          (res.scan?.id !== currentScan.id || res.scan?.matrix?.referenceId !== currentScan.matrix.referenceId))
      )
        throw Error('无法核对所选历史扫描，请刷新或更新主机后重试。');
      setNotice(
        await saveText(
          res.scan ? matrixCsv(res.scan) : res.text,
          res.filename.replace(/^环境巡检-/, format === 'csv' ? '完整矩阵-' : '验收报告-'),
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function matrixCsv(scan: RadarScan) {
    const safeCell = (value: unknown) => {
      const text = String(value ?? '');
      return /^\s*[=+\-@]/.test(text) && !/^[+-]?\d+(?:\.\d+)?(?:\s?ms)?$/.test(text) ? "'" + text : text;
    };
    const rows = [
      ['检查维度', '分类', '状态', ...scan.hosts.map((host) => host.name)],
      ...scan.matrix.rows.map((row) => [
        row.label,
        row.category,
        statusLabel[row.status]?.text ?? '需检查',
        ...scan.hosts.map((host) => {
          const reason = row.reasons?.[host.id];
          return safeValue(row, host.id) + (reason ? `（${reason}）` : '');
        }),
      ]),
    ];
    return csv(rows.map((row) => row.map(safeCell)));
  }

  const currentProfile = profiles.find((p) => p.id === selection?.id && p.updatedAt === selection.updatedAt);
  const [listQuery, setListQuery] = useState('');
  const filtered = profiles.filter((p) => p.name.toLowerCase().includes(listQuery.trim().toLowerCase()));
  const selected = scans.find((s) => s.id === activeScanId);
  const showMatrix = active && !!directory.split?.['data-detail-open'];
  const currentScan = selected && ('summary' in selected ? (detail?.id === selected.id ? detail : undefined) : selected);
  const changeRef = (id: string) => {
    compare(id);
    setNotice('');
  };
  useEffect(() => {
    setDetailError('');
    if (!showMatrix || loading || !selected || currentScan) return;
    let live = true;
    void opsRequest<{ scan: RadarScan }>('fleet-radar', 'get', {
      view: 'detail',
      id: selected.id,
    })
      .then(({ scan }) => {
        if (!live) return;
        if (scan?.id !== selected.id || !readableScan(scan))
          throw Error('未能核对所选扫描，请刷新后重试。');
        setDetail(scan);
      })
      .catch((error) => {
        if (live) setDetailError(error.message);
      });
    return () => {
      live = false;
    };
  }, [showMatrix, loading, selected, currentScan]);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (!restoreTarget.current || editing || busy || showMatrix) return;
    const buttons = [...(surface.current?.querySelectorAll<HTMLButtonElement>('button[data-radar-profile]') ?? [])];
    const selected = buttons.find((button) => button.dataset.radarProfile === restoreTarget.current);
    (selected ?? buttons[0] ?? directoryTitle.current)?.focus();
    restoreTarget.current = '';
  }, [editing, busy, profiles, showMatrix]);
  useEffect(() => {
    if (!showMatrix || !surface.current) return;
    const back = surface.current.querySelector<HTMLButtonElement>('.ops-directory-back');
    if (back?.offsetWidth) back.focus();
  }, [showMatrix]);
  useLayoutEffect(() => {
    const node = surface.current;
    if (!node || !showMatrix || typeof ResizeObserver === 'undefined') return;
    const measure = (width: number) => {
      if (width > 0) setNarrow(width <= 740);
    };
    measure(node.clientWidth);
    const observer = new ResizeObserver(([entry]) => measure(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, [showMatrix]);
  const hostName = (id: string) => availableHosts.find((host) => host.id === id)?.name ?? (id === 'local' ? '本机' : '未知主机');
  function editProfile(p: RadarProfile) {
    setError('');
    setEditing({
      id: p.id,
      updatedAt: p.updatedAt,
      name: p.name,
      hostIds: [...p.hostIds],
      referenceHostId: p.referenceHostId,
      envKeysText: p.envKeys.join(', '),
      watchDir: p.watchDir,
    });
  }
  const actions = [
    ...(canScan
      ? [
          { label: '导出本机基线', disabled: !currentProfile, icon: <Download size={14} />, run: () => void exportBaseline() },
          {
            label: '导入离线基线对比',
            icon: <Upload size={14} />,
            disabled: !currentProfile,
            run: () => currentProfile && openImport(currentProfile),
          },
        ]
      : []),
    ...(showMatrix
      ? [
          { label: '导出验收报告 MD', disabled: !currentScan, run: () => void exportReport('md') },
          { label: '导出完整矩阵 CSV', disabled: !currentScan, run: () => void exportReport('csv') },
        ]
      : []),
  ];
  return (
    <section ref={surface} data-plugin-panel="" data-fluid="" className="ops-workspace radar-surface">
      <h1 className="sr-only">多机环境基线比对</h1>
      <header className="ops-toolbar radar-header">
        <div className="ops-row-actions">
          {showMatrix ? directory.back : <strong>巡检方案 · {profiles.length}</strong>}
          {!!scans.length && (
            <button
              ref={directoryTitle}
              style={showMatrix ? { display:'none' } : undefined}
              className="secondary-button"
              onClick={(e) => {
                directory.open(e.currentTarget);
                const entry = scans.find((s) => s.id === activeScanId) ?? scans[0];
                scanAt(entry.id);
                setSelection(profiles.find((p) => p.id === entry.profileId));
              }}
            >
              <History size={15} />
              历史矩阵 · {scans.length}
            </button>
          )}
          {showMatrix && <strong>{currentProfile?.name ?? selected?.profileName}</strong>}
          {showMatrix && canEdit && currentProfile && (
            <>
              <button type="button" className="text-button" disabled={busy} onClick={() => editProfile(currentProfile)}>
                <Pencil size={14} />
                编辑方案
              </button>
              {profiles.length > 1 && (
                <button
                  className="icon-button"
                  title="移除方案"
                  aria-label="移除方案"
                  disabled={busy}
                  onClick={() => void removeProfile(currentProfile)}
                >
                  <Trash2 size={15} />
                </button>
              )}
            </>
          )}
        </div>
        <div className="ops-header-actions">
          {showMatrix && !!scans.length && (
            <select
              aria-label="选择历史扫描"
              value={selected?.id ?? ''}
              disabled={busy}
              onChange={(e) => {
                const id = e.target.value;
                scanAt(id);
                setSelection(profiles.find((p) => p.id === scans.find((s) => s.id === id)?.profileId));
              }}
            >
              {!selected && (
                <option value="" disabled>
                  {activeScanId ? '原扫描已过期，请重新选择' : '当前方案暂无扫描，可选择其他历史记录'}
                </option>
              )}
              {scans.map((s) => (
                <option key={s.id} value={s.id}>
                  {new Date(s.scannedAt).toLocaleString('zh-CN', { hour12: false })} · {s.profileName} ({s.matrix.driftCount}{' '}
                  项漂移)
                </option>
              ))}
            </select>
          )}
          <button className="text-button" disabled={busy || loading} onClick={() => void load()}>
            <RefreshCw size={14} />
            刷新
          </button>
          {!!actions.length && (
            <WorkspaceMenu
              label={showMatrix ? '文件 · MD / CSV' : '文件'}
              disabled={busy}
              items={actions}
              title={currentProfile?.name ?? selected?.profileName}
            />
          )}
          {!showMatrix && canEdit && (
            <MotionButton
              className="run-button"
              disabled={busy}
              onClick={() => {
                setError('');
                setEditing({
                  name: '',
                  hostIds: ['local'],
                  referenceHostId: 'local',
                  envKeysText: 'NODE_ENV, JAVA_HOME',
                  watchDir: '',
                });
              }}
            >
              <Plus size={14} />
              新建方案
            </MotionButton>
          )}
          {showMatrix && canScan && currentProfile && (
            <MotionButton className="run-button" busy={busy} onClick={() => void runScan()}>
              <ScanSearch size={15} />
              {currentScan ? '重新采集' : '一键采集对比'}
            </MotionButton>
          )}
        </div>
      </header>
      {error && !showImport && !editing && (
        <div className="ops-banner-note" data-tone="error" role="alert">
          {error}
        </div>
      )}
      {skippedCount > 0 && (
        <div className="ops-banner-note" role="status">
          已跳过 {skippedCount} 条格式异常的扫描记录，请更新主机后清理。
        </div>
      )}
      {invalidScanCount > 0 && (
        <div className="ops-banner-note" role="status">
          已跳过 {invalidScanCount} 条格式异常的扫描记录。
          {canEdit && (
            <button className="text-button" disabled={busy} onClick={() => void removeInvalidScans()}>
              移除异常记录
            </button>
          )}
        </div>
      )}
      {notice && (
        <div className="ops-banner-note" role="status">
          {notice}
        </div>
      )}

      <div className="radar-body" {...directory.split}>
        <aside>
          <label className="ops-field">
            <input
              type="search"
              aria-label="筛选巡检方案"
              placeholder="搜索巡检方案"
              value={listQuery}
              onChange={(event) => setListQuery(event.target.value)}
            />
          </label>
          {loading && !profiles.length ? (
            <Skeleton kind="list" label="读取巡检方案" />
          ) : filtered.length ? (
            <div className="ops-list radar-directory">
              {filtered.map((p) => {
                const latest = scans.find((s) => s.profileId === p.id);
                return (
                  <article key={p.id} className="ops-card" data-current={p.id === currentProfile?.id}>
                    <button
                      type="button"
                      data-radar-profile={p.id}
                      disabled={busy}
                      onClick={(e) => showProfile(p, e.currentTarget)}
                    >
                      <span className="ops-list-item-head">
                        <Radar size={17} />
                        <strong>{p.name}</strong>
                        <span className="ops-badge">{p.hostIds.length} 台</span>
                      </span>
                      <span>基准 · {hostName(p.referenceHostId || p.hostIds[0])}</span>
                      <small>
                        {p.hostIds.slice(0, 3).map(hostName).join('、')}
                        {p.hostIds.length > 3 ? ' 等' : ''}
                      </small>
                    </button>
                    <footer>
                      <small>{latest ? '最近漂移 ' + latest.matrix.driftCount + ' 项' : '尚未采集'}</small>
                      {canScan && (
                        <button type="button" className="text-button" disabled={busy} onClick={() => openImport(p)}>
                          导入离线基线
                        </button>
                      )}
                    </footer>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="ops-empty">{listQuery ? '未找到匹配的巡检方案。' : '暂无巡检方案。'}</div>
          )}
        </aside>
        {showMatrix && (
          <div className="radar-panel">
            {selection && !currentProfile && (
              <div className="ops-empty" role="status">
                原巡检方案已移除或变更，请在列表中重新选择。
              </div>
            )}
            {currentProfile && (
              <details className="radar-config">
                <summary>
                  采集范围 · {currentProfile.hostIds.length} 台主机 · {currentProfile.envKeys.length} 个环境变量键
                  {currentProfile.watchDir ? ' · 1 个目录' : ''}
                </summary>
                <p>方案基准　{hostName(currentProfile.referenceHostId)}</p>
                <p>环境指纹　{currentProfile.envKeys.join('、') || '未选择'}</p>
                <p>
                  关注目录　<code>{currentProfile.watchDir || '未设置'}</code>
                </p>
              </details>
            )}
            {!selected && !loading && (
              <div className="ops-empty">
                {activeScanId
                  ? '原扫描已过期，请重新选择。'
                  : canScan
                    ? '采集主机状态或导入离线基线后，即可查看对比结果。'
                    : '尚无可查看的历史扫描。'}
              </div>
            )}
            {selected &&
              !currentScan &&
              (detailError ? (
                <div role="alert">
                  {detailError}
                  <button
                    className="text-button"
                    onClick={() => {
                      compare('');
                      void load();
                    }}
                  >
                    刷新重试
                  </button>
                </div>
              ) : (
                <Skeleton kind="list" label="读取巡检矩阵" />
              ))}
            {currentScan && (
              <DriftPanel scan={currentScan} reference={reference} key={currentScan.id} narrow={narrow} busy={busy} onReference={changeRef} />
            )}
          </div>
        )}
      </div>

      {canEdit && editing && (
        <Modal
          title={editing.id ? '编辑环境漂移巡检方案' : '新建巡检方案'}
          closeLabel="关闭"
          close={() => setEditing(null)}
          draft={editing}
          busy={busy}
          feedback={error}
          wide
          footer={
            <footer>
              <ModalCancel>取消</ModalCancel>
              <MotionButton className="run-button" busy={busy} onClick={() => void saveProfile()}>
                保存方案
              </MotionButton>
            </footer>
          }
        >
          <div className="ops-form-grid radar-plan">
            <label className="ops-field full">
              方案名称
              <input
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                placeholder="例如：测试机 vs 麒麟 ARM64 交付验收"
              />
            </label>
            <div className="ops-field full">
              <span>参与主机 · 已选 {editing.hostIds.length} 台，含基准</span>
              <div className="ops-list radar-participants">
                {availableHosts.map((h) => (
                  <label key={h.id} className="ops-check-row">
                    <input
                      type="checkbox"
                      className="form-check"
                      checked={editing.hostIds.includes(h.id)}
                      onChange={(e) => {
                        const next = e.target.checked ? [...editing.hostIds, h.id] : editing.hostIds.filter((id) => id !== h.id);
                        const hostIds = next.length ? next : ['local'];
                        setEditing({
                          ...editing,
                          hostIds,
                          referenceHostId: hostIds.includes(editing.referenceHostId) ? editing.referenceHostId : hostIds[0],
                        });
                      }}
                    />
                    <span>
                      {h.name} <code>{h.address}</code>
                      {editing.referenceHostId === h.id && <b> · 基准</b>}
                    </span>
                  </label>
                ))}
              </div>
            </div>
            <label className="ops-field full">
              基准主机
              <select
                value={editing.hostIds.includes(editing.referenceHostId) ? editing.referenceHostId : editing.hostIds[0]}
                onChange={(event) => setEditing({ ...editing, referenceHostId: event.target.value })}
              >
                {availableHosts
                  .filter((host) => editing.hostIds.includes(host.id))
                  .map((host) => (
                    <option key={host.id} value={host.id}>
                      {host.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="ops-field full">
              关注环境变量键 <small>逗号分隔，只比较指纹，不保存变量明文。</small>
              <input
                value={editing.envKeysText}
                onChange={(e) => setEditing({ ...editing, envKeysText: e.target.value })}
                placeholder="NODE_ENV, JAVA_HOME, SPRING_PROFILES_ACTIVE"
              />
            </label>
            <label className="ops-field full">
              关注目录（可选，计算目录内文件 SHA-256 指纹）
              <input
                value={editing.watchDir}
                onChange={(e) => setEditing({ ...editing, watchDir: e.target.value })}
                placeholder="例如：/srv/app/config 或 D:\app\conf"
              />
            </label>
          </div>
        </Modal>
      )}

      {canScan && showImport && (
        <Modal
          title="导入离线主机基线 JSON 横向对比"
          className="radar-import"
          closeLabel="关闭"
          close={closeImport}
          draft={importBaselineText}
          busy={busy}
          wide
          footer={
            <footer>
              <ModalCancel>取消</ModalCancel>
              <MotionButton
                className="run-button"
                busy={busy}
                disabled={!importBaselineText.trim()}
                onClick={() => {
                  try {
                    void runScan(parseBaseline(importBaselineText));
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                开始离线对比
              </MotionButton>
            </footer>
          }
        >
          <strong>{profiles.find((p) => p.id === showImport.id)?.name || '原方案已变更'} · 导入前请核对主机和采集时间</strong>
          <label className="ops-field">
            选择基线 JSON 文件（最大 2 MiB）
            <input
              type="file"
              accept=".json,application/json"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                const attempt = ++fileRead.current;
                if (file.size > 2 * 1024 * 1024) {
                  failFile('基线文件不得超过 2 MiB。');
                  return;
                }
                try {
                  const text = await file.text();
                  if (attempt !== fileRead.current) return;
                  parseBaseline(text);
                  setImportBaselineText(text);
                  nameFile(file.name);
                  failFile('');
                  setError('');
                } catch (e) {
                  if (attempt === fileRead.current) failFile((e as Error).message || '无法读取选择的基线文件。');
                }
              }}
            />
          </label>
          {fileError && <p role="alert">{fileError}</p>}
          {metadata && (
            <div className="radar-import-card">
              <b>{fileName || '粘贴内容'}</b>
              <span>
                {metadata.name} · {metadata.address}
              </span>
              <time>{metadata.at}</time>
            </div>
          )}
          {fileName ? (
            <button
              type="button"
              className="text-button"
              onClick={() => {
                nameFile('');
                setImportBaselineText('');
                setError('');
              }}
            >
              改为粘贴内容
            </button>
          ) : (
            <>
              <small>或</small>
              <label className="ops-field">
                粘贴基线 JSON
                <textarea
                  rows={7}
                  placeholder="粘贴基线 JSON 内容…"
                  value={importBaselineText}
                  onChange={(e) => {
                    fileRead.current++;
                    failFile('');
                    setError('');
                    setImportBaselineText(e.target.value);
                  }}
                />
              </label>
            </>
          )}
          {error && <div role="alert">{error}</div>}
        </Modal>
      )}
    </section>
  );
}
