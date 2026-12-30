import { Fragment, useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen, GitBranch, History, ArrowRight, Pencil, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { Modal } from 'devkit:v1/forms';
import WorkspaceMenu from '../../../tool-ui/WorkspaceMenu';
import { opsRequest } from 'devkit:v1/operations';
import { remoteAccess } from 'devkit:v1/remote';
import HostPathPicker, { type RemoteDirectory } from 'devkit:v1/HostPathPicker';
import { useConfirmation } from 'devkit:v1/Confirmation';
import { useInputSeed, type InputSeed } from 'devkit:v1/useInputSeed';
import { copyText } from 'devkit:v1/clipboard';
import { pathSuffix } from 'devkit:v1/PathSummary';
import Skeleton from 'devkit:v1/Skeleton';
import { parse, selectionProblem } from '../service/rules.mjs';
import './workspace.css';

const modes = {
  prefix: '地址前缀替换',
  host: '域名或 IP 替换',
  group: '组织路径替换',
  protocol: '协议转换',
  template: '自定义模板',
  rename: '仅修改远端名称',
};
type Mode = keyof typeof modes;
const examples: Record<Mode, string[]> = {
  prefix: ['https://old.example.com/team/', 'git@new.example.com:group/'],
  host: ['old.example.com', 'new.example.com'],
  group: ['team/subgroup', 'newteam/subgroup'],
  protocol: ['https', 'ssh'],
  rename: [],
  template: ['https://old.example.com/team/', 'git@new.example.com:group/{path}'],
};
type Rule = {
  root: string;
  name: string;
  remote: string;
  nextRemote: string;
  recursive: boolean;
  mode: Mode;
  from?: string;
  to: string;
  sshUser?: string;
};
const empty: Rule = {
  root: '',
  name: '',
  remote: '',
  nextRemote: '',
  recursive: true,
  mode: 'prefix',
  from: undefined,
  to: '',
  sshUser: '',
};
type Row = {
  relative: string;
  remote?: string;
  nextRemote?: string;
  old?: string;
  next?: string;
  push?: string;
  reason?: string;
  state?: string;
  pending?: boolean;
  editedFilter?: string;
};
type Batch = {
  id: string;
  actor: string;
  time: number;
  total: number;
  done: number;
  pending: number;
  undo: boolean;
  root: string;
  remote: string;
};
type Info = {
  roots: { name: string; id: string; personal?: boolean }[];
  targets: string[];
  rules: Rule[];
  history: Batch[];
};
type Result = {
  expires?: number;
  id?: string;
  root?: string;
  remote?: string;
  rows: Row[];
  undo?: boolean;
  remotes?: string[];
  ignored?: number;
  skipped?: number;
  time?: number;
  retry?: boolean;
};
type Props = {
  active: boolean;
  portal?: boolean;
  canModify?: boolean;
  canUndo?: boolean;
  seed?: InputSeed;
  visitor?: string;
};
const request = <T,>(action: string, input?: unknown) => opsRequest<T>('git-remote-batch', action, input);
const states: Record<string, string> = {
  waiting: '未执行',
  pending: '待核对',
  uncertain: '请核对',
  done: '成功',
  failed: '失败',
};
const usable = (r: Row) => !!r.next && !r.reason && !r.state;
const rowKey = (row: Row) => JSON.stringify([row.relative, row.remote]);
const pageSize = 30;

function sourceValue(url: string, mode: Mode) {
  if (mode === 'rename') return '';
  try {
    const { protocol, server, path, base } = parse(url);
    if (mode === 'host') return server;
    if (mode === 'protocol') return protocol;
    const parent = path.slice(0, path.lastIndexOf('/') + 1);
    return mode === 'group' ? parent.slice(0, -1) : base + parent;
  } catch {
    return '';
  }
}

// Keep address components together when they fit on a line.
function Address({ value, previous }: { value: string; previous?: string }) {
  const split = /(?<=[:/])(?!\/)/;
  const parts = value.split(split),
    before = previous?.split(split);
  let suffix = 0;
  while (before && suffix < parts.length && suffix < before.length && before.at(-1 - suffix) === parts.at(-1 - suffix))
    suffix++;
  return parts.map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {before && i < parts.length - suffix && part !== before[i] ? <mark>{part}</mark> : part}
    </Fragment>
  ));
}

function DirectoryPath({ path }: { path: string }) {
  const [notice, setNotice] = useState('');
  return (
    <details className="grb-path">
      <summary>完整路径</summary>
      <div className="grb-line">
        <code>{path}</code>
        <button
          type="button"
          className="text-button"
          onClick={() =>
            void copyText(path).then(
              () => setNotice('路径已复制'),
              () => setNotice('请选中路径后复制'),
            )
          }
        >
          复制路径
        </button>
        {notice && <span role="status">{notice}</span>}
      </div>
    </details>
  );
}

// The desktop and shared page reserve different amounts of space for navigation.
function fitResults(panel: HTMLElement) {
  let viewport = panel.parentElement;
  while (viewport && !/(auto|scroll)/.test(getComputedStyle(viewport).overflowY)) viewport = viewport.parentElement;
  const measure = () => {
    const height = viewport?.clientHeight || window.innerHeight;
    panel.style.setProperty('--grb-room', Math.max(180, height - 24) + 'px');
    // Keep paging accessible when returning from a short last page or clearing a filter.
    if (panel.contains(document.activeElement)) panel.scrollIntoView?.({ block: 'nearest' });
  };
  measure();
  const observer = new ResizeObserver(measure);
  observer.observe(viewport ?? document.documentElement);
  observer.observe(panel);
  return () => observer.disconnect();
}

