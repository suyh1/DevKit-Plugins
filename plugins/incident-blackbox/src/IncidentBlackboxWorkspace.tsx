import { useActionFocus } from '../../../tool-ui/useActionFocus';
import '../../../tool-ui/Operations.css';
import { IncidentCompare } from './IncidentCompare';
import './review.css';
import { useWorkspaceDraft, type DraftSession } from '../../../sdk/workspace-draft';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, Camera, Download, RefreshCw, Trash2 } from 'lucide-react';
import { useBeforeUnload, useConfirmation } from 'devkit:v1/Confirmation';
import { useDirectoryDetail } from 'devkit:v1/useDirectoryDetail';
import SegmentedControl from 'devkit:v1/SegmentedControl';
import { MotionButton } from 'devkit:v1/Motion';
import { Modal, ModalCancel } from 'devkit:v1/forms';
import Skeleton from 'devkit:v1/Skeleton';
import { saveText } from 'devkit:v1/files';
import { opsRequest } from 'devkit:v1/operations';
import { RelatedLink, workspaceRestriction } from 'devkit:v1/related';
import { canWriteTo, type WorkspaceAccess } from '../../../sdk/contributions';

import { type SnapshotMeta, type SnapshotDetail, type Review, type TimelineEvent, dateText, filename } from './incident-view';
import ReviewConflict from './ReviewConflict';
import ReviewTimeline from './ReviewTimeline';
import WorkspaceMenu from '../../../tool-ui/WorkspaceMenu';

type ReviewPart = 'cause' | 'annotation' | 'both';
type Delivery = 'export-markdown' | 'export-bundle' | 'save-to-knowledge';

function expected(reviewedAt?: string) {
  return reviewedAt ? { expectedReview: reviewedAt } : {};
}

type IncidentDraft = {
  review: Review | null;
  capturing: { priorityService?: string; title: string; severity: SnapshotMeta['severity']; project: string } | null;
};

