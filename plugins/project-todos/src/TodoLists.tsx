import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Check,
  Code2,
  Search,
  MoreHorizontal,
  Download,
  FileText,
  Link2,
  ListPlus,
  ListTree,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  FloatingDetails,
  TextInput,
  Skeleton,
  SegmentedControl,
  useBeforeUnload,
  useConfirmation,
  readText,
  saveText,
  fileShareRequest,
  publishedShares,
  todoRequest,
  Modal,
  ModalCancel,
  ModalForm,
  RelatedLink,
  useRelatedCreation,
  useWorkspaceFeedback,
  useWorkspaceGuard,
  openWorkspaceLink,
  ResourceLink,
  useWorkspaceResource,
  workspaceModules,
  tools,
} from './todo-plugin-api';
import type { FileShareState, TodoDocument } from './planning-share-api';
import type { TodoEditorHandle, TodoLineEdit } from './TodoTextEditor';
import TodoOutline, { needsTodoFollowUp } from './TodoOutline';
import TodoSyntaxActions from './TodoSyntaxActions';
type ToolId = string;
import { available, type Providers } from '../../../sdk/contributions';
import { parseTodo, updateTodoLine, todoDateKey, todoReferences, todoStorageLimit, todoTaskTitle } from '../shared/todo-text.mjs';
import type { TodoModel, TodoReference } from '../shared/todo-text.mjs';
import { CurrentTask, TodoBoard, TodoProgress } from './TodoBoard';
import { initialTask, stagesOf, taskAt } from './todo-stages';
import './todo-lists.css';
import './todo-board.css';