export default function GitRemoteBatch({
  active,
  portal = false,
  canModify = !portal,
  canUndo = !portal,
  visitor,
  seed,
}: Props) {
  const personal = portal && canModify && remoteAccess()?.remoteAdmin === true;
  const [picking, setPicking] = useState(false);
  const [info, setInfo] = useState<Info>(),
    [draft, setRule] = useState(empty),
    [targets, setTargets] = useState('');
  const [configure, setConfigure] = useState(false);
  const [editing, setEditing] = useState('');
  const [saveOpen, setSaveOpen] = useState(false);
  const newRuleButton = useRef<HTMLButtonElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const [confirming, setConfirming] = useState(false);
  const originalBatch = useRef<string | undefined>(undefined);
  const saveName = useRef<HTMLInputElement>(null);
  // The server invalidates every previous preview when a single target changes.
  // Remember explicit skips by repository *and* remote until the scope changes.
  const skippedByUser = useRef(new Set<string>());
  const scopeFor = useRef('');
  const setup = useRef<HTMLFieldSetElement>(null);
  const [result, setResult] = useState<Result>(),
    [selected, setSelected] = useState(new Set<string>());
  const [filter, setFilter] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(0);
  const [overrides, setOverrides] = useState(
    new Map<string, Pick<Row, 'relative' | 'remote' | 'next' | 'nextRemote'>>(),
  );
  const [remotes, setRemotes] = useState<string[]>([]);
  const [addresses, setAddresses] = useState<string[]>([]);
  const sources = useMemo(() => {
    const counts = new Map<string, number>();
    for (const address of addresses) {
      const value = sourceValue(address, draft.mode);
      if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return counts;
  }, [addresses, draft.mode]);
  // Undefined follows the scan. An explicit value belongs to the user or a saved rule.
  const from = draft.from ?? (sources.size === 1 ? [...sources.keys()][0] : '');
  const rule = {
    ...draft,
    from,
    to: draft.mode === 'protocol' && !draft.to ? (from === 'ssh' ? 'https' : 'ssh') : draft.to,
  };
  const [message, setMessage] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(''),
    [history, setHistory] = useState(false);
  const [panel, setPanel] = useState<'rules' | 'access' | ''>('');
  const restoreAction = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (busy || !restoreAction.current) return;
    const action = restoreAction.current;
    restoreAction.current = null;
    if (action.isConnected && action.getClientRects().length) action.focus({ preventScroll: true });
  }, [busy]);
  const historyBox = useRef<HTMLDivElement>(null);
  const historyPosition = useRef({ id: '', top: 0 });
  const focusResults = useRef(false);
  const generation = useRef(0),
    confirm = useConfirmation(),
    list = useRef<HTMLDivElement>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) errorBox.current?.scrollIntoView?.({ block: 'nearest' });
  }, [error]);
  const rootName = (id?: string) => info?.roots.find((r) => r.id === id)?.name ?? '目录已移除';
  const rootPaths = info?.roots.map((root) => root.name) ?? [];
  const shortRoot = (id?: string) => pathSuffix(rootName(id), rootPaths);
  const past = !!result?.time,
    locked = !!busy,
    running = !past && (busy === 'apply' || busy === 'undo');
  const rows = result?.rows ?? [],
    ready = !!result?.id && !past;
  const selectable = ready && (result.undo ? canUndo : canModify);
  const pending = rows.some((r) => r.pending);
  const renameOnly = rule.mode === 'rename';
  const complete = !!(rule.root && (renameOnly ? rule.nextRemote.trim() : rule.from && rule.to));
  const hasRename = rule.nextRemote.trim() || [...overrides.values()].some((o) => o.nextRemote);
  const canPreview = complete || (renameOnly && !!rule.root && overrides.size > 0);
  const projectCount = useMemo(() => new Set(rows.map((r) => r.relative)).size, [rows]);
  const resultTitle = past
    ? '执行结果'
    : pending
      ? '待重新预览'
      : !ready
        ? '扫描结果'
        : result.undo
          ? '撤销预览'
          : '修改预览';
  const chosen = useMemo(
    () => (selectable ? rows.filter((r) => usable(r) && selected.has(rowKey(r))) : []),
    [selectable, rows, selected],
  );
  const conflict = useMemo(() => selectionProblem(chosen), [chosen]);
  function changeMode(mode: Mode) {
    const names = new Map();
    for (const [key, { relative, remote, nextRemote }] of overrides) {
      if (nextRemote) names.set(key, { relative, remote, nextRemote });
    }
    setOverrides(names);
    change({ mode, from: undefined, to: '', sshUser: '' });
    if (overrides.size) setMessage('切换规则后将重新计算地址，仅保留单项设置中的远端名称。');
  }
  const term = filter.toLowerCase();
  const skipped = (r: Row) => selectable && usable(r) && !selected.has(rowKey(r));
  const displayed = useMemo(
    () =>
      rows.filter(
        (r) =>
          (!filter ||
            r.editedFilter === filter ||
            [
              r.relative,
              r.remote,
              r.nextRemote,
              r.old,
              r.next,
              overrides.get(rowKey(r))?.next,
              overrides.get(rowKey(r))?.nextRemote,
            ].some((s) => s?.toLowerCase().includes(term))) &&
          (!status ||
            (status === 'ready'
              ? (usable(r) && !skipped(r)) || r.pending
              : status === 'skip'
                ? !!r.reason || r.pending || skipped(r)
                : r.state === status)),
      ),
    [rows, status, filter, term, overrides, selected, selectable],
  );
  const pages = Math.max(1, Math.ceil(displayed.length / pageSize));
  useEffect(() => {
    if (page >= pages) setPage(pages - 1);
  }, [page, pages]);
  const showFooter = locked || ready || pending || pages > 1;
  const slice = displayed.slice(page * pageSize, (page + 1) * pageSize);
  useLayoutEffect(() => {
    if (list.current) return fitResults(list.current);
  }, [!!result]);
  useLayoutEffect(() => {
    if (result && (focusResults.current || running)) {
      focusResults.current = false;
      list.current?.focus({ preventScroll: true });
      list.current?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [result, running, page]);
  useLayoutEffect(() => {
    const box = historyBox.current;
    if (!history || !box) return;
    const { id, top } = historyPosition.current;
    const frame = requestAnimationFrame(() => {
      box.scrollTop = top;
      const entry = Array.from(box.querySelectorAll('button')).find((button) => button.dataset.batch === id);
      (entry ?? box).focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [history]);
  function turnPage(next: number) {
    focusResults.current = true;
    setPage(next);
  }
  function show(value?: Result, focus = true, preserve = false) {
    focusResults.current = !!value && focus;
    setResult(value);
    if (!preserve) skippedByUser.current.clear();
    setEditing('');
    setSelected(
      new Set(
        value?.rows
          .filter(usable)
          .map(rowKey)
          .filter((key) => !skippedByUser.current.has(key)),
      ),
    );
    if (value?.remotes) setRemotes(value.remotes);
    if (list.current) list.current.querySelector('.grb-rows')?.scrollTo?.(0, 0);
    setPage(0);
    setStatus('');
    setFilter('');
    setMessage('');
  }
  function change(next: Partial<Rule>) {
    const scopeChanged = 'root' in next || 'remote' in next || 'recursive' in next;
    setRule((r) => ({
      ...r,
      ...(scopeChanged && !('from' in next) ? { from: undefined } : {}),
      ...next,
    }));
    setError('');
    setMessage('');
    if ('root' in next || 'recursive' in next) setRemotes([]);
    if (scopeChanged) {
      setAddresses([]);
      setPanel('');
      show();
      setOverrides(new Map());
    } else if (result) {
      if (past || result.undo || result.retry) show();
      else
        show(
          {
            ...result,
            id: undefined,
            rows: rows.map((r) =>
              r.old && !r.push
                ? {
                    relative: r.relative,
                    remote: r.remote,
                    old: r.old,
                    pending: next.mode ? !!overrides.get(rowKey(r))?.nextRemote : overrides.has(rowKey(r)),
                  }
                : r,
            ),
          },
          false,
          true,
        );
    }
  }
  async function load(tick: number, root?: string) {
    const next = await request<Info>('get');
    if (tick !== generation.current) return;
    setInfo(next);
    setTargets(next.targets.join('\n'));
    setRule((r) => ({
      ...r,
      root: root ?? (next.roots.some((x) => x.id === r.root) ? r.root : (next.roots[0]?.id ?? '')),
    }));
  }
  async function run(action: string, work: (tick: number) => Promise<void>) {
    const tick = ++generation.current;
    setError('');
    setMessage('');
    setBusy(action);
    try {
      await work(tick);
    } catch (e) {
      if (tick === generation.current) setError((e as Error).message);
    } finally {
      if (tick === generation.current) setBusy('');
    }
  }
  useEffect(() => {
    setRule(empty);
    setHistory(false);
    setPicking(false);
  }, [visitor, personal]);
  useEffect(() => {
    if (active) {
      show();
      setHistory(false);
      setPanel('');
      historyPosition.current = { id: '', top: 0 };
      setInfo(undefined);
      setAddresses([]);
      setRemotes([]);
      setOverrides(new Map());
      setProgress('');
      void run('get', (tick) => load(tick));
    }
    return () => {
      generation.current++;
    };
  }, [active, visitor, canModify, canUndo, personal]);
  useInputSeed(active && !!info && !busy, seed, (text) => {
    const rename = /^git\s+remote\s+rename\s+(\S+)\s+(\S+)$/i.exec(text);
    if (rename || /^(?:git\s+remote\s+rename|(?:批量)?(?:修改\s*Git\s*远端名称|Git\s*远端改名))$/i.test(text)) {
      change({
        ...empty,
        root: rule.root,
        mode: 'rename',
        remote: rename?.[1] ?? '',
        nextRemote: rename?.[2] ?? '',
      });
      setMessage('仅修改远端名称，地址保持不变。请预览后确认。');
      return;
    }
    const match = /^git\s+remote\s+set-url\s+([\p{L}\p{N}_][\p{L}\p{N}\p{M}./_-]*)(?:\s+(\S+))?$/iu.exec(text);
    if (match) {
      const url = match[2] ?? '';
      const to = sourceValue(url, 'prefix');
      change({ remote: match[1], nextRemote: '', mode: 'prefix', from: undefined, to });
      setMessage('已带入远端名称及可识别的目标前缀。请核对每个仓库的地址。');
    }
  });
  useEffect(() => {
    if (!active || !running) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        if (document.hidden) return;
        const p = await request<{ finished: number; total: number; stop: boolean } | null>('status');
        if (live && p) setProgress((p.stop ? '正在停止' : '已处理') + ' ' + p.finished + ' / ' + p.total);
      } catch {
        /* The operation itself reports failures. Retry status on the next tick. */
      } finally {
        if (live) timer = setTimeout(() => void poll(), 600);
      }
    }
    timer = setTimeout(() => void poll(), 600);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [active, running]);
  async function scanProjects(tick: number, root: string) {
    setBusy('scan');
    const data = await request<Result>('scan', { root, remote: rule.remote, recursive: rule.recursive });
    if (tick !== generation.current) return;
    setRule((r) => (r.from === '' ? { ...r, from: undefined } : r));
    setAddresses(data.rows.flatMap((row) => (row.old && !row.reason ? [row.old] : [])));
    setOverrides(new Map());
    setHistory(false);
    setPanel('');
    setConfigure(false);
    show(data, false);
  }
  function manage(action: string, input?: unknown, selection?: string) {
    if (portal && action === 'add-root' && !selection) return setPicking(true);
    const before = document.activeElement;
    if (before instanceof HTMLElement) restoreAction.current = before;
    void run(action, async (tick) => {
      let newRoot;
      if (action === 'add-root') {
        const path = selection ?? await request<string>('choose');
        if (!path || tick !== generation.current) return;
        newRoot = await request<string>(action, { path });
      } else await request(action, input);
      if (tick !== generation.current) return;
      if (action.endsWith('root')) {
        setRemotes([]);
        setAddresses([]);
        setRule((r) => ({ ...r, from: undefined }));
      }

      if (!action.endsWith('rule')) {
        show();
        setOverrides(new Map());
      }
      if (action === 'delete-rule' && rule.name === (input as Rule).name) setRule((r) => ({ ...r, name: '' }));
      if (action === 'save-rule') {
        setSaveOpen(false);
        restoreAction.current = saveButton.current;
      }
      await load(tick, newRoot);
      if (tick !== generation.current) return;
      if (action === 'targets') {
        restoreAction.current = setup.current?.querySelector<HTMLElement>('.ops-choice>button') ?? null;
        setPanel('');
      }
      if (action === 'delete-rule') restoreAction.current = newRuleButton.current;
      if (newRoot) return scanProjects(tick, newRoot);
      if (tick === generation.current) setMessage(action === 'save-rule' ? '规则已保存。' : '设置已更新。');
    });
  }
  function fetchRows(action: string, input: unknown) {
    void run(action, async (tick) => {
      const data = await request<Result>(action, input);
      if (tick !== generation.current) return;
      if (action !== 'preview') setOverrides(new Map());
      originalBatch.current = action === 'undo-preview' || action === 'retry-preview' ? result?.id : undefined;
      const scope = JSON.stringify([rule.root, rule.remote, rule.recursive]);
      show(data, true, action === 'preview' && scopeFor.current === scope);
      scopeFor.current = action === 'preview' ? scope : '';
      setHistory(false);
      setPanel('');
    });
  }
  async function execute() {
    if (!result || !selectable || !chosen.length || conflict) return;
    const tick = generation.current;
    const title = (result.undo ? '撤销' : '修改') + ' ' + chosen.length + ' 个远端';
    setConfirming(true);
    const accepted = await confirm({
      title,
      detail: (
        <div className="grb-confirm">
          <strong>{rootName(result.root)}</strong>
          <p>
            {result.undo ? '只恢复本次勾选的本地远端配置。' : '只更新所选仓库的本地配置。'}
            {chosen.some((r) => r.nextRemote) ? '改名会同步更新分支跟踪关系。' : ''}不会推送代码或更改服务器仓库。
          </p>
          <div tabIndex={0} aria-label="本次核对的远端">
            {chosen.map((r) => (
              <div key={rowKey(r)}>
                <strong>{r.relative}</strong>
                <span>
                  远端 {r.remote}
                  {r.nextRemote && (result.undo ? ' · 恢复为 ' : ' → ') + r.nextRemote}
                </span>
                <code>
                  {result.undo ? '恢复地址' : '目标地址'}　<Address value={r.next!} previous={r.old} />
                </code>
              </div>
            ))}
          </div>
        </div>
      ),
      confirm: result.undo ? '确认撤销' : '确认修改',
    });
    setConfirming(false);
    if (!accepted || tick !== generation.current) return;
    const action = result.undo ? 'undo' : 'apply';
    setHistory(false);
    setPanel('');
    setProgress('正在核验配置…');
    void run(action, async (current) => {
      const batch = await request<Result>(action, {
        id: result.id,
        selected: rows.flatMap((r, index) => (usable(r) && selected.has(rowKey(r)) ? [index] : [])),
      });
      if (current !== generation.current) return;
      setAddresses([]);
      show(batch);
      setOverrides(new Map());
      await load(current);
    });
  }
  function select(items: Row[], mode: 'all' | 'invert' | 'clear') {
    const next = new Set(selected);
    for (const r of items.filter(usable)) {
      const key = rowKey(r);
      if (mode === 'clear' || (mode === 'invert' && next.has(key))) {
        next.delete(key);
        skippedByUser.current.add(key);
      } else {
        next.add(key);
        skippedByUser.current.delete(key);
      }
    }
    setSelected(next);
  }
  function editTarget(row: Row, key: 'next' | 'nextRemote', value: string) {
    if (!result) return;
    const map = new Map(overrides);
    const id = rowKey(row);
    const entry = { relative: row.relative, remote: row.remote, ...map.get(id), [key]: value || undefined };
    if (entry.next || entry.nextRemote) map.set(id, entry);
    else map.delete(id);
    setOverrides(map);
    setResult({
      ...result,
      id: undefined,
      rows: rows.map((r) =>
        r === row
          ? {
              ...r,
              next: undefined,
              nextRemote: undefined,
              reason: undefined,
              pending: true,
              editedFilter: filter,
            }
          : r,
      ),
    });
  }
  const collapsed = !!result && !configure;
  useEffect(() => setConfigure(false), [result?.id, result?.time]);
  const btn = 'secondary-button';
  const preview = () =>
    fetchRows('preview', {
      ...rule,
      overrides: [...overrides.values()],
    });

  const closePanel = () => {
    setPanel('');
    setHistory(false);
    setTargets(info?.targets.join('\n') ?? '');
  };
  const targetLabel = personal ? '目标地址说明' : portal ? '允许的目标地址' : '访客目标授权';
  const title = history ? '修改历史' : panel === 'rules' ? '已保存规则' : targetLabel;
  const isOutcome = past || !!result?.undo || !!result?.retry;
  const currentStep = past ? 4 : confirming || running || isOutcome ? 3 : result ? 2 : rule.root ? 1 : 0;
  const pathRoot = collapsed ? result?.root || rule.root : rule.root;
  const removeRoot = async () => {
    if (
      await confirm({
        title: personal ? '移除个人目录' : '移除授权目录',
        detail: (
          <>
            <strong className="grb-confirm-path">{rootName(rule.root)}</strong>
            该目录下的已保存规则将一并删除。
            <br />
            保留目录和项目文件。
          </>
        ),
        confirm: '移除',
      })
    )
      manage('remove-root', { id: rule.root });
  };
  const targetRows = targets.split('\n').map((s) => s.trim());
  const saveRule = info && canModify && !isOutcome && (
    <div className="grb-line grb-save">
      <button
        type="button"
        disabled={locked}
        ref={saveButton}
        className="text-button"
        onClick={() => {
          setSaveOpen(!saveOpen);
          if (!saveOpen) requestAnimationFrame(() => saveName.current?.focus());
        }}
        aria-expanded={saveOpen}
      >
        <Save size={15} />
        {saveOpen ? '收起保存选项' : rule.name ? rule.name : '存为规则'}
      </button>
      {saveOpen && (
        <>
          <input
            className="grb-grow"
            ref={saveName}
            disabled={locked}
            aria-label="规则名称"
            placeholder="规则名称"
            maxLength={64}
            value={rule.name}
            onChange={(e) => setRule({ ...draft, name: e.target.value })}
          />
          <button
            className={btn}
            disabled={locked || !rule.name.trim() || !complete}
            onClick={() => manage('save-rule', rule)}
          >
            {info.rules.some((r) => r.name === rule.name) ? '更新规则' : '保存规则'}
          </button>
        </>
      )}
    </div>
  );
  const toggleSettings = () => {
    setConfigure(collapsed);
    requestAnimationFrame(() => {
      (collapsed ? setup.current : list.current)?.focus();
    });
  };
  return (
    <section className={running ? 'grb grb-running' : 'grb'} aria-label="Git 远端仓库统一修改">
      <header className="grb-line">
        <h1 className="sr-only">Git 远端仓库统一修改</h1>
        <ol className="grb-steps" aria-label="批量修改步骤">
          {['选择目录', '扫描', '设置规则', '核对', '结果'].map((label, i) => (
            <li key={label} aria-current={i === currentStep ? 'step' : undefined} data-finished={i < currentStep}>
              <span>{i + 1}</span>
              {label}
            </li>
          ))}
        </ol>
      </header>
      {active && personal && picking && (
        <HostPathPicker
          name="共享主机" kind="directory" purpose="项目目录"
          hint="选择后自动扫描。目录保存在个人列表中，不向访客授权。"
          request={(directory) => request<RemoteDirectory>('browse-host-path', { directory, kind: 'directory' })}
          close={() => setPicking(false)}
          select={(path) => {
            setPicking(false);
            manage('add-root', undefined, path);
          }}
        />
      )}
      {!info && !error && <Skeleton kind="list" label="读取授权目录…" />}
      {info && (panel || history) && (
        <Modal
          className="grb-panel"
          title={title}
          close={closePanel}
          active={active}
          busy={locked}
          icon={history ? <History /> : panel === 'rules' ? <GitBranch /> : <ShieldCheck />}
          closeLabel={'关闭' + title}
          footer={
            <footer>
              <button className={btn} disabled={locked} onClick={closePanel}>
                返回
              </button>
              {panel === 'access' && !portal && (
                <button
                  className="run-button"
                  disabled={locked}
                  onClick={() => manage('targets', { targets: targetRows.filter(Boolean) })}
                >
                  保存授权
                </button>
              )}
            </footer>
          }
        >
          {error && <p role="alert">{error}</p>}
          {history && (
            <div className="grb-history" ref={historyBox} tabIndex={-1} aria-label="修改历史">
              {!info?.history.length && <p>暂无修改记录。</p>}
              {info?.history.map((b) => (
                <button
                  key={b.id}
                  data-batch={b.id}
                  disabled={locked}
                  onClick={() => {
                    historyPosition.current = { id: b.id, top: historyBox.current?.scrollTop ?? 0 };
                    fetchRows('history', { id: b.id });
                  }}
                >
                  <strong title={rootName(b.root)}>
                    {shortRoot(b.root)} · {b.undo ? '撤销' : '修改'}
                  </strong>
                  <time>{new Date(b.time).toLocaleString()}</time>
                  <small>
                    {b.actor} · {b.remote || '按项目识别'} · 已完成 {b.done} · 未完成 {b.total - b.done}
                    {b.pending > 0 && ' · 待核对 ' + b.pending}
                  </small>
                </button>
              ))}
            </div>
          )}
          {panel === 'rules' && (
            <aside className="grb-saved">
              <div className="grb-line">
                <strong>已保存规则</strong>
                <button
                  disabled={locked}
                  className="text-button"
                  ref={newRuleButton}
                  onClick={() => change({ ...empty, root: rule.root })}
                >
                  ＋ 新建规则
                </button>
              </div>
              <div className="grb-presets">
                {!info.rules.length && <p>保存常用设置，下次重新预览。</p>}
                {info.rules.map((r) => (
                  <div className="grb-line" key={r.name}>
                    <button
                      className="grb-preset"
                      aria-pressed={r.name === rule.name}
                      disabled={locked}
                      onClick={() => change({ ...empty, ...r })}
                    >
                      <strong>{r.name}</strong>
                      <small>
                        {shortRoot(r.root)} · {r.remote || '全部远端'} · {modes[r.mode]}
                      </small>
                    </button>
                    {canModify && (
                      <button
                        className="text-button"
                        aria-label={'删除规则 ' + r.name}
                        disabled={locked}
                        onClick={async () => {
                          if (
                            await confirm({
                              title: '删除规则',
                              detail: (
                                <>
                                  <strong className="grb-confirm-path">{r.name}</strong>
                                  仅删除这条规则，不会修改远端配置或项目文件。
                                </>
                              ),
                              confirm: '删除',
                            })
                          )
                            manage('delete-rule', { name: r.name });
                        }}
                      >
                        删除
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </aside>
          )}

          {panel === 'access' && (
            <div className="grb-targets">
              {personal ? (
                <p>完整远程管理员可直接设置有效的目标地址。普通访客仍受主机目标前缀限制，撤销需单独授权。</p>
              ) : portal ? (
                <>
                  {info.targets.map((t) => (
                    <code key={t}>{t}</code>
                  ))}
                  {!info.targets.length && <p>管理员尚未授权目标。</p>}
                </>
              ) : (
                <>
                  <p>每行一个完整地址前缀，留空禁止访客写入。撤销时原地址也须在允许范围内。</p>
                  <textarea
                    aria-label="允许的地址前缀"
                    rows={4}
                    placeholder="git@example.com:team/"
                    value={targets}
                    disabled={locked}
                    onChange={(e) => setTargets(e.target.value)}
                  />

                  {targetRows.map(
                    (entry, i) =>
                      entry && (
                        <div key={i} className="grb-line">
                          <code>{entry}</code>
                          <button
                            className="text-button"
                            disabled={locked}
                            aria-label={'移除 ' + entry}
                            onClick={() => setTargets(targetRows.filter((_, index) => i !== index).join('\n'))}
                          >
                            移除
                          </button>
                        </div>
                      ),
                  )}
                </>
              )}
            </div>
          )}
        </Modal>
      )}
      {info && (
        <div className="grb-main">
          <fieldset ref={setup} tabIndex={-1} disabled={locked} className="grb-setup">
            <div className="grb-line grb-top">
              {result ? (
                <div className="grb-line grb-found">
                  <FolderOpen size={17} />
                  <strong>{shortRoot(result.root || rule.root)}</strong>
                  <span>
                    {projectCount} 个项目 · {rows.length} 个远端
                  </span>
                  <button className="text-button" onClick={toggleSettings}>
                    {collapsed ? (isOutcome ? '查看目录与规则' : '调整扫描范围') : '收起目录与规则'}
                  </button>
                </div>
              ) : (
                <strong>选择项目目录</strong>
              )}
              {pathRoot && (!portal || personal) && <DirectoryPath key={pathRoot} path={rootName(pathRoot)} />}
              <div className="grb-tools">
                <button className="text-button" onClick={() => setPanel('rules')}>
                  已保存规则
                </button>
                <button className="text-button" onClick={() => setHistory(true)}>
                  <History size={15} />
                  修改历史
                </button>
                <WorkspaceMenu
                  label="更多"
                  disabled={locked}
                  items={[
                    { label: targetLabel, run: () => setPanel('access') },
                    ...((!portal || (personal && info.roots.some((r) => r.id === rule.root && r.personal))) && rule.root && pathRoot === rule.root
                      ? [{ label: personal ? '移除个人目录' : '移除授权', danger: true, run: () => void removeRoot() }]
                      : []),
                  ]}
                />
              </div>
            </div>
            <div className="grb-box grb-config" hidden={collapsed}>
              <div className="grb-line grb-source">
                <label className="grb-grow">
                  项目目录
                  <select
                    title={rule.root ? rootName(rule.root) : undefined}
                    value={rule.root}
                    onChange={(e) => {
                      const root = e.target.value;
                      change({ root });
                      void run('scan', (tick) => scanProjects(tick, root));
                    }}
                  >
                    {!info.roots.length && <option value="">{personal ? '请选择主机目录' : '尚无授权目录'}</option>}
                    {info.roots.map((r) => (
                      <option key={r.id} value={r.id} title={r.name}>
                        {r.personal && '个人 · '}{shortRoot(r.id)}
                      </option>
                    ))}
                  </select>
                </label>
                {(!portal || personal) && (
                  <>
                    <button className={btn} onClick={() => manage('add-root')}>
                      <FolderOpen size={15} />
                      选择目录
                    </button>
                  </>
                )}
              </div>
              {!rule.root && (
                <p>
                  {personal ? '选择共享主机上的项目父目录。所选目录不会自动授权给普通访客。' : portal ? '请联系管理员添加授权目录。' : '选择项目父目录后，获准访问本栏目的访客可扫描其中的项目。'}
                </p>
              )}
              <div className="grb-line grb-names">
                <label className="grb-grow">
                  限定远端名称（可选）
                  <input
                    list="grb-remotes"
                    placeholder="留空读取全部远端"
                    maxLength={100}
                    value={rule.remote}
                    onChange={(e) => change({ remote: e.target.value })}
                  />
                </label>
                <label className="grb-grow">
                  新远端名称{!renameOnly && '（可选）'}
                  <input
                    aria-label="新远端名称"
                    placeholder="留空保留原名"
                    maxLength={100}
                    value={rule.nextRemote}
                    onChange={(e) => change({ nextRemote: e.target.value })}
                  />
                </label>
                <datalist id="grb-remotes">
                  {remotes.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </datalist>
                <label className="grb-check">
                  <input
                    type="checkbox"
                    checked={rule.recursive}
                    onChange={(e) => change({ recursive: e.target.checked })}
                  />{' '}
                  递归扫描
                </label>
                <button
                  className={btn}
                  disabled={!rule.root}
                  onClick={() => void run('scan', (tick) => scanProjects(tick, rule.root))}
                >
                  扫描项目
                </button>
              </div>
              {rule.remote && <p>只检查指定名称的远端，清空可自动识别全部远端。</p>}

              <p>仅修改本地 Git 配置，不会向服务器推送代码。</p>
            </div>
            {(!isOutcome || configure) && rule.root && (
              <div className="grb-box grb-rule">
                <div className="grb-mapping">
                  <label>
                    修改方式
                    <select value={rule.mode} onChange={(e) => changeMode(e.target.value as Mode)}>
                      {Object.entries(modes).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                  {rule.mode === 'rename' ? (
                    <p>地址不变，分支跟踪关系随名称更新。可统一填写新名称，或在项目行单独设置。</p>
                  ) : (
                    <div className="grb-pair">
                      {(['from', 'to'] as const).map((key, i) => (
                        <Fragment key={key}>
                          {i === 1 && <ArrowRight className="grb-arrow" size={16} />}
                          <label>
                            {i ? '新' : '原'}
                            {rule.mode === 'prefix'
                              ? '地址前缀'
                              : rule.mode === 'protocol'
                                ? '协议'
                                : rule.mode === 'group'
                                  ? '组织路径'
                                  : rule.mode === 'host'
                                    ? '主机'
                                    : '地址'}
                            {!i && sources.size > 0 && (
                              <span className="grb-source-note">
                                {draft.from === undefined && sources.size === 1
                                  ? ' · 自动识别'
                                  : ' · ' + sources.size + ' 项可选'}
                              </span>
                            )}
                            {rule.mode === 'protocol' ? (
                              <select value={rule[key]} onChange={(e) => change({ [key]: e.target.value })}>
                                {!i && !rule.from && <option value="">选择原协议</option>}
                                {(i ? ['https', 'ssh'] : ['https', 'ssh', 'http']).map((s) => (
                                  <option value={s} key={s}>
                                    {s.toUpperCase()}
                                    {!i && sources.has(s) ? ' · ' + sources.get(s) + ' 个远端' : ''}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                value={rule[key]}
                                list={!i && sources.size ? 'grb-sources' : undefined}
                                title={rule[key]}
                                placeholder={!i && sources.size > 1 ? '选择或输入' : examples[rule.mode][i]}
                                onChange={(e) => change({ [key]: e.target.value })}
                              />
                            )}
                          </label>
                        </Fragment>
                      ))}
                    </div>
                  )}

                  <button className="secondary-button grb-generate" disabled={!canPreview} onClick={preview}>
                    {ready ? '更新预览' : '生成预览'}
                  </button>
                </div>
                {!renameOnly && hasRename && !rule.to && (
                  <p>
                    地址也要修改时，请补全地址规则。
                    <button className="text-button grb-rename-only" onClick={() => changeMode('rename')}>
                      仅修改远端名称
                    </button>
                  </p>
                )}
                {rule.mode !== 'protocol' && sources.size > 0 && (
                  <datalist id="grb-sources">
                    {[...sources].map(([value, count]) => (
                      <option key={value} value={value} label={count + ' 个远端'} />
                    ))}
                  </datalist>
                )}
                {rule.mode === 'protocol' && rule.to === 'ssh' && rule.from !== 'ssh' && (
                  <label>
                    SSH 用户名（可选）
                    <input
                      value={rule.sshUser ?? ''}
                      placeholder="留空使用 SSH 配置中的用户名"
                      onChange={(e) => change({ sshUser: e.target.value })}
                    />
                  </label>
                )}
                {rule.mode === 'template' && (
                  <p>
                    用 {'{path}'} 保留前缀后的完整路径，{'{repo}'} 只保留最后一段仓库名。
                  </p>
                )}

                {!result && saveRule}
              </div>
            )}
          </fieldset>
          {locked && !running && !result && (
            <p role="status">{busy === 'scan' || busy === 'preview' ? '正在扫描仓库…' : '正在读取或保存设置…'}</p>
          )}
          {message && <p role="status">{message}</p>}
          {result && (
            <div className="grb-box grb-results" ref={list} tabIndex={-1}>
              <div className="grb-content">
                <div className="grb-line grb-summary">
                  <strong>
                    {resultTitle} · {rows.length} 项
                  </strong>
                  {ready && !selectable && <span>只读 · 无此操作权限</span>}
                  {ready && result.expires && !running && (
                    <span>
                      预览有效至 {new Date(result.expires).toLocaleTimeString()}，生成新预览会使此前的预览失效。
                    </span>
                  )}
                  {past && historyPosition.current.id === result.id && (
                    <button className={btn} disabled={locked} onClick={() => setHistory(true)}>
                      返回修改历史
                    </button>
                  )}
                  {past && (
                    <span title={rootName(result.root)}>
                      {new Date(result.time!).toLocaleString()} · {shortRoot(result.root)} ·{' '}
                      {result.remote || '按项目识别'}
                    </span>
                  )}
                  {past &&
                    !result.undo &&
                    canUndo &&
                    rows.some((r) => ['done', 'pending', 'uncertain'].includes(r.state ?? '')) && (
                      <button
                        className={btn}
                        disabled={locked}
                        onClick={() => fetchRows('undo-preview', { id: result.id })}
                      >
                        预览撤销
                      </button>
                    )}
                  {past &&
                    !result.undo &&
                    canModify &&
                    rows.some((r) => r.state === 'failed' || r.state === 'waiting') && (
                      <button
                        className={btn}
                        disabled={locked}
                        onClick={() => fetchRows('retry-preview', { id: result.id })}
                      >
                        重新预览失败及未执行项
                      </button>
                    )}
                </div>

                {ready && (result.undo || result.retry) && originalBatch.current && (
                  <button
                    className={btn}
                    disabled={locked}
                    onClick={() => fetchRows('history', { id: originalBatch.current })}
                  >
                    返回原记录
                  </button>
                )}
                {past ? (
                  <p>
                    成功 {rows.filter((r) => r.state === 'done').length} · 失败{' '}
                    {rows.filter((r) => r.state === 'failed').length} · 未执行{' '}
                    {rows.filter((r) => r.state === 'waiting').length} · 待核对{' '}
                    {rows.filter((r) => ['pending', 'uncertain'].includes(r.state ?? '')).length}
                  </p>
                ) : (
                  <p>
                    {ready
                      ? shortRoot(result.root) +
                        ' · ' +
                        (result.remote || '按项目识别') +
                        (rows.some((r) => r.nextRemote)
                          ? ' · 改名会同步更新分支跟踪关系。'
                          : rows.some((r) => r.next && r.next !== r.old)
                            ? ' · 推送将跟随新地址。'
                            : '')
                      : ''}
                    {result.ignored != null
                      ? '非仓库目录 ' + result.ignored + ' 个，跳过链接及依赖目录 ' + result.skipped + ' 个。'
                      : ''}
                  </p>
                )}
                <div className="grb-line grb-filters">
                  <input
                    className="grb-grow"
                    type="search"
                    placeholder="搜索项目、远端或地址"
                    aria-label="筛选项目"
                    value={filter}
                    onChange={(e) => {
                      setFilter(e.target.value);
                      setPage(0);
                    }}
                  />
                  <select
                    aria-label="按状态筛选"
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      setPage(0);
                    }}
                  >
                    <option value="">全部状态</option>
                    {past ? (
                      Object.entries(states).map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))
                    ) : (
                      <>
                        {(ready || status === 'ready') && <option value="ready">可修改</option>}
                        <option value="skip">已跳过</option>
                      </>
                    )}
                  </select>

                  {selectable && (
                    <div className="grb-select">
                      <WorkspaceMenu
                        disabled={locked}
                        label="批量选择"
                        title={'已选 ' + chosen.length + ' 个远端'}
                        items={['全选本页', '全选筛选结果', '反选筛选结果', '清空选择'].map((label, i) => ({
                          label,
                          run: () =>
                            select(
                              i === 0 ? slice : i === 3 ? rows : displayed,
                              i === 2 ? 'invert' : i === 3 ? 'clear' : 'all',
                            ),
                        }))}
                      />
                    </div>
                  )}
                  {rule.root && saveRule}
                </div>
                {!locked &&
                  (pages > 1 || (selectable && !conflict && chosen.length > 0) || (pending && canPreview)) && (
                    <button
                      className="secondary-button grb-skip"
                      onClick={() => list.current?.querySelector<HTMLElement>('.grb-footer button:enabled')?.focus()}
                    >
                      跳到结果操作栏
                    </button>
                  )}
                <div className="grb-rows" key={page + status + filter}>
                  {!!slice.length && (
                    <div className="grb-columns" aria-hidden="true">
                      <span>仓库与远端</span>
                      <span>{result.undo ? '当前地址' : '原地址'}</span>
                      <span>{result.undo ? '恢复地址' : '目标地址'}</span>
                    </div>
                  )}
                  {!slice.length && (
                    <p>
                      {!rows.length ? '没有找到可处理的远端，请检查目录、递归范围和远端名称。' : '没有符合条件的项目。'}
                    </p>
                  )}

                  {slice.map((r, index) => {
                    const key = rowKey(r),
                      individual = overrides.has(key);
                    const editable = !isOutcome && !!r.old && !r.push;
                    const isSkipped = skipped(r);
                    return (
                      <article key={r.remote ? key : index} data-skipped={!!r.reason || isSkipped}>
                        <div className="grb-identity">
                          <label>
                            {selectable && (
                              <input
                                type="checkbox"
                                disabled={locked || !usable(r)}
                                checked={selected.has(rowKey(r))}
                                onChange={() => select([r], 'invert')}
                              />
                            )}{' '}
                            <b>{r.relative}</b>
                            {r.remote && (
                              <span className="grb-remote">
                                远端 {r.remote}
                                {r.nextRemote && <strong> → {r.nextRemote}</strong>}
                              </span>
                            )}
                          </label>

                          {editable && (
                            <button
                              className="text-button grb-edit"
                              aria-label={'单独设置目标 ' + r.relative + ' · ' + r.remote}
                              title="单独设置目标"
                              aria-expanded={editing === key}
                              disabled={locked}
                              onClick={() => setEditing(editing === key ? '' : key)}
                            >
                              <Pencil size={14} />
                            </button>
                          )}
                        </div>
                        <div className="grb-current">
                          {r.old ? (
                            <code>
                              <Address value={r.old} />
                            </code>
                          ) : (
                            <span>无可用地址</span>
                          )}
                          {r.push && <p>独立推送地址 {r.push}</p>}
                        </div>
                        <div className="grb-target">
                          {r.state && <strong>{states[r.state]}</strong>}
                          {r.pending ? (
                            <div className="grb-pending">
                              <strong>待重新预览</strong>
                              {overrides.get(rowKey(r))?.nextRemote && (
                                <div>新远端名称 {overrides.get(rowKey(r))?.nextRemote}</div>
                              )}
                              {overrides.get(rowKey(r))?.next && <code>{overrides.get(rowKey(r))?.next}</code>}
                              {!overrides.has(rowKey(r)) && '已清空单独设置，将按规则生成预览'}
                            </div>
                          ) : r.reason ? (
                            <p>已跳过 · {r.reason}</p>
                          ) : isSkipped ? (
                            <p>未勾选 · 跳过</p>
                          ) : r.nextRemote && r.nextRemote !== r.remote && r.next === r.old ? (
                            <span>仅修改远端名称，地址不变</span>
                          ) : r.next ? (
                            <>
                              {individual && <small>独立目标</small>}
                              <code className="grb-next">
                                <Address value={r.next} previous={r.old} />
                              </code>
                            </>
                          ) : (
                            !r.state && <p>{canPreview ? '请生成预览' : '待设置规则'}</p>
                          )}
                        </div>
                        {editable && editing === key && (
                          <div className="grb-inline">
                            {rule.mode !== 'protocol' && sourceValue(r.old!, rule.mode) && (
                              <button
                                className="text-button"
                                disabled={locked}
                                onClick={() => change({ from: sourceValue(r.old!, rule.mode) })}
                              >
                                {rule.mode === 'host'
                                  ? '使用此主机'
                                  : rule.mode === 'group'
                                    ? '使用此组织'
                                    : '使用此前缀'}
                              </button>
                            )}
                            <label>
                              新远端名称
                              <input
                                aria-label={'新远端名称 ' + r.relative + ' · ' + r.remote}
                                placeholder={rule.nextRemote ? '留空使用 ' + rule.nextRemote : '留空保留原名'}
                                maxLength={100}
                                disabled={locked}
                                value={overrides.get(rowKey(r))?.nextRemote ?? ''}
                                onChange={(e) => editTarget(r, 'nextRemote', e.target.value)}
                              />
                            </label>
                            {!renameOnly && (
                              <label>
                                目标地址
                                <input
                                  aria-label={'目标地址 ' + r.relative + ' · ' + r.remote}
                                  placeholder="完整仓库地址，清空则按规则"
                                  disabled={locked}
                                  value={overrides.get(rowKey(r))?.next ?? ''}
                                  onChange={(e) => editTarget(r, 'next', e.target.value)}
                                />
                              </label>
                            )}

                            <button
                              className={btn}
                              disabled={locked}
                              onClick={(e) => {
                                const toggle = e.currentTarget
                                  .closest('article')
                                  ?.querySelector<HTMLButtonElement>('.grb-edit');
                                setEditing('');
                                toggle?.focus();
                              }}
                            >
                              收起单独设置
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
              {showFooter && (
                <div className="grb-footer" role="group" aria-label="结果操作栏">
                  {running ? (
                    <div className="grb-line" role="status">
                      <strong>{progress}</strong>
                      <button className={btn} onClick={() => void request('stop').catch((e) => setError(e.message))}>
                        停止剩余任务
                      </button>
                    </div>
                  ) : locked ? (
                    <span role="status">
                      {busy === 'scan' || busy === 'preview' ? '正在扫描仓库…' : '正在读取或保存设置…'}
                    </span>
                  ) : (
                    <>
                      {conflict && <p role="alert">{conflict}</p>}
                      <div className="grb-line grb-actions">
                        {pages > 1 && (
                          <div className="grb-pages" role="group" aria-label="结果分页">
                            <button className={btn} disabled={!page} onClick={() => turnPage(page - 1)}>
                              上一页
                            </button>
                            {page + 1} / {pages}
                            <button className={btn} disabled={page + 1 >= pages} onClick={() => turnPage(page + 1)}>
                              下一页
                            </button>
                          </div>
                        )}
                        {selectable && (
                          <div className="grb-line grb-submit">
                            <b>
                              已选 {chosen.length} / {rows.length} 项 · 跳过 {rows.length - chosen.length} 项
                            </b>
                            <button className="run-button" disabled={!!conflict || !chosen.length} onClick={execute}>
                              {result.undo ? '核对撤销' : '核对'} {chosen.length} 个远端
                            </button>
                          </div>
                        )}
                        {pending && (
                          <div className="grb-line grb-submit">
                            <b>
                              {canPreview
                                ? '有待核对的修改'
                                : renameOnly
                                  ? '请填写新远端名称'
                                  : '请先补全上方的替换规则'}
                            </b>
                            <button className="run-button" disabled={!canPreview} onClick={preview}>
                              重新生成预览
                            </button>
                          </div>
                        )}
                        {ready && !selectable && (
                          <span>
                            匹配 {rows.filter(usable).length} / {rows.length} 项
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {error && (
        <div ref={errorBox} className="grb-error" role="alert">
          {error}{' '}
          {!info && (
            <button className="text-button" onClick={() => void run('get', (tick) => load(tick))}>
              重试
            </button>
          )}
        </div>
      )}
    </section>
  );
}
