import { useActionFocus } from '../../../tool-ui/useActionFocus';
import '../../../tool-ui/Operations.css';
import './surface.css';
import { useWorkspaceDraft, type DraftSession } from '../../../sdk/workspace-draft';
import { useBeforeUnload, useConfirmation } from 'devkit:v1/Confirmation';
import { useDirectoryDetail } from 'devkit:v1/useDirectoryDetail';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  GitCompareArrows,
  History,
  LockKeyhole,
  Braces,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { MotionButton } from 'devkit:v1/Motion';
import { Comparison, ExportDialog, HistoryDialog, type HistoryList } from './VaultDialogs';
import Skeleton from 'devkit:v1/Skeleton';
import { saveText } from 'devkit:v1/files';
import { parseEnvSide } from 'devkit:v1/env';
import { OpsEditor, EditorTextArea } from 'devkit:v1/OpsEditor';
import { opsRequest } from 'devkit:v1/operations';
import { useInputSeed, type InputSeed } from 'devkit:v1/useInputSeed';

import { changedEntries, envLabel, maskedValue, type EnvSet, type EnvEntry, type EnvRevisionDetail } from './vault-model';
import { EnvironmentRow } from './EnvironmentRow';
type Import = { text: string; target: EnvSet };
type Draft = { draft: EnvSet; dotenv: Import | null; filter: string };

function duplicateKeys(entries: EnvEntry[]) {
  const first = new Map<string, number>();
  for (const [i, entry] of entries.entries()) {
    const key = entry.key.trim();
    if (!key) continue;
    if (first.has(key)) return `第 ${first.get(key)} 行与第 ${i + 1} 行的变量名重复，请更名或删除重复行。`;
    first.set(key, i + 1);
  }
  return '';
}