const TodoTextEditor = lazy(() => import('./TodoTextEditor'));
type Draft = { base: TodoDocument; body: string };
type SettingsDraft = { current?: TodoDocument; name: string; published: boolean; reference?: string; imported?: string };
export type TodoRecovery = {
  dirty?: boolean;
  exportDraft?: { name: string; text: string; notice: string };
  draft: Draft | null;
  settings: SettingsDraft | null;
};
export default function TodoLists({
  active,
  portal = false,
  canEdit = !portal,
  onOpenTool,
  recovery,
  seed,
  consumeSeed,
  workspaces,
  tools: toolProviders,
}: {
  active: boolean;
  portal?: boolean;
  canEdit?: boolean;
  onOpenTool?: (tool: ToolId) => void;
  recovery?: TodoRecovery;
  workspaces?: Providers;
  tools?: Providers;
  seed?: { text: string };
  consumeSeed?: () => void;
}) {
  const guard = useWorkspaceGuard();
  const feedback = useWorkspaceFeedback();
  const [documents, setDocuments] = useState<TodoDocument[] | null>(null),
    [selectedId, setSelected] = useState(recovery?.draft?.base.id ?? '');
  const [draft, setDraft] = useState<Draft | null>(recovery?.draft ?? null),
    [settings, setSettings] = useState<SettingsDraft | null>(recovery?.settings ?? null);
  const [error, setError] = useState(''),
    [formError, setFormError] = useState(''),
    [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false),
    [outline, setOutline] = useState(false),
    [line, setLine] = useState(1);
  const editorLayout = useRef<HTMLDivElement>(null);
  const outlineButton = useRef<HTMLButtonElement>(null);
  function compactOutline() {
    return (editorLayout.current?.clientWidth || 0) < 940 || board;
  }
  function closeOutline() {
    setOutline(false);
    outlineButton.current?.focus();
  }
  useEffect(() => {
    if (outline && compactOutline())
      editorLayout.current?.querySelector<HTMLElement>('.td-outline input, .td-outline button')?.focus();
  }, [outline]);
  const [jumpTo, setJumpTo] = useState(0);
  const [mode, changeMode] = useState<'board' | 'list' | 'source'>('board');
  const [filter, filterBy] = useState('all');
  const [search, query] = useState('');
  const board = mode === 'board';
  const sourceMode = mode === 'source';
  const [preserved, keep] = useState('');
  function clearFilter() {
    filterBy('all');
    query('');
  }
  const [today, setToday] = useState(() => todoDateKey());
  const [editor, setEditor] = useState<TodoEditorHandle | null>(null);
  const importInput = useRef<HTMLInputElement>(null),
    sequence = useRef(0);
  const referenceSequence = useRef(0);
  const applied = useRef(''),
    resource = useWorkspaceResource('project-todos');
  const confirm = useConfirmation();
  const saved = selectedId ? documents?.find((item) => item.id === selectedId) : documents?.[0];
  const sheet = saved ?? draft?.base ?? documents?.[0];
  useEffect(() => {
    clearFilter();
    keep('');
    setOutline(false);
  }, [sheet?.id]);
  const text = draft?.body ?? sheet?.body ?? '';
  const dirty = !!(draft && draft.body !== draft.base.body);
  const outdated = dirty && saved?.revision !== draft.base.revision;
  const [snapshot, setSnapshot] = useState<{ body: string; model: TodoModel }>();
  const model = useMemo(() => (snapshot?.body === text ? snapshot.model : parseTodo(text)), [text, snapshot]);
  useBeforeUnload(dirty);
  useEffect(() => {
    if (recovery) {
      recovery.draft = draft;
      recovery.settings = settings;
      recovery.dirty = !!settings || (!!draft && draft.base.body !== draft.body);
      recovery.exportDraft = recovery.dirty
        ? {
            text: draft?.body ?? settings?.imported ?? settings?.current?.body ?? '',
            name: (draft?.base.name || settings?.name || '待办草稿') + '.todo',
            notice: '已保留了未保存的编辑。重新启用待办清单后可继续编辑。',
          }
        : undefined;
    }
  }, [recovery, draft, settings]);
  useEffect(() => {
    if (!dirty && !settings && !busy) return;
    const protect = (event: Event) => {
      if ((event as CustomEvent).detail?.id === 'project-todos') event.preventDefault();
    };
    window.addEventListener('devkit-plugin-before-remove', protect);
    return () => window.removeEventListener('devkit-plugin-before-remove', protect);
  }, [dirty, settings, busy]);

  const previous = useRef<{ generation?: string; portal: boolean; documents: TodoDocument[] } | null>(null);
  const changes = useCallback(
    async (action: string, value?: unknown) => {
      const prior = previous.current?.portal === portal ? previous.current : null;
      const cached = new Map(prior?.documents.map((item) => [item.id, item]));
      const known = Object.fromEntries([...cached].map(([id, item]) => [id, item.revision]));
      const result = await todoRequest(portal, action, { ...(value as object), known, generation: prior?.generation });
      const documents = result.documents.map((item) => {
        if ('body' in item) return item;
        const old = cached.get(item.id);
        if (!old || item.revision !== old.revision) throw new Error('清单版本已变化，请刷新。');
        return old;
      });
      return { ...result, portal, documents };
    },
    [portal],
  );
  const refresh = useCallback(() => {
    setError('');
    const request = ++sequence.current;
    void changes('get').then(
      (result) => {
        if (request !== sequence.current) return;
        previous.current = result;
        setDocuments(result.documents);
      },
      (failure) => {
        if (request === sequence.current) setError(failure.message);
      },
    );
  }, [changes]);
  useEffect(() => {
    if (active) refresh();
  }, [active, refresh]);
  useEffect(() => {
    if (!active) return;
    setToday(todoDateKey());
    const timer = setInterval(() => setToday(todoDateKey()), 60_000);
    return () => {
      clearInterval(timer);
      ++referenceSequence.current;
    };
  }, [active]);

  async function discard(title = '切换清单？', target = '') {
    if (!dirty) return true;
    const destination = title.startsWith('导入')
      ? (target ? '来源文件　' + target : '来源　总览中的任务') + '\n确认后进入新清单的导入设置。'
      : title.startsWith('新建')
        ? '进入新清单设置，原清单已保存的文本保留。'
        : title.startsWith('载入')
          ? '本地　放弃当前未保存的文本。\n主机　重新读取最新保存的正文。'
          : '将载入「' + target + '」在主机上保存的版本。';
    return confirm({
      title,
      context: (draft?.base.name || '当前清单') + ' · 未保存的编辑将丢失',
      detail: destination,
      confirm: '放弃编辑',
      cancel: '继续编辑',
    });
  }
  const consumed = useRef<typeof seed>(undefined);
  useEffect(() => {
    if (!active || !canEdit || !documents || busy || settings || !seed || consumed.current === seed) return;
    consumed.current = seed;
    consumeSeed?.();
    void discard('导入总览中的任务？').then((allow) => {
      if (allow) setSettings({ name: '待办清单', published: false, imported: seed.text });
    });
  }, [active, canEdit, documents, busy, settings, seed, consumeSeed]);
  async function select(id: string, target = 0) {
    if (sheet?.id !== id) {
      if (!(await discard('切换清单？', documents?.find((item) => item.id === id)?.name))) return;
      setDraft(null);
      setSelected(id);
      setLine(1);
      setError('');
      setMessage('');
    }
    setJumpTo(target);
  }
  const selectRef = useRef(select);
  selectRef.current = select;
  useEffect(() => {
    if (!resource) {
      applied.current = '';
      return;
    }
    if (!active || !documents || resource === applied.current) return;
    applied.current = resource;
    const [id, number] = resource.split(':');
    if (documents.some((item) => item.id === id)) void selectRef.current(id, /^\d+$/.test(number || '') ? Number(number) : 0);
    else setError('链接中的清单已移除，或当前访客无权访问。');
  }, [active, documents, resource]);
  useEffect(() => {
    if (jumpTo && editor) {
      editor.jump(jumpTo);
      setJumpTo(0);
    }
  }, [jumpTo, editor, sheet?.id]);

  async function request(action: string, value: unknown, success: string, closeSettings = false) {
    if (!canEdit || busy) return;
    ++sequence.current;
    setBusy(true);
    setMessage('');
    setError('');
    setFormError('');
    try {
      const result = await changes(action, value);
      previous.current = result;
      ++sequence.current;
      setDocuments(result.documents);
      const updated = result.documents.find((item) => item.id === result.selectedId);
      if (action === 'create' && updated) {
        setSelected(updated.id);
        setDraft(null);
        setLine(1);
      } else if (action === 'remove') {
        const deleted = documents?.findIndex((item) => item.id === sheet?.id) ?? 0;
        setSelected((result.documents[deleted] ?? result.documents[0])?.id ?? '');
        setDraft(null);
        setLine(1);
        setJumpTo(0);
      } else if (action === 'save') setDraft(null);
      else if (action === 'settings' && updated) setDraft((current) => current && { ...current, base: updated });
      if (closeSettings) closeSettingsForm();
      setMessage(success);
    } catch (failure) {
      (closeSettings ? setFormError : setError)((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function save() {
    if (!draft || !dirty || outdated) return;
    void request('save', { id: draft.base.id, revision: draft.base.revision, body: draft.body }, '已保存');
  }
  function edit(body: string, change?: TodoLineEdit) {
    if (!sheet || !canEdit) return;
    setSnapshot((current) => {
      if (!change) return;
      // Several CodeMirror transactions may precede the next React commit.
      const previous = current?.body === change.previous ? current.model : text === change.previous ? model : undefined;
      const next = previous && updateTodoLine(previous, change.number, change.text);
      return next ? { body, model: next } : undefined;
    });
    if (selectedId !== sheet.id) setSelected(sheet.id);
    setDraft((current) => {
      const base = current?.base ?? sheet;
      return body === base.body ? null : { base, body };
    });
    setMessage('');
  }
  const finishCreation = useRelatedCreation('project-todos', active && !!documents && canEdit && !busy, (_from, share) => {
    if (share) {
      const name = share.replace(/[\[\]\r\n]/g, ' ').trim();
      if (name) void newList(`[[共享:${name}]]`);
    }
  });
  function closeSettingsForm() {
    setSettings(null);
    finishCreation();
  }
  async function newList(reference?: string) {
    if (!(await discard('新建清单前放弃编辑？'))) {
      if (reference) finishCreation();
      return;
    }
    setFormError('');
    setSettings({ name: '', published: portal, reference });
  }
  async function importList(file?: File) {
    if (!file || !canEdit || busy) return;
    setBusy(true);
    try {
      const { text } = await readText(file, { maxBytes: todoStorageLimit, maxCharacters: todoStorageLimit });
      if (text.includes('\0')) throw new Error('请导入纯文本清单。');
      const size = new TextEncoder().encode(JSON.stringify(text.replace(/\r\n?/g, '\n'))).byteLength;
      if (size > todoStorageLimit) throw new Error('导入内容超过 16 MB 的存储上限。');
      if (!(await discard('导入其他清单？', file.name))) return;
      setError('');
      setFormError('');
      setSettings({
        name: file.name.replace(/\.(?:todos?|tasks?|taskpaper|txt|md)$/i, '').slice(0, 120) || '导入清单',
        published: portal,
        imported: text,
      });
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function exportList() {
    if (!sheet) return;
    const name =
      sheet.name
        .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
        .replace(/[. ]+$/, '')
        .slice(0, 120) || 'TODO';
    try {
      setMessage(await saveText(text, `${name}.todo`));
    } catch (failure) {
      setError((failure as Error).message);
    }
  }
  async function clearDraft() {
    if (!(await discard('载入主机版本？'))) return;
    setDraft(null);
    setSettings(null);
    refresh();
  }
  async function remove(current: TodoDocument) {
    const detail =
      '清单正文和归档将永久删除。' +
      (dirty ? '未保存的编辑也会丢失。' : '') +
      (current.published ? '\n共享工作台将同时移除此清单。' : '');
    if (!(await confirm({ title: '删除清单？', context: current.name, detail, confirm: '删除清单', cancel: '保留清单' }))) return;
    await request('remove', { id: current.id, revision: current.revision }, '已删除清单');
  }

  async function openReference(reference: Pick<TodoReference, 'kind' | 'name'>) {
    const request = ++referenceSequence.current;
    if (reference.kind === 'tool') {
      const query = reference.name.toLowerCase();
      const module = workspaceModules.find((item) => item.id === query || item.name.toLowerCase() === query);
      if (module) {
        if (!available(workspaces, module.id)) (portal ? feedback : setMessage)('引用的栏目当前不可用。');
        else if (guard(module.id)) openWorkspaceLink(module.id);
        return;
      }
      const tool = tools.find((item) => item.id === query || item.name.toLowerCase() === query);
      if (!onOpenTool) feedback('此工具可在 DevKit 桌面端打开。');
      else if (tool && available(toolProviders, tool.id)) onOpenTool(tool.id);
      else setMessage(`找不到工具“${reference.name}”。`);
      return;
    }
    if (!guard('file-shares')) return;
    try {
      const { shares } = await (portal ? publishedShares() : fileShareRequest<FileShareState>('get'));
      if (request !== referenceSequence.current) return;
      const exact = shares.find((item) => item.id === reference.name);
      const matches = exact ? [exact] : shares.filter((item) => item.name === reference.name);
      if (matches.length === 1) openWorkspaceLink('file-shares', matches[0].id);
      else
        (portal ? feedback : setMessage)(
          matches.length ? '存在同名共享，请在引用中填写共享 ID。' : '共享不存在，或当前访客无权访问。',
        );
    } catch (failure) {
      if (request === referenceSequence.current) setMessage((failure as Error).message);
    }
  }

  const { open, done, archived, followUps } = useMemo(() => {
    let open = 0,
      done = 0,
      archived = 0,
      followUps = 0;
    for (const task of model.tasks) {
      if (!todoTaskTitle(task)) continue;
      if (task.archived) archived++;
      else if (task.status !== 'open') done++;
      else {
        open++;
        if (needsTodoFollowUp(task, today)) followUps++;
      }
    }
    return { open, done, archived, followUps };
  }, [model.tasks, today]);
  const stages = useMemo(() => stagesOf(model), [model]);
  const selected = taskAt(model, line);
  const current = board ? (selected && !selected.archived && todoTaskTitle(selected) ? selected : initialTask(model)) : undefined;
  const focusLine = current?.line ?? line;
  const anchor = board && current && current.resume?.line !== line ? current.line : line;
  const checks = taskAt(model, focusLine)?.checks ?? [];
  const canAddChild = model.tasksByLine.has(anchor) || model.resumesByLine.has(anchor);
  const locked = busy || !canEdit;
  function reveal(number: number) {
    setLine(number);
    requestAnimationFrame(() => {
      const item = taskAt(model, number);
      const node = editorLayout.current?.querySelector<HTMLButtonElement>('[data-line="' + (item?.line ?? number) + '"]');
      node?.focus({ preventScroll: true });
      node?.scrollIntoView({ block: 'nearest' });
    });
  }
  function view(next: typeof mode, number = anchor) {
    changeMode(next);
    if (next === 'board') {
      const task = taskAt(model, number) ?? initialTask(model);
      if (task) reveal(task.line);
    } else if (board || number !== line) setJumpTo(number);
    else editor?.focus();
  }
  function jump(number: number) {
    if (compactOutline()) setOutline(false);
    const task = taskAt(model, number);
    if (board && task && !task.archived && todoTaskTitle(task)) {
      clearFilter();
      reveal(number);
    } else view(board ? 'list' : mode, number);
  }
  function insert(command: 'new' | 'child') {
    if (!editor || locked) return;
    editor.run(command, board ? anchor : undefined);
    if (board) {
      changeMode('list');
      requestAnimationFrame(() => editor.focus());
    }
  }
  function dismissAction(event: React.MouseEvent<HTMLDivElement>) {
    if (!(event.target as HTMLElement).closest('button')) return;
    const menu = event.currentTarget.closest('details');
    if (menu) {
      menu.open = false;
      menu.querySelector('summary')?.focus({ preventScroll: true });
    }
  }
  function check(number: number) {
    const task = model.tasksByLine.get(number);
    editor?.run(task?.status === 'cancelled' ? 'cancelled' : 'done', number);
  }
  function syntaxFocus(number: number) {
    if (!board) {
      editor?.jump(number);
      return;
    }
    if (!taskAt(model, number)) view('list', number);
    else {
      clearFilter();
      reveal(number);
    }
  }
  const writeActions =
    canEdit && sheet ? (
      <TodoSyntaxActions
        editableCount={open + done}
        taskCount={open + done + archived}
        active={active}
        key={sheet.id}
        model={model}
        editor={editor}
        line={anchor}
        onFocusLine={syntaxFocus}
        locked={locked}
        portal={portal}
        workspaces={workspaces}
      />
    ) : null;

  return (
    <section
      className="td-workspace"
      data-board={board}
      onKeyDown={(event) => {
        if (board && dirty && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
          event.preventDefault();
          save();
        }
        if (
          outline &&
          event.key === 'Escape' &&
          !event.defaultPrevented &&
          !(event.target as HTMLElement).closest('dialog,[popover]')
        ) {
          event.preventDefault();
          closeOutline();
        }
      }}
    >
      <h1 className="sr-only">待办清单</h1>
      <header className="td-heading td-sheet-head">
        <div className="td-heading-left">
          {sheet && documents ? (
            <>
              <h2 className="sr-only">{sheet.name}</h2>
              <aside className="td-documents" aria-label="清单文档">
                <label className="td-document-picker">
                  <select
                    aria-label="切换清单"
                    value={sheet.id}
                    title={sheet.name}
                    disabled={busy}
                    onChange={(e) => void select(e.target.value)}
                  >
                    {!documents.some((item) => item.id === sheet.id) && <option value={sheet.id}>{sheet.name}（草稿）</option>}
                    {documents.map((item) => (
                      <option value={item.id} key={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
              </aside>
              <small className="td-sharing" data-shared={sheet.published}>
                {portal ? (canEdit ? '共享 · 可编辑' : '共享 · 只读') : sheet.published ? '已发布到共享工作台' : '仅本机'}
              </small>
              {canEdit && (
                <button
                  type="button"
                  className="text-button"
                  disabled={busy || outdated}
                  onClick={() => {
                    setFormError('');
                    setSettings({ current: sheet, name: sheet.name, published: sheet.published });
                  }}
                >
                  <Settings2 size={14} />
                  清单设置
                </button>
              )}
              <FloatingDetails className="td-sheet-tools" panelTitle="清单操作">
                <summary aria-label="清单操作" title="清单操作">
                  <MoreHorizontal size={18} />
                </summary>
                <div className="td-menu" onClickCapture={dismissAction}>
                  {canEdit && (
                    <button className="td-secondary" type="button" disabled={busy} onClick={() => void newList()}>
                      <Plus size={15} />
                      新建清单
                    </button>
                  )}
                  <button className="td-secondary" type="button" onClick={refresh} disabled={busy}>
                    <RefreshCw size={15} />
                    刷新清单
                  </button>
                  {canEdit && (
                    <button className="td-delete" type="button" disabled={busy || outdated} onClick={() => void remove(sheet)}>
                      <Trash2 size={15} />
                      删除清单
                    </button>
                  )}
                </div>
              </FloatingDetails>
            </>
          ) : (
            <>
              <strong>清单</strong>
              <button className="td-icon" type="button" aria-label="刷新清单" title="刷新清单" onClick={refresh} disabled={busy}>
                <RefreshCw size={16} />
              </button>
            </>
          )}
        </div>
        <div className="td-actions">
          {canEdit && (
            <button
              className="text-button"
              type="button"
              disabled={!documents || busy}
              onClick={() => importInput.current?.click()}
              title="选择 .todo、.todos、.task、.tasks、.taskpaper、.txt 或 .md 纯文本文件（16 MB 以内）"
            >
              <Upload size={15} />
              导入清单
            </button>
          )}
          {sheet && (
            <button
              className="text-button"
              type="button"
              title={dirty ? '导出当前草稿为 .todo 文件' : '导出当前清单为 .todo 文件'}
              onClick={() => void exportList()}
            >
              <Download size={15} />
              {dirty ? '导出草稿' : '导出清单'}
            </button>
          )}
          {sheet &&
            canEdit &&
            (dirty ? (
              <>
                <small>草稿 · 未保存</small>
                <button className="td-primary" type="button" disabled={busy || outdated} onClick={save}>
                  <Save size={15} />
                  保存
                </button>
              </>
            ) : (
              <span className="td-saved">
                <Check size={15} />
                已保存
              </span>
            ))}
          {canEdit &&
            (!sheet ? (
              <button className="td-primary" type="button" disabled={!documents || busy} onClick={() => void newList()}>
                <Plus size={15} />
                新建清单
              </button>
            ) : (
              <button className="td-primary" type="button" disabled={locked || !editor} onClick={() => insert('new')}>
                <Plus size={15} />
                新任务
              </button>
            ))}
        </div>
      </header>
      {canEdit && (
        <input
          ref={importInput}
          type="file"
          hidden
          aria-label="选择清单文件"
          accept=".todo,.todos,.task,.tasks,.taskpaper,.txt,.md,text/plain"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            void importList(file);
          }}
        />
      )}
      {!documents && !error && <Skeleton kind="list" label="正在读取清单…" />}
      {error && (
        <p className="td-alert" role="alert">
          {error}
          {dirty && !outdated && (
            <button type="button" onClick={() => void clearDraft()} disabled={busy}>
              载入主机版本
            </button>
          )}
        </p>
      )}
      {outdated && (
        <section className="td-conflict">
          <header>
            <strong role="status">
              {saved ? '主机上的清单已变更。' : '主机上的清单已移除。'}
              {preserved === String(saved?.revision) ? '已保留编辑，可导出草稿。' : '本地草稿尚未保存。'}
            </strong>
            <div className="td-actions">
              <button className="td-secondary" disabled={busy} onClick={() => keep(String(saved?.revision))}>
                保留本地草稿
              </button>
              <button className="td-secondary" disabled={busy} onClick={() => void clearDraft()}>
                载入主机版本
              </button>
            </div>
          </header>
          <div className="td-comparison">
            <div>
              <h3>本地草稿 · {draft.base.name}</h3>
              <pre tabIndex={0}>{draft.body}</pre>
            </div>
            <div>
              <h3>主机版本 · {saved?.name ?? '已移除'}</h3>
              <pre tabIndex={0}>{saved?.body ?? '当前无可载入的正文。'}</pre>
            </div>
          </div>
        </section>
      )}
      {documents && (
        <div className="td-shell">
          {sheet ? (
            <div className="td-sheet">
              <div className="td-toolbar td-command-bar" role="group" aria-label="任务操作">
                <SegmentedControl
                  label="清单视图"
                  value={mode}
                  options={[
                    { label: '分组', value: 'board' },
                    { label: '清单', value: 'list' },
                    { label: '源码', value: 'source' },
                  ]}
                  onChange={(value) => view(value === 'board' || value === 'list' ? value : 'source')}
                />
                <FloatingDetails className="td-operations">
                  <summary>更多操作</summary>
                  <div className="td-menu" onClickCapture={dismissAction}>
                    {canEdit && (
                      <fieldset>
                        <legend>修改任务</legend>
                        {!board && (
                          <button type="button" disabled={locked || !editor || !canAddChild} onClick={() => insert('child')}>
                            <ListPlus size={15} />
                            添加子任务
                          </button>
                        )}
                        <button
                          type="button"
                          title="Alt+D"
                          disabled={locked || !editor || (!model.tasksByLine.has(focusLine) && !model.checks.has(focusLine))}
                          onClick={() => editor?.run('done', board ? focusLine : undefined)}
                        >
                          <Check size={15} />
                          完成
                        </button>
                        <button
                          type="button"
                          title="Alt+C"
                          disabled={locked || !editor || !model.tasksByLine.has(focusLine)}
                          onClick={() => editor?.run('cancelled', board ? focusLine : undefined)}
                        >
                          <X size={15} />
                          取消
                        </button>
                        <button
                          type="button"
                          title="Ctrl/⌘+Shift+A"
                          disabled={locked || !editor || !done}
                          onClick={() => editor?.run('archive')}
                        >
                          <Archive size={15} />
                          归档
                        </button>
                      </fieldset>
                    )}
                    <fieldset>
                      <legend>查看</legend>
                      <button
                        type="button"
                        title="Alt+O"
                        disabled={!editor || !todoReferences(model.lines[focusLine - 1] ?? '').length}
                        onClick={() => editor?.run('open-reference', board ? focusLine : undefined)}
                      >
                        <Link2 size={15} />
                        打开引用
                      </button>
                      <button
                        type="button"
                        title="查看原始语法"
                        aria-pressed={sourceMode}
                        onClick={() => view(sourceMode ? 'list' : 'source')}
                      >
                        <Code2 size={15} />
                        {sourceMode ? '返回清单' : '查看源码'}
                      </button>
                    </fieldset>
                  </div>
                </FloatingDetails>
                <FloatingDetails className="td-shortcuts">
                  <summary aria-label="语法与快捷键">语法</summary>
                  <div>
                    <dl>
                      <dt>任务与日期</dt>
                      <dd>
                        <code>☐ 待办 @today @due(2026-12-01)</code>
                      </dd>
                      <dt>子任务</dt>
                      <dd>
                        在任务或续做点下缩进写 <code>☐ 子任务</code>，可逐层拆分、单独完成
                      </dd>
                      <dt>验收条件</dt>
                      <dd>
                        任务下缩进 <code>? ZIP 能解压</code>。方框可点击勾选
                      </dd>
                      <dt>续做点</dt>
                      <dd>
                        记录停在哪里或回来从哪接上，例如 <code>:: 续做 已测管理员，下次从只读账号开始</code>
                      </dd>
                      <dt>自定义视图</dt>
                      <dd>
                        <code>:: 视图 待验收 @tag(验收) @state(open)</code>
                      </dd>
                      <dt>工作台引用</dt>
                      <dd>
                        <code>[[共享:发布材料]]</code> 、<code>[[工具:日志中心]]</code> 或 <code>[[工具:JSON 格式化]]</code>。
                        <RelatedLink page="file-shares">查找文件共享</RelatedLink>
                      </dd>
                      <dt>等待回访</dt>
                      <dd>
                        <code>@wait(小周) @review(2026-12-04)</code>
                      </dd>
                      <dt>前置任务</dt>
                      <dd>
                        前置任务写 <code>@id(build)</code>，当前任务写 <code>@after(build)</code>
                      </dd>
                      <dt>周期任务</dt>
                      <dd>
                        <code>@repeat(每周一)</code>。支持每天、每周、每周几、每月和每月几日
                      </dd>
                      <dt>分组默认</dt>
                      <dd>
                        分组下缩进 <code>:: 分组默认 @验收 @owner(小周)</code>
                      </dd>
                    </dl>
                    <strong>键盘快捷键</strong>
                    <p>
                      <kbd>Ctrl/⌘+Enter</kbd> 切换任务符号　<kbd>Alt+D</kbd> 完成或勾选验收　<kbd>Alt+C</kbd> 取消
                    </p>
                    <p>
                      <kbd>Alt+S</kbd> 开始　<kbd>Alt+O</kbd> 打开引用　<kbd>Ctrl/⌘+Shift+A</kbd> 归档　<kbd>Ctrl/⌘+S</kbd> 保存
                    </p>
                  </div>
                </FloatingDetails>
                {board && (
                  <div className="td-board-filters">
                    <label>
                      <Search size={15} />
                      <input
                        type="search"
                        aria-label="搜索任务"
                        placeholder="搜索任务"
                        value={search}
                        onChange={(event) => query(event.target.value)}
                      />
                    </label>
                    <select aria-label="任务状态" value={filter} onChange={(e) => filterBy(e.target.value)}>
                      <option value="all">全部状态</option>
                      <option value="open">待办</option>
                      <option value="closed">已结束</option>
                      <option value="resume">有续做点</option>
                      <option value="cancelled">已取消</option>
                    </select>
                  </div>
                )}
                <button
                  ref={outlineButton}
                  type="button"
                  aria-expanded={outline}
                  aria-pressed={outline}
                  onClick={() => setOutline((value) => !value)}
                >
                  <ListTree size={15} />
                  大纲
                </button>
              </div>
              {(!board || !current) && writeActions}
              <TodoProgress groups={stages} closed={done} open={open} go={jump} />
              <div
                ref={editorLayout}
                className="td-editor-layout"
                data-outline={outline}
                data-board={board}
                data-inspector={!!current}
              >
                {board && (
                  <>
                    <TodoBoard
                      groups={stages}
                      query={search}
                      mode={filter}
                      current={current}
                      locked={locked || !editor}
                      clear={clearFilter}
                      check={check}
                      pick={(number) => {
                        setLine(number);
                        if (compactOutline()) setOutline(false);
                      }}
                      edit={(number) => view('source', number)}
                    />
                    {current && (
                      <CurrentTask
                        current={current}
                        locked={locked || !editor}
                        activeLine={line}
                        canEdit={canEdit}
                        check={check}
                        child={() => insert('child')}
                        edit={(number) => view('source', number)}
                        openRef={(ref) => void openReference(ref)}
                        tools={writeActions}
                      />
                    )}
                  </>
                )}
                <div className="td-document" hidden={board}>
                  <Suspense fallback={<Skeleton kind="editor" label="正在加载编辑器…" />}>
                    <TodoTextEditor
                      key={sheet.id}
                      editorRef={setEditor}
                      body={text}
                      readOnly={locked}
                      sourceMode={sourceMode}
                      onChange={edit}
                      onSave={save}
                      onLine={setLine}
                      onOpenReference={(reference) => void openReference(reference)}
                      onNotice={setMessage}
                      onConfirmCompletion={(count) =>
                        confirm({
                          title: '有验收条件尚未勾选',
                          detail: `仍有 ${count} 项验收条件未勾选。可以继续验收，也可以将任务标为完成。`,
                          confirm: '仍然完成',
                          cancel: '继续验收',
                        })
                      }
                      onArchive={(count) => setMessage(count ? `已移入归档 ${count} 项，保存后生效。` : '没有可归档的任务。')}
                    />
                  </Suspense>
                </div>
                {outline && <TodoOutline key={sheet.id} model={model} today={today} jump={jump} close={closeOutline} />}
              </div>
              <footer className="td-status" data-compact={board && !message && !followUps && !archived}>
                <span>{open} 待办</span>
                <span>{done} 已结束</span>
                <span>{archived} 已归档</span>
                {checks.length > 0 && (
                  <span>
                    验收 {checks.filter((check) => check.checked).length}/{checks.length}
                  </span>
                )}
                {followUps > 0 && <span className="td-follow-up">{followUps} 项回访到期</span>}
                <span className="td-line-number">第 {board ? anchor : line} 行</span>
                <span role="status">{message || (dirty ? '未保存' : portal && !canEdit ? '只读' : '已保存')}</span>
              </footer>
            </div>
          ) : (
            <div className="td-empty">
              <FileText size={22} />
              <h2>{portal ? '暂无已发布的清单' : '从一份清单开始'}</h2>
              {canEdit && (
                <p>
                  新建清单，或导入已有的 <code>.todo</code> 文件。
                </p>
              )}
              {message && <p role="status">{message}</p>}
            </div>
          )}
        </div>
      )}
      {settings && (
        <Modal
          title={settings.current ? '清单设置' : settings.imported !== undefined ? '导入清单' : '新建清单'}
          closeLabel="关闭清单设置"
          description={settings.imported === undefined ? undefined : '将作为一份新清单导入，原清单保持不变。'}
          active={active}
          close={closeSettingsForm}
          draft={{ name: settings.name, published: settings.published }}
          busy={busy}
          className="td-settings-dialog"
        >
          <ModalForm
            footer={
              <footer className="pc-form-footer">
                <ModalCancel />
                <button className="run-button" disabled={busy}>
                  {settings.imported !== undefined ? '导入' : '保存'}
                </button>
              </footer>
            }
            className="td-settings"
            onSubmit={(event) => {
              event.preventDefault();
              void request(
                settings.current ? 'settings' : 'create',
                {
                  id: settings.current?.id,
                  revision: settings.current?.revision,
                  name: settings.name,
                  published: settings.published,
                  body: settings.imported ?? (settings.reference ? `待办:\n- 查看共享资料 ${settings.reference}\n` : undefined),
                },
                settings.current ? '清单设置已保存' : settings.imported !== undefined ? '清单已导入' : '清单已创建',
                true,
              );
            }}
          >
            {settings.reference && (
              <p>
                清单将包含引用 <code>{settings.reference}</code>
              </p>
            )}
            <label className="pc-field">
              清单名称
              <TextInput
                required
                maxLength={120}
                value={settings.name}
                onChange={(event) => setSettings({ ...settings, name: event.target.value })}
              />
            </label>
            {!portal && (
              <label className="pc-check">
                <input
                  role="switch"
                  className="liquid-toggle"
                  type="checkbox"
                  checked={settings.published}
                  onChange={(event) => setSettings({ ...settings, published: event.target.checked })}
                />
                发布到共享工作台
              </label>
            )}
            <small>
              {settings.published ? '保存在主机，并发布到共享工作台。访问权限沿用共享设置。' : '仅保存在本机，访客不可见。'}
            </small>
            {settings.current?.published && <ResourceLink page="project-todos" id={settings.current.id} />}
            {formError && (
              <p className="td-alert" role="alert">
                {formError}
              </p>
            )}
          </ModalForm>
        </Modal>
      )}
    </section>
  );
}
