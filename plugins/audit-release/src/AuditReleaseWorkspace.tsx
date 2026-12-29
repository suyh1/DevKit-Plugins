import '../../../tool-ui/Operations.css';
import { useDraftEditor, type DraftSession } from '../../../sdk/workspace-draft';
import { useConfirmation } from 'devkit:v1/Confirmation';
import ReleaseBoard from './ReleaseBoard';
import { type Queue, laneOf, releaseBoard, statusOf } from './release-board';
import FloatingDetails from 'devkit:v1/FloatingDetails';
import './review.css';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, CircleAlert, CircleHelp, Clock3, Plus, RefreshCw, Search, Trash2, Users } from 'lucide-react';
import SegmentedControl from 'devkit:v1/SegmentedControl';
import { MotionButton } from 'devkit:v1/Motion';
import { Modal, ModalCancel } from 'devkit:v1/forms';
import { auditAction, auditOutcome } from 'devkit:v1/audit';
import { workspaceModules } from 'devkit:v1/catalog';
import { useWorkspaceResource } from 'devkit:v1/navigation';
import { RelatedLink } from 'devkit:v1/related';
import Skeleton from 'devkit:v1/Skeleton';
import { opsRequest } from 'devkit:v1/operations';
import { available, type WorkspaceAccess } from '../../../sdk/contributions';

import { copyText } from 'devkit:v1/clipboard';
import { MembersDialog, ReviewPanel, type ReleaseTicket, type Member, type ReviewAccess } from './ReleaseReview';

type AuditEntry = { at: string; visitor?: string; action: string; detail?: string; outcome: string };

function viewport(element: HTMLElement | null) {
  for (let node = element?.parentElement; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
  }
  return document.scrollingElement;
}