export default function EnvVaultWorkspace({
  active,
  seed,
  canEdit = true,
  canReveal = true,
  draftSession,
}: {
  active: boolean;
  seed?: InputSeed;
  canEdit?: boolean;
  canReveal?: boolean;
  draftSession?: DraftSession;
}) {
  const [restored, clearRestored] = useState(() => (canEdit ? draftSession?.read<Draft>('env-v1') : undefined));
  const [sets, setSets] = useState<EnvSet[]>([]);
  const directory = useDirectoryDetail('配置集列表');
  const refreshButton = useRef<HTMLButtonElement>(null);
  const initialized = useRef(false);
  const rows = useRef<HTMLDivElement>(null);
  const identity = useRef<HTMLInputElement>(null);
  const header = useRef<HTMLSelectElement>(null);
  const firstEdit = useRef<HTMLElement | null>(null);
  const [meta, editMeta] = useState(false);
  const [query, search] = useState('');
  const [exporting, setExporting] = useState(false);
  const detail = directory.split?.['data-detail-open'] ?? true;
  function report(message: string, failure = false) {
    setError(failure ? message : '');
    setNotice(failure ? '' : message);
  }
  function resetShown() {
    revealRequest.current++;
    setShown(null);
  }
  function focusRow(index: number) {
    requestAnimationFrame(() =>
      rows.current?.querySelector<HTMLInputElement>('[data-row="' + index + '"] .vault-key input')?.focus(),
    );
  }
  const [selection, setSelectedId] = useState(restored?.draft.id || '');
  const [shown, setShown] = useState<{ id: string; row: EnvEntry; value: string } | null>(null);
  const revealRequest = useRef(0);
  const [filter, setFilter] = useState(restored?.filter || '');
  const [compareId, setCompareId] = useState('');
  const [historyList, setHistoryList] = useState<HistoryList | null>(null);
  const [local, setLocal] = useState<EnvSet | null>(restored?.draft ?? null);
  const [dotenv, setDotenv] = useState<Import | null>(restored?.dotenv ?? null);
  const pendingRead = useRef(0);
  const [loading, setLoading] = useState(true);
  const confirm = useConfirmation();
  const [busy, setBusy] = useState(false);
  const exportButton = useRef<HTMLButtonElement>(null);
  const returnToExport = useActionFocus(busy);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const request = ++pendingRead.current;
    revealRequest.current++;
    setShown(null);
    setLoading(true);
    try {
      const data = await opsRequest<{ sets: EnvSet[] }>('env-vault', 'get');
      if (request !== pendingRead.current) return;
      setSets(data.sets);
      setSelectedId((prev) => (data.sets.some((s) => s.id === prev) ? prev : data.sets[0]?.id || ''));
      setError('');
    } catch (e) {
      if (request === pendingRead.current) setError((e as Error).message);
    } finally {
      if (request === pendingRead.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (active) void load();
  }, [active, load]);
  useEffect(() => {
    const button = refreshButton.current;
    if (!button || initialized.current || !active || loading) return;
    initialized.current = true;
    if (sets.length || restored?.draft) {
      directory.open(button);
      const local = restored?.draft;
      const saved = sets.find((row) => row.id === local?.id);
      editMeta(!!local && (!saved || saved.name !== local.name || saved.project !== local.project || saved.env !== local.env));
    }
    clearRestored(undefined);
  }, [loading, active, sets, restored, directory]);
  useEffect(() => {
    if (!canEdit) {
      setLocal(null);
      setDotenv(null);
      editMeta(false);
    }
  }, [canEdit]);

  // Reads replace only the saved baseline. An empty id is a new draft, not
  // permission to silently switch to the first server result.
  const editing = canEdit ? (local ?? dotenv?.target) : null;
  const selectedId = editing?.id ?? (sets.some((s) => s.id === selection) ? selection : sets[0]?.id || '');
  const current = sets.find((s) => s.id === selectedId);
  const draft = editing ?? current;
  const dirty = canEdit && (!!local || !!dotenv?.text);
  const conflict =
    !!editing?.id && !loading && (!current || (editing.version ?? editing.updatedAt) !== (current.version ?? current.updatedAt));
  const duplicate = draft && duplicateKeys(draft.entries);
  function setDraft(next: EnvSet) {
    setLocal(current && JSON.stringify(next) === JSON.stringify(current) ? null : next);
  }
  useBeforeUnload(dirty);
  useWorkspaceDraft(
    draftSession,
    'env-v1',
    dirty && draft
      ? {
          resource: draft.id || 'new',
          data: { draft, dotenv, filter },
          save: dotenv === null ? saveDraft : undefined,
        }
      : null,
  );
  const labels = { 新建: '新建配置集', 切换: '切换配置集', 恢复: '核对历史版本', 移除: '核对移除范围', 载入: '载入主机版本' };
  async function allowSwitch(action: keyof typeof labels, target?: EnvSet) {
    if (!dirty || !draft) return true;
    const destination = target ? '目标　' + target.name + ' · ' + target.env + '\n' : '';
    const answer = await confirm({
      title: labels[action] + '前放弃草稿？',
      context: (draft.name || '新配置集') + ' · ' + draft.env,
      detail:
        destination +
        (action === '恢复' || action === '移除'
          ? '先确认不保留未保存的修改。下一步再核对操作范围。'
          : action === '载入'
            ? '放弃本地草稿，载入主机上的最新保存版本。'
            : '变量和备注的未保存修改将丢失。'),
      confirm: '放弃并继续',
      cancel: '返回编辑',
    });
    if (!answer && (action === '新建' || action === '切换')) {
      const previous = firstEdit.current;
      if (previous?.isConnected) requestAnimationFrame(() => previous.focus());
    }
    return answer;
  }
  function begin(next: EnvSet | null, button: HTMLElement) {
    const id = next?.id ?? '';
    directory.open(button);
    resetShown();
    setSelectedId(id);
    editMeta(!next);
    search('');
    report('');
    firstEdit.current = null;
    setDotenv(null);
    setLocal(next ? null : { id: '', name: '', project: '', env: 'dev', entries: [], updatedAt: '' });
    requestAnimationFrame(() => {
      if (next) header.current?.focus();
      else identity.current?.focus();
    });
  }
  async function choose(next: EnvSet | undefined, button: HTMLElement) {
    if (!next || busy) return;
    if (next.id === selectedId) {
      directory.open(button);
      requestAnimationFrame(() => header.current?.focus());
      return;
    }
    if (await allowSwitch('切换', next)) begin(next, button);
  }
  useEffect(() => {
    resetShown();
    setExporting(false);
    return () => {
      revealRequest.current++;
    };
  }, [selectedId, canReveal, active, detail]);
  useEffect(() => {
    if (!active) {
      setHistoryList(null);
      setCompareId('');
    }
  }, [active]);
  async function toggleValue(row: EnvEntry) {
    const request = ++revealRequest.current;
    setShown(null);
    if (shown?.row === row) return;
    if (!row.masked) {
      setShown({ id: selectedId, row, value: row.value });
      return;
    }
    try {
      const data = await opsRequest<{ sets: EnvSet[] }>('env-vault', 'get', {
        reveal: true,
        view: 'single',
        setId: selectedId,
        key: row.key,
        entryId: row.id,
      });
      const set = data.sets.find((item) => item.id === selectedId);
      if (request !== revealRequest.current) return;
      if (set?.version !== draft?.version) throw new Error('配置集已变更，请刷新后重新查看。');
      const entry = set?.entries.find((item) => (row.id ? item.id === row.id : item.key === row.key));
      if (entry && !entry.masked) setShown({ id: selectedId, row, value: entry.value });
    } catch (e) {
      if (request === revealRequest.current) setError((e as Error).message);
    }
  }

  useInputSeed(active && canEdit && !loading && dotenv === null, seed, (text) => {
    setDotenv({ text, target: draft || { id: '', name: '', project: '', env: 'dev', entries: [], updatedAt: '' } });
    if (refreshButton.current) directory.open(refreshButton.current);
    if (!draft?.id) editMeta(true);
  });

  const visible = sets.filter((s) => `${s.name} ${s.project} ${s.env}`.toLowerCase().includes(filter.trim().toLowerCase()));
  async function importDotenv() {
    if (!draft || dotenv === null) return;
    if (duplicate) throw new Error(duplicate);
    const imported = Object.entries(parseEnvSide(dotenv.text, '.env'));
    if (!imported.length) throw new Error('请粘贴至少一个 .env 变量。');
    const merged = new Map(draft.entries.filter((entry) => entry.key.trim()).map((entry) => [entry.key.trim(), entry]));
    const replaced = imported.filter(([key]) => merged.has(key)).length;
    for (const [key, value] of imported) {
      const existing = merged.get(key);
      merged.set(key, {
        id: existing?.id,
        key,
        value,
        secret: existing?.secret || /(?:secret|token|password|credential|key)/i.test(key),
        note: existing?.note || '',
      });
    }
    const entries = [...merged.values()];
    resetShown();
    search('');
    setDraft({ ...draft, entries });
    focusRow(entries.findIndex((entry) => entry.key === imported[0][0]));
    setDotenv(null);
    setNotice(`已将 ${imported.length} 项变量加入草稿，其中替换 ${replaced} 项。请检查后保存。`);
  }

  function accept(sets: EnvSet[]) {
    ++pendingRead.current;
    setLoading(false);
    revealRequest.current++;
    setShown(null);
    setSets(sets);
    setSelectedId(sets.some((s) => s.id === selectedId) ? selectedId : sets[0]?.id || '');
    setLocal(null);
    setHistoryList(null);
    editMeta(false);
  }

  async function saveDraft() {
    if (!draft || !canEdit || busy || conflict || duplicate) return false;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await opsRequest<{ sets: EnvSet[] }>('env-vault', 'upsert', draft);
      accept(res.sets);
      setNotice(draft.id ? '配置集已保存并生成历史快照。' : '配置集已保存。');
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function exportSet(format: 'json' | 'env', withSecrets: boolean) {
    if (!current) return;
    const includeSecrets = canReveal && withSecrets && active;
    returnToExport(exportButton.current);
    setBusy(true);
    setError('');
    try {
      const res = await opsRequest<{ text: string }>('env-vault', 'export', {
        id: current.id,
        version: current.version,
        format,
        includeSecrets,
      });
      setExporting(false);
      setNotice(await saveText(res.text, `${current.name}-${current.env}-${includeSecrets ? '含明文' : '已掩码'}.${format === 'json' ? 'json' : 'env'}`));
    } catch (e) {
      setExporting(false);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const changed = useMemo(() => (draft ? changedEntries(current?.entries ?? [], draft.entries) : 0), [current, draft]);
  const keyTerm = query.trim().toLowerCase();
  const filtered =
    draft?.entries
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => !keyTerm || [entry.key, entry.note].join(' ').toLowerCase().includes(keyTerm)) ?? [];
  const secrets = draft?.entries.filter((row) => row.secret).length ?? 0;
  const activeSet = draft?.name || '新配置集';
  async function openHistory() {
    if (!current) return;
    setBusy(true);
    setError('');
    try {
      const res = await opsRequest<Omit<HistoryList, 'setId'>>('env-vault', 'revisions', { id: current.id });
      if (res.version !== current.version) throw new Error('配置集已变更，请刷新后重新打开历史。');
      resetShown();
      setHistoryList({ ...res, setId: current.id });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function restoreRevision(rev: EnvRevisionDetail) {
    if (!current || historyList?.setId !== current.id || !historyList.version || !rev.id || !(await allowSwitch('恢复'))) return;
    const before = new Map(current.entries.map((e) => [e.key, e]));
    const after = new Map(rev.entries.map((e) => [e.key, e]));
    const added = rev.entries.filter((e) => !before.has(e.key)).length;
    const removed = current.entries.filter((e) => !after.has(e.key)).length;
    let protectedCount = 0,
      modified = 0;
    for (const [key, entry] of before) {
      const prior = after.get(key);
      if (!prior) continue;
      if (entry.secret || prior.secret) protectedCount++;
      else if (entry.value !== prior.value || entry.note !== prior.note) modified++;
    }
    const ok = await confirm({
      title: '恢复配置集？',
      context: current.name + ' · ' + current.env,
      detail:
        new Date(rev.at).toLocaleString('zh-CN', { hour12: false }) +
        ' · ' +
        rev.count +
        ' 项变量\n新增 ' +
        added +
        ' · 移除 ' +
        removed +
        ' · 已知修改 ' +
        modified +
        (protectedCount ? '\n另有 ' + protectedCount + ' 个敏感项，未比较明文。' : '') +
        '\n当前版本将自动保存为历史快照。',
      confirm: '恢复此版本',
      cancel: '取消',
    });
    if (!ok) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await opsRequest<{ sets: EnvSet[] }>('env-vault', 'restore-revision', {
        id: historyList.setId,
        version: historyList.version,
        revisionId: rev.id,
      });
      accept(res.sets);
      setNotice('已恢复至所选历史版本。');
    } catch (e) {
      setHistoryList(null);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function removeItem(item: EnvSet) {
    if (
      !(await allowSwitch('移除')) ||
      !(await confirm({
        title: '移除配置集？',
        context: item.name + ' · ' + item.env,
        detail: `此配置集的 ${item.entries.length} 项变量与 ${item.revisions?.length ?? 0} 个历史版本将同时移除，无法恢复。`,
        confirm: '移除配置集',
        cancel: '取消',
      }))
    )
      return;
    setBusy(true);
    try {
      const r = await opsRequest<{ sets: EnvSet[] }>('env-vault', 'remove', { id: item.id, version: item.version });
      accept(r.sets);
      const index = sets.findIndex((row) => row.id === item.id);
      setSelectedId((r.sets[index] ?? r.sets[index - 1])?.id ?? '');
      search('');
      if (!r.sets.length) directory.returnToList();
      else requestAnimationFrame(() => header.current?.focus());
      report('已移除配置集「' + item.name + '」。');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const previous = !!current && draft?.id === current.id;
  const options = sets.map((set) => (
    <option key={set.id} value={set.id}>
      {draft?.id === set.id ? envLabel(draft.env) : set.name + ' · ' + envLabel(set.env)}
    </option>
  ));
  return (
    <section data-plugin-panel="" data-fluid="" className="ops-workspace vault-surface">
      <h1 className="sr-only">团队环境配置与密钥中心</h1>
      <header className="ops-toolbar vault-head">
        {draft && detail ? (
          <div className="vault-identity">
            {sets.length > 0 && directory.back}
            {draft.project && (
              <>
                <span>{draft.project}</span>
                <span aria-hidden>/</span>
              </>
            )}
            <strong title={activeSet}>{activeSet}</strong>
            <select
              aria-label="切换配置集或环境"
              ref={header}
              value={draft.id}
              disabled={busy || !sets.length}
              onChange={(event) => {
                const target = sets.find((row) => row.id === event.target.value);
                void choose(target, event.currentTarget);
              }}
            >
              {!draft.id && <option value="">新配置集 · {envLabel(draft.env)}</option>}
              {options}
            </select>
            {canEdit && (
              <button className="text-button" aria-expanded={meta} onClick={() => editMeta(!meta)}>
                <Pencil size={14} />
                {meta ? '收起信息' : '编辑信息'}
              </button>
            )}
          </div>
        ) : (
          <strong>配置集 · {sets.length}</strong>
        )}
        <div className="ops-row-actions">
          {canEdit && draft && detail && (
            <button
              className="text-button"
              disabled={busy || !!duplicate}
              onClick={() => {
                resetShown();
                setDotenv({ text: '', target: draft });
              }}
            >
              <Braces size={15} />
              粘贴 .env
            </button>
          )}
          {current && detail && (
            <>
              {sets.length > 1 && (
                <button
                  className="secondary-button"
                  onClick={() => {
                    resetShown();
                    setCompareId(sets.find((s) => s.id !== current.id)?.id || '');
                  }}
                >
                  <GitCompareArrows size={14} />
                  环境对比
                </button>
              )}
              <button
                ref={exportButton}
                className="secondary-button"
                disabled={busy || !!duplicate}
                onClick={() => {
                  resetShown();
                  setExporting(true);
                }}
              >
                <Download size={14} />
                导出
              </button>
            </>
          )}
          <button
            ref={refreshButton}
            className="icon-button"
            aria-label="刷新"
            title="刷新"
            disabled={busy || loading}
            onClick={() => {
              report('');
              void load();
            }}
          >
            <RefreshCw size={15} />
          </button>
          {canEdit && (
            <MotionButton
              className={draft && detail ? 'secondary-button' : 'run-button'}
              disabled={busy || loading}
              onClick={async (event) => {
                const el = event.currentTarget;
                if (await allowSwitch('新建')) begin(null, el);
              }}
            >
              <Plus size={14} />
              新建配置集
            </MotionButton>
          )}
        </div>
      </header>
      {error && (
        <div className="ops-banner-note" role="alert" data-tone="error">
          {error}
        </div>
      )}
      {notice && (
        <div className="ops-banner-note" role="status">
          {notice}
        </div>
      )}

      <div className="ops-split" {...directory.split}>
        <aside className="ops-card vault-sets">
          <div className="ops-toolbar">
            <strong>环境与配置集</strong>
            <small>{visible.length} 个</small>
          </div>
          {(sets.length > 5 || filter || !detail) && (
            <div className="ops-search">
              <Search size={14} />
              <input
                type="search"
                aria-label="筛选配置集"
                placeholder="按项目 / 环境搜索…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </div>
          )}
          {loading && !sets.length ? (
            <Skeleton kind="list" label="读取环境配置" />
          ) : visible.length ? (
            <div className="ops-list">
              {visible.map((item) => {
                const chosen = item.id === selectedId;
                const view = chosen && draft ? draft : item;
                return (
                  <button
                    key={item.id}
                    disabled={busy}
                    className="ops-list-item"
                    aria-current={chosen || undefined}
                    onClick={(e) => void choose(item, e.currentTarget)}
                  >
                    <Braces size={16} />
                    <span className="vault-set-text">
                      <strong>{view.name || '未命名配置集'}</strong>
                      <span>{envLabel(view.env).startsWith(view.name + ' · ') ? view.env : envLabel(view.env)}</span>
                      <small>
                        {view.entries.length} 个变量 · {view.entries.filter((row) => row.secret).length} 项敏感
                      </small>
                      {view.project && view.project !== draft?.project && <small title={view.project}>{view.project}</small>}
                    </span>
                    {chosen && (
                      <span className="ops-badge" data-tone={dirty ? 'warn' : 'accent'}>
                        {dirty ? '未保存' : canEdit ? '编辑中' : '查看中'}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="ops-empty">
              {filter ? (
                <>
                  <span>没有匹配的配置集。</span>
                  <button type="button" className="text-button" onClick={() => setFilter('')}>
                    清除筛选
                  </button>
                </>
              ) : (
                '暂无环境配置集。'
              )}
            </div>
          )}
        </aside>
        <div
          className="ops-card vault-main"
          onFocusCapture={(e) => {
            if (e.target.matches('input,select,textarea') && !e.target.matches('[type=search]')) firstEdit.current = e.target;
          }}
        >
          {draft && (
            <>
              {conflict && (
                <div className="ops-banner-note vault-conflict" data-tone="warn">
                  <strong role="status">
                    {current ? '主机配置已变更。已保留草稿，请核对后再保存。' : '主机配置已删除，已保留本地草稿供核对。'}
                  </strong>
                  {current && (
                    <details>
                      <summary>查看主机版本</summary>
                      <p>
                        {current.env} · {current.name} · {current.project}
                      </p>
                      <div className="ops-list">
                        {current.entries.map((item, i) => (
                          <code key={i}>
                            {item.key}={maskedValue(item)} · {item.note}
                          </code>
                        ))}
                      </div>
                      <button
                        className="secondary-button"
                        onClick={async () => {
                          if (
                            await confirm({
                              title: '基于主机最新版本继续编辑？',
                              context: current.name + ' · ' + current.env,
                              detail:
                                '本次只更新草稿的版本依据，主机暂不改变。\n下次保存会覆盖主机上的更改。\n未替换的掩码值沿用主机版本。',
                              confirm: '保留草稿继续编辑',
                              cancel: '返回核对',
                            })
                          )
                            setDraft({ ...draft, version: current.version, updatedAt: current.updatedAt });
                        }}
                      >
                        保留草稿继续编辑
                      </button>
                    </details>
                  )}
                </div>
              )}
              {meta && canEdit && (
                <div className="ops-form-grid vault-fields">
                  <label className="ops-field">
                    配置集名称
                    <input
                      ref={identity}
                      readOnly={busy}
                      value={draft.name}
                      maxLength={80}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      placeholder="例如：核心后端服务"
                    />
                  </label>
                  <label className="ops-field">
                    所属项目
                    <input
                      readOnly={busy}
                      value={draft.project}
                      maxLength={80}
                      onChange={(e) => setDraft({ ...draft, project: e.target.value })}
                      placeholder="项目名称"
                    />
                  </label>
                  <label className="ops-field">
                    环境标识
                    <select disabled={busy} value={draft.env} onChange={(e) => setDraft({ ...draft, env: e.target.value })}>
                      {[...new Set(['dev', 'test', 'staging', 'prod', draft.env])].map((env) => (
                        <option key={env} value={env}>
                          {envLabel(env)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {current && (
                    <button className="text-button" disabled={busy || conflict} onClick={() => void removeItem(current)}>
                      <Trash2 size={14} />
                      移除配置集
                    </button>
                  )}
                </div>
              )}
              <section className="vault-table" aria-label="变量清单">
                <div className="ops-toolbar vault-save">
                  <label className="ops-search">
                    <Search size={15} />
                    <input
                      aria-label="筛选变量"
                      type="search"
                      placeholder="搜索变量名或备注"
                      value={query}
                      onChange={(e) => {
                        resetShown();
                        search(e.target.value);
                        rows.current?.scrollTo({ top: 0 });
                      }}
                    />
                  </label>
                  <span role="status">
                    {keyTerm ? '匹配 ' + filtered.length + ' / ' : ''}
                    {draft.entries.length} 个变量 · {secrets} 项敏感
                  </span>
                  {canEdit && (
                    <div className="ops-row-actions">
                      {dirty && (
                        <button
                          className="text-button"
                          disabled={busy}
                          onClick={async () => {
                            if (await allowSwitch('载入')) {
                              resetShown();
                              setLocal(null);
                              setDotenv(null);
                              report('');
                              editMeta(false);
                              if (!sets.length) directory.returnToList();
                              else requestAnimationFrame(() => header.current?.focus());
                            }
                          }}
                        >
                          {conflict && current ? '放弃草稿并载入主机版本' : '放弃草稿'}
                        </button>
                      )}
                      <button
                        className="secondary-button"
                        disabled={busy}
                        onClick={() => {
                          resetShown();
                          search('');
                          setDraft({ ...draft, entries: [...draft.entries, { key: '', value: '', secret: false, note: '' }] });
                          focusRow(draft.entries.length);
                        }}
                      >
                        <Plus size={14} />
                        添加变量
                      </button>
                      <MotionButton
                        className="run-button"
                        busy={busy}
                        disabled={conflict || !!duplicate || !dirty}
                        onClick={async () => {
                          if (!draft.name.trim()) {
                            editMeta(true);
                            report('请填写配置集名称。', true);
                            requestAnimationFrame(() => identity.current?.focus());
                            return;
                          }
                          await saveDraft();
                        }}
                      >
                        <Save size={15} />
                        保存配置集
                      </MotionButton>
                    </div>
                  )}
                </div>
                {duplicate && (
                  <div className="ops-banner-note" role="alert" data-tone="error">
                    {duplicate}
                  </div>
                )}
                <div className="vault-grid" ref={rows} key={draft.id}>
                  {!!filtered.length ? (
                    <>
                      <div className="vault-row vault-columns" aria-hidden>
                        <span>变量名</span>
                        <span>变量值</span>
                        <span>类型</span>
                        <span>备注</span>
                      </div>
                      {filtered.map(({ entry, index }) => (
                        <EnvironmentRow
                          key={entry.id || index}
                          entry={entry}
                          index={index}
                          writable={canEdit}
                          canReveal={canReveal}
                          busy={busy || loading || !active}
                          report={report}
                          revealed={
                            canReveal && active && detail && shown?.id === draft.id && shown.row === entry
                              ? shown.value
                              : undefined
                          }
                          toggle={() => {
                            if (!(duplicate && !entry.id && entry.masked)) void toggleValue(entry);
                          }}
                          update={(row) => {
                            if (shown?.row === entry) {
                              if (row.secret && canReveal && active)
                                setShown({ id: selectedId, row, value: row.masked ? shown.value : row.value });
                              else resetShown();
                            }
                            setDraft({ ...draft, entries: draft.entries.map((item, i) => (i === index ? row : item)) });
                          }}
                          remove={() => {
                            resetShown();
                            setDraft({ ...draft, entries: draft.entries.filter((_, i) => i !== index) });
                            focusRow(Math.min(index, draft.entries.length - 2));
                          }}
                        />
                      ))}
                    </>
                  ) : (
                    <div className="ops-empty">
                      {keyTerm ? (
                        <>
                          <span>没有匹配的变量。</span>
                          <button className="text-button" onClick={() => search('')}>
                            清除筛选
                          </button>
                        </>
                      ) : (
                        '尚未添加变量。'
                      )}
                    </div>
                  )}
                </div>
                <footer className="vault-foot">
                  <span>
                    <LockKeyhole size={14} />
                    敏感值默认掩码，主机明文存储，完整配置备份包含密钥。
                  </span>
                  {dirty && <strong role="status">{changed ? changed + ' 个变量有未保存更改' : '配置集信息未保存'}</strong>}
                  {previous && (
                    <button className="text-button" disabled={busy} onClick={() => void openHistory()}>
                      <History size={14} />
                      版本历史 ({current.revisions?.length ?? 0})
                    </button>
                  )}
                </footer>
              </section>
            </>
          )}
        </div>
      </div>
      {canEdit && dotenv !== null && (
        <OpsEditor
          title="粘贴 .env 变量"
          draft={dotenv.text}
          save={importDotenv}
          saveLabel="加入配置集草稿"
          close={() => setDotenv(null)}
        >
          <p>只写入草稿，保存后才更新主机。同名变量会替换值，保留已有备注与敏感标记。</p>
          <EditorTextArea
            label=".env 内容"
            name="dotenv"
            required
            value={dotenv.text}
            onChange={(event) => setDotenv({ ...dotenv, text: event.target.value })}
          />
        </OpsEditor>
      )}

      {current && exporting && (
        <ExportDialog current={current} canReveal={canReveal} busy={busy} close={() => setExporting(false)} save={exportSet} />
      )}
      {current && compareId && <Comparison id={compareId} sets={sets} current={current} close={() => setCompareId('')} />}
      {current && historyList?.setId === current.id && (
        <HistoryDialog
          current={current}
          list={historyList}
          canEdit={canEdit}
          canReveal={canReveal}
          busy={busy}
          close={() => setHistoryList(null)}
          restore={restoreRevision}
        />
      )}
    </section>
  );
}