export default function IncidentBlackboxWorkspace({
  active,
  canEdit = true,
  canCapture = true,
  draftSession,
  ...access
}: WorkspaceAccess & {
  draftSession?: DraftSession;
  active: boolean;
  canEdit?: boolean;
  canCapture?: boolean;
}) {
  const canPublish = canEdit && canWriteTo(access, 'suyh1/documents/workspaces/knowledge');
  // A source grant can change independently of the snapshot workspace.
  // Discard old projections and request the current visible data from the service.
  const scope = JSON.stringify([
    workspaceRestriction('jar'),
    workspaceRestriction('jar', 'backend'),
    workspaceRestriction('monitor'),
    workspaceRestriction('containers'),
    access.workspaces?.containers,
  ]);
  const listVersion = useRef(0);
  const [items, setItems] = useState<SnapshotMeta[]>([]);
  const [project, selectProject] = useState('');
  const [severity, selectLevel] = useState('');
  const [eventId, selectEvent] = useState('');
  const scopeRoot = useRef<HTMLElement>(null);
  const projectsId = useId();
  const projects = [...new Set(items.map((item) => item.project).filter(Boolean))];
  const [listQuery, setListQuery] = useState('');
  const filtered = items.filter(
    (item) =>
      (!project || project === item.project) &&
      (!severity || severity === item.severity) &&
      `${item.title} ${item.project} ${item.severity}`.toLowerCase().includes(listQuery.trim().toLowerCase()),
  );
  const [restored] = useState(() => draftSession?.read<IncidentDraft>('incident-v1'));
  const [restoreDetail, showRestored] = useState(!!(canEdit && restored?.review));
  const [review, setReview] = useState<Review | null>(canEdit ? (restored?.review ?? null) : null);
  const [selection, setSelectedId] = useState(review?.id || '');
  const selectedId = review?.id ?? selection;
  const [detail, setDetail] = useState<SnapshotDetail | null>(null);
  const [conflict, setConflict] = useState<SnapshotDetail | null>(null);
  const operationEpoch = useRef(0);
  const saving = useRef(false);
  useLayoutEffect(() => {
    setConflict(null);
    return () => {
      operationEpoch.current++;
    };
  }, [active, selectedId, canEdit, canPublish, scope]);
  const [subTab, setSubTab] = useState<'timeline' | 'runtime' | 'logs' | 'keys' | 'compare'>('timeline');
  const [capturing, setCapturing] = useState<IncidentDraft['capturing']>(canCapture ? (restored?.capturing ?? null) : null);
  const selectedEvent =
    detail?.timeline.find((row) => row.id === (review?.eventId || eventId)) ??
    detail?.timeline.find((row) => row.level === 'error') ??
    detail?.timeline[0];
  const noteText = review?.note ?? '';
  const noteTag = review?.tag ?? '线索';
  const rootCauseDraft = review?.rootCause ?? detail?.rootCause ?? '';
  function editReview(change: Partial<Review>) {
    if (!detail || !canEdit || saving.current) return;
    setReview((previous) => {
      const next = { id: detail.id, basedOn: detail.reviewedAt, note: '', tag: '线索', ...previous, ...change };
      if (next.rootCause === detail.rootCause) delete next.rootCause;
      if (change.note !== undefined) next.eventId = change.note ? selectedEvent?.id : undefined;
      if (next.rootCause === undefined && !next.note) next.basedOn = detail.reviewedAt;
      return next;
    });
  }
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const returnToExport = useActionFocus(busy);
  const [error, setError] = useState('');
  const [notice, updateNotice] = useState('');
  const [created, setCreated] = useState<string>();
  function setNotice(message: string, id?: string) {
    updateNotice(message);
    setCreated(id);
  }
  const directory = useDirectoryDetail('快照列表');
  const confirm = useConfirmation();
  const dirty = canEdit && !!review && (review.rootCause !== undefined || !!review.note.trim());
  useBeforeUnload(dirty);
  useWorkspaceDraft<IncidentDraft>(
    draftSession,
    'incident-v1',
    dirty || capturing
      ? {
          resource: selectedId || 'new',
          data: { review, capturing },
          save: !capturing && detail && !busy ? () => saveDraft('both') : undefined,
        }
      : null,
  );
  useEffect(() => {
    if (!canEdit) setReview(null);
    if (!canCapture) setCapturing(null);
  }, [canEdit, canCapture]);
  const describes = (item: SnapshotMeta | SnapshotDetail) => `${dateText(item.capturedAt)} · ${item.title}`;
  function focusNote() {
    requestAnimationFrame(() =>
      scopeRoot.current
        ?.querySelector<HTMLTextAreaElement>(noteText ? 'textarea[aria-label="事件批注"]' : 'textarea[aria-label="初步根因"]')
        ?.focus(),
    );
  }
  async function allowSwitch(target?: SnapshotMeta) {
    if (!dirty) return true;
    const current = detail || items.find((item) => item.id === selectedId);
    const changes = [review?.note.trim() && '批注', review?.rootCause !== undefined && '根因'].filter(Boolean).join('、');
    const accepted = await confirm({
      title: '放弃当前故障记录草稿？',
      detail: [
        current ? describes(current) : '原快照已不可用',
        '未保存的' + changes + '将丢失。',
        target ? '切换到 ' + describes(target) : '接下来将打开现场采集窗口。',
      ].join('\n'),
      confirm: target ? '放弃并切换' : '放弃并采集',
      cancel: '返回编辑',
    });
    if (!accepted) {
      setSubTab('timeline');
      showRestored(true);
      focusNote();
    }
    return accepted;
  }
  async function choose(next: TimelineEvent) {
    if (next.id === selectedEvent?.id || busy) return;
    if (
      noteText.trim() &&
      !(await confirm({
        title: '放弃未提交的批注？',
        detail: '批注仍属于当前事件。切换后将清空本次输入，根因草稿保留。',
        confirm: '放弃并切换',
        cancel: '返回批注',
      }))
    ) {
      focusNote();
      return;
    }
    setReview((previous) => (previous ? { ...previous, note: '', eventId: undefined } : null));
    selectEvent(next.id);
  }
  function clearFilters() {
    selectLevel('');
    selectProject('');
    setListQuery('');
  }
  function back() {
    showRestored(false);
    setNotice('');
    setError('');
    directory.returnToList();
  }
  function focusBack() {
    requestAnimationFrame(() => scopeRoot.current?.querySelector<HTMLButtonElement>('.incident-back')?.focus());
  }
  async function open(item: SnapshotMeta, button: HTMLButtonElement) {
    if (item.id !== selectedId) {
      if (!(await allowSwitch(item))) return;
      setReview(null);
      selectEvent('');
      setSubTab('timeline');
    }
    showRestored(false);
    setNotice('');
    setError('');
    directory.open(button);
    setSelectedId(item.id);
    focusBack();
  }
  async function startCapture() {
    if (!(await allowSwitch())) return;
    setError('');
    setNotice('');
    setReview(null);
    setCapturing({ title: `故障现场 ${dateText(new Date().toISOString())}`, severity: 'P2', project });
  }

  const loadList = useCallback(async () => {
    const token = ++listVersion.current;
    setLoading(true);
    try {
      const res = await opsRequest<{ items: SnapshotMeta[] }>('incident-blackbox', 'get');
      if (token !== listVersion.current) return;
      setItems(res.items);
      setSelectedId((prev) => (prev && res.items.some((i) => i.id === prev) ? prev : res.items[0]?.id || ''));
      setError('');
    } catch (e) {
      if (token === listVersion.current) {
        setItems([]);
        setError((e as Error).message);
      }
    } finally {
      if (token === listVersion.current) setLoading(false);
    }
  }, []);

  useLayoutEffect(() => {
    if (active) void loadList();
    return () => {
      ++listVersion.current;
    };
  }, [active, loadList, scope]);

  useLayoutEffect(() => {
    setDetail(null);
    if (!active || !selectedId) return;
    let mounted = true;
    void opsRequest<{ snapshot: SnapshotDetail }>('incident-blackbox', 'detail', { id: selectedId })
      .then((res) => {
        if (mounted) setDetail(res.snapshot);
      })
      .catch((e) => {
        if (mounted) setError((e as Error).message);
      });
    return () => {
      mounted = false;
    };
  }, [active, selectedId, scope]);

  async function runCapture() {
    if (!capturing) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await opsRequest<{ snapshot: SnapshotDetail; items: SnapshotMeta[] }>('incident-blackbox', 'capture', {
        ...capturing,
      });
      setItems(res.items);
      setSelectedId(res.snapshot.id);
      setDetail(res.snapshot);
      setReview(null);
      setCapturing(null);
      selectEvent('');
      setSubTab('timeline');
      clearFilters();
      showRestored(true);
      focusBack();
      setNotice('现场快照已保存，日志已脱敏。');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function reviewError(error: unknown, epoch: number) {
    if (epoch !== operationEpoch.current || !detail) return;
    const message = (error as Error).message;
    setError(message);
    if (!message.includes('复盘版本已变化')) return;
    try {
      const fresh = await opsRequest<{ snapshot: SnapshotDetail }>('incident-blackbox', 'detail', { id: detail.id });
      if (epoch === operationEpoch.current) setConflict(fresh.snapshot);
    } catch (e) {
      if (epoch === operationEpoch.current) setError('无法读取当前共享版，已保留草稿。' + (e as Error).message);
    }
  }

  // Advance the baseline after each successful request. If the next one
  // fails, the session draft contains only the part that still needs saving.
  async function persistReview(snapshot: SnapshotDetail, part: ReviewPart, epoch: number) {
    if (!review || !canEdit || review.id !== snapshot.id) throw Error('无法保存这份草稿，请核对当前快照及编辑权限。');
    if (snapshot.reviewedAt && !review.basedOn) throw Error('共享复盘版本已变化。请核对恢复的草稿。');
    let base = review.basedOn ?? snapshot.reviewedAt;
    if (part !== 'annotation' && review.rootCause !== undefined) {
      const res = await opsRequest<{ snapshot: SnapshotDetail; items: SnapshotMeta[] }>('incident-blackbox', 'update-meta', {
        id: snapshot.id,
        rootCause: review.rootCause,
        ...expected(base),
      });
      if (epoch !== operationEpoch.current) return;
      snapshot = res.snapshot;
      if (base && !snapshot.reviewedAt) throw Error('主机未返回保存版本，请核对后再追加批注。');
      base = snapshot.reviewedAt;
      setDetail(snapshot);
      setItems(res.items);
      setReview((previous) =>
        previous?.note.trim() ? { ...previous, rootCause: undefined, basedOn: res.snapshot.reviewedAt } : null,
      );
      setNotice('根因结论已更新。');
    }
    if (part !== 'cause' && noteText.trim()) {
      const event = review.eventId ? snapshot.timeline.find((item) => item.id === review.eventId) : selectedEvent;
      if (review.eventId && !event) throw Error('原事件已不可用，批注未追加。请核对事件。');
      const res = await opsRequest<{ snapshot: SnapshotDetail }>('incident-blackbox', 'annotate', {
        id: snapshot.id,
        tag: noteTag,
        text: noteText,
        ...expected(base),
        ...(event && { at: event.alignedAt }),
      });
      if (epoch !== operationEpoch.current) return;
      snapshot = res.snapshot;
      setDetail(snapshot);
      setReview((previous) =>
        previous?.rootCause !== undefined
          ? { ...previous, note: '', eventId: undefined, basedOn: res.snapshot.reviewedAt }
          : null,
      );
      if (event) selectEvent(event.id);
      setNotice('时间线批注已写入。');
    }
    return snapshot;
  }

  async function saveDraft(part: ReviewPart) {
    if (!detail || busy || !active || !canEdit || saving.current) return false;
    const epoch = operationEpoch.current;
    saving.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      return !!(await persistReview(detail, part, epoch));
    } catch (error) {
      await reviewError(error, epoch);
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function adjustOffset(source: string, shiftMs: number) {
    if (!detail || !canEdit || busy || saving.current) return;
    const epoch = operationEpoch.current;
    setError('');
    setBusy(true);
    try {
      const res = await opsRequest<{ snapshot: SnapshotDetail }>('incident-blackbox', 'update-meta', {
        id: detail.id,
        ...expected(review?.basedOn ?? detail.reviewedAt),
        clockOffsets: { [source]: shiftMs },
      });
      if (epoch !== operationEpoch.current) return;
      setDetail(res.snapshot);
      setReview((previous) => previous && { ...previous, basedOn: res.snapshot.reviewedAt });
    } catch (e) {
      await reviewError(e, epoch);
    } finally {
      setBusy(false);
    }
  }

  async function deliver(action: Delivery) {
    const publish = action === 'save-to-knowledge';
    if (!detail || !active || busy || saving.current || (publish && !canPublish)) return;
    const epoch = operationEpoch.current;
    const operation = publish ? '写入知识库' : '导出';
    const target = publish ? '团队知识库 / 故障复盘' : action === 'export-bundle' ? '另存离线包 JSON' : '另存复盘 Markdown';
    const changes = [review?.rootCause !== undefined && '初步根因', noteText.trim() && '时间线批注'].filter(Boolean);
    let snapshot = detail;
    let savedOnly = false;
    saving.current = true;
    returnToExport();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (dirty || publish) {
        const time = dateText(snapshot.reviewedAt || snapshot.capturedAt);
        const accepted = await confirm({
          title: dirty ? '还有 ' + changes.length + ' 处修改未保存' : '写入团队知识库？',
          context: snapshot.title + ' · ' + target,
          detail: [
            '共享版本　' + time + ' · 已保存批注 ' + (snapshot.annotations?.length || 0) + ' 条',
            publish && '将创建文档「' + ('故障复盘：' + snapshot.title).slice(0, 120) + '」',
            dirty && '未保存　' + changes.join('、'),
            dirty &&
              noteText.trim() &&
              selectedEvent &&
              '批注事件　' + selectedEvent.source + ' · ' + dateText(selectedEvent.alignedAt),
            dirty
              ? '保存会更新团队共享记录。仅使用已保存版会保留当前草稿。'
              : '仅含当前可见的现场摘要、时间线、已保存的根因和批注。',
          ]
            .filter(Boolean)
            .join('\n'),
          confirm: dirty ? '保存后' + operation : '创建文档',
          cancel: '取消',
          alternative: dirty
            ? {
                label: publish ? '仅写入已保存版' : '仅导出已保存版',
                choose: () => {
                  savedOnly = true;
                },
              }
            : undefined,
        });
        if (!accepted || epoch !== operationEpoch.current) return;
      }
      if (dirty && !snapshot.reviewedAt) throw Error('主机未提供复盘版本，已保留草稿。请更新插件后重试。');
      if (dirty && !savedOnly) {
        const saved = await persistReview(snapshot, 'both', epoch);
        if (!saved || epoch !== operationEpoch.current) return;
        snapshot = saved;
      }
      if (dirty && !snapshot.reviewedAt) throw Error('主机未返回保存版本，请核对后重新导出。');
      const payload = {
        id: snapshot.id,
        ...expected(snapshot.reviewedAt),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      };
      const version =
        ' · 共享版本 ' +
        dateText(snapshot.reviewedAt || snapshot.capturedAt) +
        (savedOnly ? ' · 已保留 ' + changes.length + ' 处本地修改' : '');
      if (publish) {
        const result = await opsRequest<{ title: string; folder: string; documentId?: string }>('incident-blackbox', action, payload);
        if (epoch === operationEpoch.current) setNotice('已写入团队知识库 → ' + result.folder + ' → ' + result.title + version, result.documentId);
      } else {
        const res = await opsRequest<{ text: string; filename: string }>('incident-blackbox', action, payload);
        if (epoch !== operationEpoch.current) return;
        const path = await saveText(res.text, filename(snapshot.title, res.filename, action === 'export-bundle'));
        if (epoch === operationEpoch.current && path) setNotice(path + version);
      }
    } catch (error) {
      await reviewError(error, epoch);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function removeSnapshot(meta: SnapshotMeta) {
    if (
      !(await confirm({
        title: `删除故障快照「${meta.title}」？`,
        detail: describes(meta) + '\n快照、时间线和全部批注将一并删除，无法恢复。' + (dirty ? '尚未保存的草稿也将丢失。' : ''),
        confirm: '删除快照',
        cancel: '取消',
      }))
    )
      return;
    setBusy(true);
    setError('');
    try {
      const res = await opsRequest<{ items: SnapshotMeta[] }>('incident-blackbox', 'remove', { id: meta.id });
      setItems(res.items);
      setReview(null);
      const index = filtered.findIndex((item) => item.id === meta.id);
      const neighbor = filtered[index + 1] ?? filtered[index - 1];
      const next = res.items.find((item) => item.id === neighbor?.id);
      setSelectedId(next?.id || res.items[0]?.id || '');
      selectEvent('');
      focusNeighbor.current = next ? '[data-incident][aria-current=true]' : 'aside input';
      showRestored(false);
      setNotice('');
      directory.reset();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const opened = restoreDetail || directory.split?.['data-detail-open'];
  const focusNeighbor = useRef('');
  useLayoutEffect(() => {
    if (opened || busy || !focusNeighbor.current) return;
    scopeRoot.current?.querySelector<HTMLElement>(focusNeighbor.current)?.focus();
    focusNeighbor.current = '';
  }, [opened, busy, items]);
  const meta = items.find((item) => item.id === detail?.id);
  const badge = (value: SnapshotMeta['severity']) => (
    <span className="ops-badge" data-tone={value === 'P1' ? 'danger' : value === 'P2' ? 'warn' : 'accent'}>
      {value}
    </span>
  );
  return (
    <section ref={scopeRoot} data-plugin-panel="" data-fluid="" className="ops-workspace incident-surface">
      <h1 className="sr-only">故障快照与复盘</h1>
      {error && !capturing && (
        <div className="ops-banner-note" data-tone="error" role="alert">
          {error}
        </div>
      )}
      <div className="ops-split incident-review" {...directory.split} data-review={opened || undefined}>
        <aside className="incident-directory">
          <header className="ops-toolbar">
            <strong>现场快照 · {filtered.length}</strong>
            <div className="ops-row-actions">
              <button type="button" className="text-button" onClick={() => void loadList()} disabled={busy || loading}>
                <RefreshCw size={14} />
                刷新
              </button>
              {canCapture && (
                <MotionButton className="run-button" disabled={busy} onClick={() => void startCapture()}>
                  <Camera size={14} />
                  一键抓取现场快照
                </MotionButton>
              )}
            </div>
          </header>
          <div className="incident-filters">
            <input
              aria-label="筛选故障快照"
              placeholder="搜索快照或项目"
              value={listQuery}
              onChange={(event) => setListQuery(event.target.value)}
            />
            <select aria-label="筛选项目" value={project} onChange={(e) => selectProject(e.target.value)}>
              <option value="">全部项目</option>
              {projects.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <select aria-label="筛选故障级别" value={severity} onChange={(e) => selectLevel(e.target.value)}>
              <option value="">全部级别</option>
              {['P1', 'P2', 'P3', 'info'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </div>
          {loading ? (
            <Skeleton kind="list" label="读取故障快照列表" />
          ) : filtered.length ? (
            <div className="ops-card incident-index">
              {filtered.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-incident={item.id}
                  disabled={busy}
                  aria-current={item.id === selectedId}
                  onClick={(event) => void open(item, event.currentTarget)}
                >
                  <span className="ops-row-actions">
                    {badge(item.severity)}
                    <strong>{item.title}</strong>
                    {dirty && item.id === selectedId && <span className="ops-badge">草稿</span>}
                  </span>
                  <span>{item.project || '未关联项目'}</span>
                  <time>
                    {dateText(item.capturedAt)}
                    {item.eventCount !== undefined && ' · ' + item.eventCount + ' 事件'}
                  </time>
                </button>
              ))}
            </div>
          ) : (
            <div className="ops-empty">
              {listQuery.trim() || project || severity ? (
                <button type="button" className="secondary-button" onClick={clearFilters}>
                  没有匹配结果，清除筛选
                </button>
              ) : canCapture ? (
                '暂无故障快照，可选择「一键抓取现场快照」。'
              ) : (
                '暂无可见的故障快照。'
              )}
            </div>
          )}
        </aside>
        <div className="incident-detail">
          <header className="ops-toolbar">
            <div className="ops-row-actions">
              <button type="button" className="text-button incident-back" disabled={busy} onClick={back}>
                返回快照列表
              </button>
              {detail && (
                <>
                  <strong>{[detail.project, detail.title].filter(Boolean).join(' · ')}</strong>
                  {badge(detail.severity)}
                </>
              )}
            </div>
            {detail && (
              <div className="ops-row-actions">
                {canPublish && (
                  <button type="button" className="text-button" disabled={busy} onClick={() => void deliver('save-to-knowledge')}>
                    <BookOpen size={14} />
                    写入知识库
                  </button>
                )}
                <WorkspaceMenu
                  label="导出"
                  icon={<Download size={14} />}
                  disabled={busy}
                  items={[
                    { label: '导出复盘 MD', run: () => void deliver('export-markdown') },
                    { label: '导出离线包 JSON', run: () => void deliver('export-bundle') },
                  ]}
                />
                {canEdit && meta && (
                  <WorkspaceMenu
                    label="更多"
                    disabled={busy}
                    items={[
                      { label: '删除快照', danger: true, icon: <Trash2 size={14} />, run: () => void removeSnapshot(meta) },
                    ]}
                  />
                )}
              </div>
            )}
          </header>
          {notice && (
            <div className="ops-banner-note" role="status">
              {notice}
              {created && canPublish && !workspaceRestriction('knowledge') && (
                <RelatedLink page="knowledge" id={created}>查看刚创建的复盘文档</RelatedLink>
              )}
            </div>
          )}
          {review && dirty && !loading && !items.some((item) => item.id === review.id) && (
            <div role="alert" className="ops-banner-note">
              对应快照已不可用，请复制保留的根因与批注后再切换快照。
              <textarea readOnly value={[review.rootCause, review.note].filter(Boolean).join('\n')} />
            </div>
          )}
          {!detail ? (
            <div className="ops-empty">选择一份故障快照查看统一时间线与现场状态。</div>
          ) : (
            <>
              <div className="ops-toolbar">
                <SegmentedControl
                  label="快照详情视图"
                  value={subTab}
                  options={[
                    { value: 'timeline', label: '时间线 ' + detail.timeline.length },
                    { value: 'runtime', label: '现场状态' },
                    { value: 'logs', label: '脱敏日志' },
                    { value: 'keys', label: '配置键' },
                    { value: 'compare', label: '快照对照' },
                  ]}
                  onChange={(v) => setSubTab(v as typeof subTab)}
                />
                <small>
                  {[
                    detail.host.hostname,
                    [detail.host.platform, detail.host.arch].filter(Boolean).join('/'),
                    dateText(detail.capturedAt) + ' 采集',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </div>
              {active && subTab === 'compare' && (
                <div className="ops-card incident-compare">
                  <IncidentCompare key={detail.id} items={items} id={detail.id} refreshing={loading} />
                </div>
              )}
              {subTab === 'timeline' && (
                <ReviewTimeline
                  key={detail.id}
                  detail={detail}
                  selected={selectedEvent}
                  choose={choose}
                  adjust={adjustOffset}
                  error={setError}
                  canEdit={canEdit}
                  busy={busy}
                  note={noteText}
                  tag={noteTag}
                  cause={rootCauseDraft}
                  hasCauseDraft={review?.rootCause !== undefined}
                  edit={editReview}
                  add={() => saveDraft('annotation')}
                  save={() => saveDraft('cause')}
                />
              )}

              {subTab === 'runtime' && (
                <div className="ops-card incident-evidence">
                  <strong>
                    {detail.sections.services.length} 个服务 · {detail.sections.ports.length} 个监听端口
                  </strong>
                  {(detail.coverage?.ports || 0) > 120 && <p>现场端口共 {detail.coverage?.ports} 项，收录前 120 项。</p>}
                  <details open>
                    <summary>应用服务 ({detail.sections.services.length})</summary>
                    <pre className="ops-pre">
                      {detail.sections.services.length
                        ? detail.sections.services
                            .map((s) => `${s.name} [${s.kind}] ${s.running ? `运行中 PID=${s.pid}` : '未运行'}`)
                            .join('\n')
                        : '无已登记服务'}
                    </pre>
                  </details>
                  <details open>
                    <summary>监控状态 ({detail.sections.monitors.length})</summary>
                    <pre className="ops-pre">
                      {detail.sections.monitors.length
                        ? detail.sections.monitors
                            .map((m) => `${m.name} (${m.target}) -> ${m.status}${m.latencyMs != null ? ` ${m.latencyMs}ms` : ''}`)
                            .join('\n')
                        : '无监控项'}
                    </pre>
                  </details>
                  <details>
                    <summary>容器快照 ({detail.sections.containers.length})</summary>
                    <pre className="ops-pre">
                      {detail.sections.containers.length
                        ? detail.sections.containers.map((c) => `${c.name} (${c.image}) · ${c.status || c.state}`).join('\n')
                        : '无容器数据'}
                    </pre>
                  </details>
                  <details>
                    <summary>本机监听端口 ({detail.sections.ports.length})</summary>
                    <pre className="ops-pre">
                      {detail.sections.ports
                        .map((p) => `${p.protocol} ${p.address}:${p.port}  PID=${p.pid}  ${p.process}`)
                        .join('\n') || '无'}
                    </pre>
                  </details>
                </div>
              )}

              {subTab === 'logs' && (
                <div className="ops-card incident-evidence">
                  <p>
                    已采集 {detail.sections.logSnippets.length} 份脱敏日志，现场共 {detail.sections.services.length}{' '}
                    个可见服务。每份最多读取末尾 60 行。
                  </p>
                  {detail.sections.logSnippets.map((snip, idx) => (
                    <details key={idx} open>
                      <summary>{snip.source}（已脱敏）</summary>
                      <pre className="ops-pre">{snip.text}</pre>
                    </details>
                  ))}
                </div>
              )}
              {subTab === 'keys' && (
                <div className="ops-card incident-evidence">
                  <details open>
                    <summary>环境配置键摘要（绝不包含明文密钥 · {detail.sections.envSets.length} 套）</summary>
                    <pre className="ops-pre">
                      {detail.sections.envSets
                        .map((s) => `[${s.env}] ${s.name}: ${s.keys.map((k) => k.key + (k.secret ? '(密钥)' : '')).join(', ')}`)
                        .join('\n') || '无配置集'}
                    </pre>
                  </details>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {active && conflict && detail && conflict.id === detail.id && (
        <ReviewConflict
          latest={conflict}
          draft={canEdit ? review : null}
          close={() => setConflict(null)}
          accept={() => {
            setDetail(conflict);
            setReview((previous) => previous && { ...previous, basedOn: conflict.reviewedAt });
            setConflict(null);
            setError('');
            setNotice(dirty ? '已读取共享版本，草稿仍保留。核对后请重新保存或导出。' : '已读取共享版本，请重新核对。');
          }}
        />
      )}
      {capturing && (
        <Modal
          title="抓取故障现场黑匣子快照"
          closeLabel="关闭"
          close={() => setCapturing(null)}
          draft={capturing}
          busy={busy}
          feedback={error}
          footer={
            <footer>
              <ModalCancel>取消</ModalCancel>
              <MotionButton className="run-button" busy={busy} onClick={() => void runCapture()}>
                立即采集现场
              </MotionButton>
            </footer>
          }
        >
          <div className="ops-form-grid">
            <label className="ops-field full">
              故障标题
              <input
                maxLength={120}
                value={capturing.title}
                onChange={(e) => setCapturing({ ...capturing, title: e.target.value })}
              />
            </label>
            <label className="ops-field">
              关联项目
              <input
                list={projectsId}
                maxLength={80}
                value={capturing.project}
                onChange={(e) => setCapturing({ ...capturing, project: e.target.value })}
                placeholder="输入或选择项目"
              />
              <datalist id={projectsId}>
                {projects.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </datalist>
            </label>
            <label className="ops-field">
              严重级别与影响范围
              <select
                value={capturing.severity}
                onChange={(e) => setCapturing({ ...capturing, severity: e.target.value as SnapshotMeta['severity'] })}
              >
                <option value="P1">P1（严重故障）</option>
                <option value="P2">P2（主要异常）</option>
                <option value="P3">P3（一般排查）</option>
                <option value="info">日常巡检快照</option>
              </select>
            </label>
            <label className="ops-field full">
              优先采集日志的服务名称（可选）
              <input
                value={capturing.priorityService ?? ''}
                onChange={(e) => setCapturing({ ...capturing, priorityService: e.target.value })}
                placeholder="完整服务名"
              />
              <small>按现有授权采集本机状态和监控。日志最多 4 个服务，每个读取末尾 60 行并脱敏。</small>
            </label>
          </div>
        </Modal>
      )}
    </section>
  );
}