export default function AuditReleaseWorkspace({
  active,
  draftSession,
  canEdit = true,
  access: grants,
  portal = false,
  workspaces,
}: WorkspaceAccess & {
  draftSession?: DraftSession;
  active: boolean;
  canEdit?: boolean;
  access?: Readonly<Record<string, boolean>>;
  portal?: boolean;
}) {
  const modules = workspaceModules.filter((item) => available(workspaces, item.id));
  const resource = useWorkspaceResource('audit-release');
  const auditSearch = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<'releases' | 'audit'>(resource === 'audit' ? 'audit' : 'releases');
  const [releases, setReleases] = useState<ReleaseTicket[]>([]);
  const [access, setAccess] = useState<ReviewAccess>();
  const [members, setMembers] = useState<Member[]>([]);
  const [managing, manage] = useState(false);
  const [mode, setMode] = useState<Queue>(resource === 'pending' ? 'pending' : 'board');
  const [mine, setMine] = useState(false);
  const [identity, setIdentity] = useState('');
  const [detail, setDetail] = useState(false);
  const boardRoot = useRef<HTMLElement>(null);
  const queueButton = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const resume = useRef({ y: 0, ticket: '' });
  const focusTarget = useRef<'detail' | 'board' | 'queue' | null>(null);
  const writable = canEdit && !access?.readOnly;
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [auditQuery, setAuditQuery] = useState('');
  const [editing, setEditing] = useDraftEditor<ReleaseTicket>(draftSession, 'audit-release-v1', canEdit);
  const [releaseFilter, filterReleases] = useState('');
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const confirm = useConfirmation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useLayoutEffect(() => {
    if (!active) return;
    if (resource === 'audit') setTab('audit');
    if (resource === 'pending') {
      setTab('releases');
      setDetail(false);
      setMode('pending');
      setMine(false);
      filterReleases('');
      focusTarget.current = 'queue';
    }
  }, [active, resource]);
  useLayoutEffect(() => {
    if (active && resource === 'audit' && tab === 'audit') auditSearch.current?.focus();
  }, [active, resource, tab]);
  const requestVersion = useRef(0);
  const initialized = useRef(false);
  const saving = useRef(false);
  const latestQuery = useRef('');
  latestQuery.current = auditQuery;
  const load = useCallback(async (query = '', initial = false, auditOnly = false) => {
    const version = ++requestVersion.current;
    if (initial || !initialized.current) setLoading(true);
    else setSearching(true);
    try {
      const data = await opsRequest<{
        releases: ReleaseTicket[];
        audit: AuditEntry[];
        reviewAccess?: ReviewAccess;
        members?: Member[];
      }>('audit-release', 'get', { query, ...(auditOnly && { view: 'audit' }) });
      if (version !== requestVersion.current) return;
      if (auditOnly) {
        setAudit(data.audit);
        setError('');
        return;
      }
      initialized.current = true;
      setAccess(data.reviewAccess);
      setMembers(data.members ?? []);
      setReleases(data.releases);
      setAudit(data.audit);
      setSelectedId((prev) => (data.releases.some((row) => row.id === prev) ? prev : ''));
      setError('');
    } catch (e) {
      if (version === requestVersion.current) setError((e as Error).message);
    } finally {
      if (version === requestVersion.current) {
        setLoading(false);
        setSearching(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    const delay = initialized.current ? 180 : 0;
    const timer = window.setTimeout(() => {
      void load(auditQuery, !initialized.current, initialized.current);
    }, delay);
    return () => {
      window.clearTimeout(timer);
      requestVersion.current++;
    };
  }, [active, load, auditQuery]);

  useEffect(() => {
    if (!active) initialized.current = false;
  }, [active]);

  const review = access && {
    ...access,
    submit: access.submit && writable,
    review: access.review && (!portal || grants?.['review-release'] === true),
  };
  const reviewers = members.filter((m) => m.review && m.active);
  const filterSelf = !!review?.review && mode === 'pending' && mine;
  const reviewer = filterSelf && (!access?.desktop || reviewers.some((m) => m.name === identity)) ? identity.trim() : '';
  const board = useMemo(() => releaseBoard(releases, releaseFilter, reviewer), [releases, releaseFilter, reviewer]);
  const current = detail ? releases.find((row) => row.id === selectedId) : undefined;
  useLayoutEffect(() => {
    if (!active || tab !== 'releases' || loading || !focusTarget.current) return;
    const target = focusTarget.current;
    focusTarget.current = null;
    if (target === 'queue') {
      queueButton.current?.focus();
      return;
    }
    if (target === 'detail') {
      viewport(back.current)?.scrollTo({ top: 0 });
      back.current?.focus({ preventScroll: true });
      return;
    }
    const { ticket, y } = resume.current;
    const node = Array.from(boardRoot.current?.querySelectorAll<HTMLButtonElement>('[data-ticket]') ?? []).find(
      (el) => el.dataset.ticket === ticket,
    );
    viewport(boardRoot.current)?.scrollTo({ top: y });
    if (node) {
      node.focus({ preventScroll: true });
      node.scrollIntoView({ block: 'nearest' });
    } else queueButton.current?.focus();
  }, [active, tab, loading, detail, current, mode, selectedId]);
  function showTicket(ticket: ReleaseTicket) {
    if (!current) resume.current = { y: viewport(boardRoot.current)?.scrollTop ?? 0, ticket: ticket.id };
    resume.current.ticket = ticket.id;
    setSelectedId(ticket.id);
    setDetail(true);
    focusTarget.current = 'detail';
  }
  function openBoard(id = selectedId) {
    setNotice('');
    setError('');
    setDetail(false);
    setSelectedId(id);
    resume.current.ticket = id;
    focusTarget.current = 'board';
  }
  function all() {
    setMode('board');
    setMine(false);
    focusTarget.current = 'queue';
  }
  function reset() {
    filterReleases('');
    all();
    queueButton.current?.focus();
  }
  function locate(ticket: ReleaseTicket, result: ReleaseTicket[]) {
    const lane = laneOf(ticket);
    if ((mode === 'pending' && lane !== 'pending') || (mode === 'history' && lane !== 'history' && !ticket.history?.length))
      setMode('board');
    if (lane === 'history') setMode('history');
    if (!releaseBoard(result, releaseFilter).groups[lane].some((row) => row.id === ticket.id)) filterReleases('');
    if (ticket.id !== current?.id || ticket.status !== current.status || editing) showTicket(ticket);
  }
  const moduleIndex = new Map(
    modules.flatMap(
      (item) =>
        [
          [item.id, item],
          [item.name, item],
        ] as const,
    ),
  );
  const editable = writable && current && !current.legacy && !['released', 'rolled-back'].includes(current.status);

  async function sendReview(action: string, ticket: ReleaseTicket, input: { name: string; password: string; comment: string }) {
    if (saving.current) return;
    saving.current = true;
    requestVersion.current++;
    setSearching(false);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await opsRequest<{ releases: ReleaseTicket[]; audit: AuditEntry[] }>('audit-release', action, {
        ...input,
        query: latestQuery.current,
        id: ticket.id,
        revision: ticket.revision,
        sequence: ticket.sequence,
        digest: ticket.history?.at(-1)?.digest,
      });
      setReleases(result.releases);
      setAudit(result.audit);
      const updated = result.releases.find((item) => item.id === ticket.id);
      if (updated) {
        locate(updated, result.releases);
        setNotice(updated.title + ' · 修订 ' + updated.revision + ' · ' + statusOf(updated).label);
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function exportTicket(ticket: ReleaseTicket) {
    try {
      await copyText(JSON.stringify(ticket, null, 2));
      setNotice('已将「' + ticket.title + '」及复核历史导出为 JSON 并复制到剪贴板。');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function removeRelease(ticket: ReleaseTicket) {
    if (
      !(await confirm({
        title: '删除发布单？',
        detail: ticket.title + '\n这张发布单及其核查清单将无法恢复，审计日志仍会保留。',
        confirm: '删除发布单',
        cancel: '取消',
      }))
    )
      return;
    if (saving.current) return;
    saving.current = true;
    requestVersion.current++;
    setSearching(false);
    setBusy(true);
    setError('');
    try {
      const data = await opsRequest<{ releases: ReleaseTicket[]; audit: AuditEntry[] }>('audit-release', 'remove', {
        query: latestQuery.current,
        id: ticket.id,
        revision: ticket.revision,
        sequence: ticket.sequence,
      });
      const { draft, pending, approved } = board.groups;
      const shown = [...draft, ...pending, ...approved],
        index = shown.findIndex((row) => row.id === ticket.id);
      setReleases(data.releases);
      setAudit(data.audit);
      openBoard((shown[index + 1] ?? shown[index - 1])?.id ?? '');
      setNotice('已删除发布单「' + ticket.title + '」。');
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function saveRelease(ticket: ReleaseTicket) {
    if (saving.current) return;
    saving.current = true;
    requestVersion.current++;
    setSearching(false);
    setBusy(true);
    setError('');
    try {
      const data = await opsRequest<{ releases: ReleaseTicket[]; audit: AuditEntry[] }>('audit-release', 'upsert', {
        ...ticket,
        history: undefined,
        status: 'draft',
        query: latestQuery.current,
      });
      setReleases(data.releases);
      setEditing(null);
      setAudit(data.audit);
      const saved = ticket.id ? data.releases.find((row) => row.id === ticket.id) : data.releases[0];
      if (saved) {
        if (!ticket.id) {
          setMode('board');
          filterReleases('');
        }
        locate(saved, data.releases);
      }
      setNotice('发布单已保存。');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const actions = (
    <>
      {access?.desktop && !portal && writable && (
        <button className="text-button" disabled={busy} onClick={() => manage(true)}>
          <Users size={15} />
          复核成员
        </button>
      )}
      <FloatingDetails className="ar-help">
        <summary className="text-button">
          <CircleHelp size={15} />
          流程说明
        </summary>
        <div className="ar-info">
          <strong>分人复核</strong>
          <p>桌面管理员为每人签发独立口令。提交发布单快照后，由另一名获授权成员核准或退回。修改内容须重新提交。</p>
          <p>提交人可登记实际发布和回退。核准仅针对本单，无法拦截外部部署。</p>
        </div>
      </FloatingDetails>
    </>
  );
  const inAudit = tab === 'audit';
  const activeQueue = mode !== 'board';
  const countDone = current?.checklist.filter((item) => item.done).length ?? 0;

  return (
    <section data-plugin-panel="" data-fluid="" className="ops-workspace ar-workspace">
      <h1 className="sr-only">发布单与操作审计中心</h1>
      <header className="ops-toolbar ar-top">
        <SegmentedControl
          label="发布与审计视图"
          value={tab}
          options={[
            { value: 'releases', label: `发布单 (${releases.length})` },
            { value: 'audit', label: `操作审计日志 (${audit.length})` },
          ]}
          onChange={(v) => {
            setNotice('');
            setTab(v as 'releases' | 'audit');
          }}
        />
        <div className="ar-tools">
          {(inAudit || !current) && (
            <div className="ops-search">
              <Search size={15} />
              {inAudit ? (
                <input
                  key="audit"
                  ref={auditSearch}
                  type="search"
                  aria-label="筛选审计日志"
                  placeholder="按操作人、模块、动作或状态筛选…"
                  value={auditQuery}
                  onChange={(e) => setAuditQuery(e.target.value)}
                />
              ) : (
                <input
                  key="board"
                  type="search"
                  aria-label="搜索发布单"
                  placeholder="按标题、项目或版本查找"
                  value={releaseFilter}
                  onChange={(e) => filterReleases(e.target.value)}
                />
              )}
            </div>
          )}
          {!inAudit && !current && (
            <button
              ref={queueButton}
              className="secondary-button"
              aria-pressed={mode === 'pending'}
              onClick={() => (mode === 'pending' ? all() : setMode('pending'))}
            >
              <Clock3 size={15} />
              待审 ({board.pending})
            </button>
          )}
          <button
            className="icon-button"
            onClick={() => void load(auditQuery)}
            disabled={busy || searching}
            aria-label="刷新"
            title="刷新"
          >
            <RefreshCw size={16} />
          </button>
          {!inAudit && writable && (
            <MotionButton
              className="run-button"
              disabled={busy || loading}
              onClick={() => {
                setError('');
                setNotice('');
                setEditing({
                  id: '',
                  title: '',
                  version: '',
                  project: '',
                  gitRef: 'main',
                  status: 'draft',
                  rollbackPlan: '',
                  notes: '',
                  checklist: [
                    { id: 'c1', label: '核对 Git 提交与构建产物', module: 'git', done: false },
                    { id: 'c2', label: '核对环境配置与密钥变更', module: 'env-vault', done: false },
                    { id: 'c3', label: '替换应用服务并验证监控健康', module: 'jar', done: false },
                  ],
                  updatedAt: '',
                });
              }}
            >
              <Plus size={15} />
              新建发布单
            </MotionButton>
          )}
        </div>
      </header>

      {!inAudit && mode === 'pending' && !loading && !review?.review && (
        <div role="status" className="ops-banner-note">仅可查看已授权的发布单。复核需具名成员权限。</div>
      )}
      {managing && active && access?.desktop && !portal && writable && (
        <MembersDialog
          members={members}
          update={setMembers}
          close={() => {
            manage(false);
            void load(auditQuery, false, true);
          }}
        />
      )}
      {access?.readOnly && (
        <div className="ops-banner-note" role="alert">
          当前版本只能查看和导出发布记录，请使用兼容版本处理复核。
        </div>
      )}
      {error && !editing && (
        <div className="ops-banner-note" data-tone="error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="ops-banner-note" role="status">
          {notice}
        </div>
      )}

      {loading ? (
        <Skeleton kind="list" label="加载发布与审计数据" />
      ) : !inAudit ? (
        <div className="ops-split audit-review">
          {!current ? (
            <aside ref={boardRoot} aria-label="发布单列表">
              {activeQueue && (
                <div className="ar-filter-bar">
                  <button className="text-button" onClick={all}>
                    <ArrowLeft size={15} />
                    全部发布单
                  </button>
                  <strong>{mode === 'pending' ? '待审队列' : '发布与回退记录'}</strong>
                  {mode === 'pending' && review?.review && (
                    <>
                      <label>
                        <input
                          type="checkbox"
                          className="form-check"
                          checked={mine}
                          onChange={(e) => setMine(e.target.checked)}
                        />{' '}
                        待我复核
                      </label>
                      {mine && (
                        <label className="ops-field">
                          复核成员
                          {access?.desktop ? (
                            <select value={reviewer} onChange={(e) => setIdentity(e.target.value)}>
                              <option value="">选择成员</option>
                              {reviewers.map((m) => (
                                <option key={m.id} value={m.name}>
                                  {m.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              maxLength={48}
                              value={identity}
                              placeholder="填写本人姓名"
                              onChange={(e) => setIdentity(e.target.value)}
                            />
                          )}
                        </label>
                      )}
                    </>
                  )}
                </div>
              )}
              <ReleaseBoard
                board={board}
                mode={mode}
                selected={selectedId}
                mineMissing={filterSelf && !reviewer}
                query={releaseFilter}
                reset={reset}
                history={() => {
                  if (mode === 'history') all();
                  else {
                    setMode('history');
                    viewport(boardRoot.current)?.scrollTo({ top: 0 });
                    focusTarget.current = 'queue';
                  }
                }}
                open={(ticket) => {
                  setNotice('');
                  setError('');
                  showTicket(ticket);
                }}
              >
                {actions}
              </ReleaseBoard>
            </aside>
          ) : (
            <article className="ops-card ar-detail">
              <div className="ops-toolbar">
                <button className="text-button ops-directory-back" ref={back} onClick={() => openBoard()} disabled={busy}>
                  <ArrowLeft size={15} />
                  返回{mode === 'history' ? '记录' : mode === 'pending' ? '待审队列' : '发布单列表'}
                </button>
                <div className="ops-row-actions">
                  <button className="text-button" onClick={() => void exportTicket(current)}>
                    导出 JSON 到剪贴板
                  </button>
                  {editable && (
                    <button
                      className="secondary-button"
                      disabled={busy}
                      onClick={() => {
                        setError('');
                        setEditing({ ...current, history: undefined, checklist: current.checklist.map((c) => ({ ...c })) });
                      }}
                    >
                      编辑发布单
                    </button>
                  )}
                  {editable && current.status === 'draft' && !current.history?.length && (
                    <button className="text-button" disabled={busy} onClick={() => void removeRelease(current)}>
                      <Trash2 size={14} />
                      删除
                    </button>
                  )}
                </div>
              </div>
              <div className="ar-headline">
                <h2>{current.title}</h2>
                <span className="ops-badge" data-tone={statusOf(current).tone}>
                  {statusOf(current).label}
                </span>
                <strong>修订 {current.revision || 1}</strong>
              </div>
              <small>
                {[current.project, current.version, current.gitRef].filter(Boolean).join(' · ')}　更新于{' '}
                {new Date(current.updatedAt).toLocaleString('zh-CN', { hour12: false })}（{current.updatedBy || '本机'}）
              </small>
              <div className="ar-facts">
                <section>
                  <strong>
                    发版核查清单 ({countDone}/{current.checklist.length})
                  </strong>
                  {!current.checklist.length && <small>暂无核查项。</small>}
                  <div className="ar-checks">
                    {[...current.checklist]
                      .sort((a, b) => Number(a.done) - Number(b.done))
                      .map((item) => {
                        const module = moduleIndex.get(item.module || '');
                        return (
                          <div key={item.id} className="ar-check" data-done={item.done}>
                            <label>
                              <input
                                type="checkbox"
                                className="form-check"
                                disabled={!editable || current.status !== 'draft' || busy || searching}
                                checked={item.done}
                                onChange={(e) =>
                                  void saveRelease({
                                    ...current,
                                    checklist: current.checklist.map((c) =>
                                      c.id === item.id ? { ...c, done: e.target.checked } : c,
                                    ),
                                  })
                                }
                              />
                              <span>{item.label}</span>
                            </label>
                            {module && <RelatedLink page={module.id}>{module.name}</RelatedLink>}
                          </div>
                        );
                      })}
                  </div>
                </section>
                <section>
                  <details open>
                    <summary>回滚预案</summary>
                    <pre className="ops-pre">{current.rollbackPlan || '尚未填写'}</pre>
                  </details>
                  {current.notes && (
                    <details open>
                      <summary>发布说明</summary>
                      <pre className="ops-pre">{current.notes}</pre>
                    </details>
                  )}
                </section>
              </div>
              {active && (
                <ReviewPanel
                  key={current.id + '-' + current.sequence}
                  ticket={current}
                  busy={busy}
                  send={sendReview}
                  access={review}
                />
              )}
              <div className="ar-end">{actions}</div>
            </article>
          )}
        </div>
      ) : (
        <div className="ops-card ar-audit">
          <div className="ops-toolbar">
            <strong role="status">
              {searching ? '筛选中…' : (auditQuery.trim() ? '命中 ' : '共 ') + audit.length + ' 条审计事件'}
            </strong>
            <small>显示最近最多 250 条</small>
          </div>
          {audit.length ? (
            <div className="ops-table-wrap">
              <table className="ops-table">
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>操作者</th>
                    <th>模块与动作</th>
                    <th>详情</th>
                    <th>结果</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.map((entry, idx) => (
                    <tr key={idx}>
                      <td>
                        <small>{entry.at ? new Date(entry.at).toLocaleString('zh-CN', { hour12: false }) : '-'}</small>
                      </td>
                      <td>{entry.visitor || '共享口令 / 本机'}</td>
                      <td>{auditAction(entry.action)}</td>
                      <td>
                        {(entry.detail?.length ?? 0) > 64 ? (
                          <details>
                            <summary>查看操作详情</summary>
                            <pre className="ops-pre">{entry.detail}</pre>
                          </details>
                        ) : (
                          entry.detail || '-'
                        )}
                      </td>
                      <td>
                        <span className="ops-badge" data-tone={entry.outcome === 'ok' ? 'ok' : 'danger'}>
                          {entry.outcome === 'ok' ? <CheckCircle2 size={13} /> : <CircleAlert size={13} />}
                          {auditOutcome(entry.outcome)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ops-empty">暂无匹配的审计记录。</div>
          )}
        </div>
      )}

      {editing && (
        <Modal
          title={editing.id ? '编辑发布单' : '新建发布单'}
          closeLabel="关闭"
          close={() => setEditing(null)}
          draft={editing}
          busy={busy}
          feedback={error}
          wide
          footer={
            <footer>
              <ModalCancel />
              {(error || editing.status !== 'draft') && editing.id && writable && (
                <button
                  className="secondary-button"
                  disabled={busy}
                  onClick={() =>
                    void saveRelease({ ...editing, id: '', revision: undefined, sequence: undefined, status: 'draft' })
                  }
                >
                  另存为新草稿
                </button>
              )}
              <MotionButton className="run-button" busy={busy} disabled={!writable} onClick={() => void saveRelease(editing)}>
                保存发布单
              </MotionButton>
            </footer>
          }
        >
          <div className="ops-form-grid ar-editor">
            {editing.id && (
              <div className="ops-banner-note full" role="status">
                修订 {editing.revision || 1} · {statusOf(editing).label}
                {editing.status !== 'draft' && '。修改内容后须重新提交复核。另存为新草稿可保留原单与历史。'}
              </div>
            )}
            <label className="ops-field">
              发布单标题
              <input
                maxLength={120}
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                placeholder="例如：订单中心 v3.2.0 生产发版"
              />
            </label>
            <label className="ops-field">
              版本号
              <input
                maxLength={40}
                value={editing.version}
                onChange={(e) => setEditing({ ...editing, version: e.target.value })}
                placeholder="v3.2.0"
              />
            </label>
            <label className="ops-field">
              关联项目
              <input
                maxLength={80}
                value={editing.project}
                onChange={(e) => setEditing({ ...editing, project: e.target.value })}
              />
            </label>
            <label className="ops-field">
              Git 分支 / Tag
              <input maxLength={80} value={editing.gitRef} onChange={(e) => setEditing({ ...editing, gitRef: e.target.value })} />
            </label>
            <label className="ops-field full">
              回滚预案
              <textarea
                maxLength={2000}
                value={editing.rollbackPlan}
                onChange={(e) => setEditing({ ...editing, rollbackPlan: e.target.value })}
                placeholder="服务备份回退步骤与 Nginx 恢复说明…"
              />
            </label>
            <label className="ops-field full">
              变更备注
              <textarea
                maxLength={4000}
                value={editing.notes}
                onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
              />
            </label>
            <div className="ops-field full">
              <strong>发版核查清单 ({editing.checklist.length})</strong>
              <div className="ar-check-fields">
                {editing.checklist.map((item, idx) => (
                  <div key={item.id || idx} className="ops-row-actions ar-edit-check">
                    <input
                      type="checkbox"
                      aria-label={'已核查第 ' + (idx + 1) + ' 项'}
                      checked={item.done}
                      onChange={(event) =>
                        setEditing({
                          ...editing,
                          checklist: editing.checklist.map((c, i) => (i === idx ? { ...c, done: event.target.checked } : c)),
                        })
                      }
                    />
                    <textarea
                      rows={1}
                      maxLength={500}
                      aria-label={'第 ' + (idx + 1) + ' 项说明'}
                      placeholder="核查项说明"
                      value={item.label}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          checklist: editing.checklist.map((c, i) => (i === idx ? { ...c, label: e.target.value } : c)),
                        })
                      }
                    />
                    <select
                      aria-label={'第 ' + (idx + 1) + ' 项关联栏目'}
                      value={modules.find((module) => module.name === item.module || module.id === item.module)?.id ?? ''}
                      onChange={(event) =>
                        setEditing({
                          ...editing,
                          checklist: editing.checklist.map((c, i) => (i === idx ? { ...c, module: event.target.value } : c)),
                        })
                      }
                    >
                      <option value="">无关联栏目</option>
                      {modules.map((module) => (
                        <option key={module.id} value={module.id}>
                          {module.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={'删除核查项 ' + (idx + 1)}
                      onClick={(event) => {
                        const root = event.currentTarget.closest('.ar-check-fields');
                        requestAnimationFrame(() => {
                          const fields = root?.querySelectorAll('textarea');
                          (fields?.[idx] ?? fields?.[idx - 1] ?? root?.querySelector('button'))?.focus();
                        });
                        setEditing({
                          ...editing,
                          checklist: editing.checklist.filter((_, i) => i !== idx),
                        });
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="text-button"
                  onClick={(event) => {
                    const root = event.currentTarget.parentElement;
                    setEditing({
                      ...editing,
                      checklist: [
                        ...editing.checklist,
                        { id: `c-${Date.now()}-${editing.checklist.length}`, label: '', module: '', done: false },
                      ],
                    });
                    requestAnimationFrame(() =>
                      root?.querySelector<HTMLTextAreaElement>('.ar-edit-check:last-of-type textarea')?.focus(),
                    );
                  }}
                >
                  <Plus size={13} />
                  添加核查项
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
