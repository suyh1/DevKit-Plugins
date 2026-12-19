import { Fragment, useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen, GitBranch, History } from 'lucide-react';
import { opsRequest } from 'devkit:v1/operations';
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
  roots: { name: string; id: string }[];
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
function Address({ value }: { value: string }) {
  return value.split(/(?<=[:/])(?!\/)/).map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {part}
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
  while (viewport && !/(auto|scroll)/.test(getComputedStyle(viewport).overflowY))
    viewport = viewport.parentElement;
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
  const [info, setInfo] = useState<Info>(),
    [draft, setRule] = useState(empty),
    [targets, setTargets] = useState('');
  const [configure,setConfigure]=useState(false);
  const setup=useRef<HTMLFieldSetElement>(null);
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
  const resultTitle = past
    ? '执行结果'
    : pending
      ? '待重新预览'
      : !ready
        ? '扫描结果'
        : result.undo
          ? '撤销预览'
          : '修改预览';
  const chosen = useMemo(() => selectable ? rows.filter(r => usable(r) && selected.has(rowKey(r))) : [],
    [selectable, rows, selected]);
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
  const displayed = useMemo(() => rows.filter(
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
          ? usable(r) || r.pending
          : status === 'skip'
            ? !!r.reason || r.pending
            : r.state === status)),
  ), [rows, status, filter, term, overrides]);
  const pages = Math.max(1, Math.ceil(displayed.length / pageSize));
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
    box.scrollTop = top;
    const entry = Array.from(box.querySelectorAll('button')).find((button) => button.dataset.batch === id);
    (entry ?? box).focus({ preventScroll: true });
    box.scrollIntoView?.({ block: 'center' });
  }, [history]);
  function turnPage(next: number) {
    focusResults.current = true;
    setPage(next);
  }
  function show(value?: Result, focus = true) {
    focusResults.current = !!value && focus;
    setResult(value);
    setSelected(new Set(value?.rows.filter(usable).map(rowKey)));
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
  }, [visitor]);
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
  }, [active, visitor, canModify, canUndo]);
  useInputSeed(active && !!info && !busy, seed, (text) => {
    const rename = /^git\s+remote\s+rename\s+(\S+)\s+(\S+)$/i.exec(text);
    if (
      rename ||
      /^(?:git\s+remote\s+rename|(?:批量)?(?:修改\s*Git\s*远端名称|Git\s*远端改名))$/i.test(text)
    ) {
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
    const match = /^git\s+remote\s+set-url\s+([\p{L}\p{N}_][\p{L}\p{N}\p{M}./_-]*)(?:\s+(\S+))?$/iu.exec(
      text,
    );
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
      } catch { /* The operation itself reports failures. Retry status on the next tick. */ }
      finally { if (live) timer = setTimeout(() => void poll(), 600); }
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
    show(data, false);
  }
  function manage(action: string, input?: unknown) {
    void run(action, async (tick) => {
      let newRoot;
      if (action === 'add-root') {
        const path = await request<string>('choose');
        if (!path || tick !== generation.current) return;
        newRoot = await request<string>(action, { path });
      } else await request(action, input);
      if (tick !== generation.current) return;
      if (action.endsWith('root')) {
        setRemotes([]);
        setAddresses([]);
        setRule((r) => ({ ...r, from: undefined }));
      }
      if (action === 'targets') setPanel('');
      if (!action.endsWith('rule')) {
        show();
        setOverrides(new Map());
      }
      if (action === 'delete-rule' && rule.name === (input as Rule).name)
        change({ ...empty, root: rule.root });
      await load(tick, newRoot);
      if (newRoot && tick === generation.current) return scanProjects(tick, newRoot);
      if (tick === generation.current) setMessage(action === 'save-rule' ? '规则已保存。' : '设置已更新。');
    });
  }
  function fetchRows(action: string, input: unknown) {
    void run(action, async (tick) => {
      const data = await request<Result>(action, input);
      if (tick !== generation.current) return;
      if (action !== 'preview') setOverrides(new Map());
      show(data);
      setHistory(false);
      setPanel('');
    });
  }
  async function execute() {
    if (!result || !selectable || !chosen.length || conflict) return;
    const tick = generation.current;
    const title = (result.undo ? '撤销' : '修改') + ' ' + chosen.length + ' 个远端';
    if (
      !(await confirm({
        title,
        detail: (
          <span style={{ overflowWrap: 'anywhere' }}>
            <strong title={rootName(result.root)}>{shortRoot(result.root)}</strong>
            <span style={{ display: 'block' }}>
              {chosen.some((row) => row.nextRemote)
                ? '仅修改本地远端配置和分支跟踪关系，服务器仓库名称不变。'
                : '只更新本地配置，推送将使用新地址。'}
            </span>
            <span
              style={{ display: 'block', maxHeight: '36vh', overflow: 'auto', marginTop: 8 }}
              tabIndex={0}
            >
              {chosen.map((r) => (
                <span
                  style={{ display: 'block', padding: '8px 0', borderTop: '1px solid var(--line)' }}
                  key={rowKey(r)}
                >
                  <strong>{r.relative}</strong>{' '}
                  <span
                    style={{
                      background: 'var(--tint)',
                      color: 'var(--accent)',
                      borderRadius: 4,
                      padding: '1px 5px',
                    }}
                  >
                    远端 {r.remote}
                    {r.nextRemote && ' → ' + r.nextRemote}
                  </span>
                  <span style={{ display: 'block', fontSize: 13, lineHeight: 1.5, marginTop: 4 }}>
                    <Address value={r.next!} />
                  </span>
                </span>
              ))}
            </span>
          </span>
        ),
        confirm: result.undo ? '确认撤销' : '确认修改',
      })) ||
      tick !== generation.current
    )
      return;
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
      if (mode === 'clear' || (mode === 'invert' && next.has(rowKey(r)))) next.delete(rowKey(r));
      else next.add(rowKey(r));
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
  const collapsed=!!result&&(ready||past)&&!configure&&!pending;
  useEffect(()=>setConfigure(false),[result?.id,result?.time]);
  const btn = 'secondary-button';
  const preview = () =>
    fetchRows('preview', {
      ...rule,
      overrides: [...overrides.values()],
    });
  return (
    <section className={running ? 'grb grb-running' : 'grb'} aria-label="Git 远端仓库统一修改">
      <header className="grb-line">
        <h1>
          <GitBranch size={22} />
          Git 远端仓库统一修改
        </h1>
        <div className="grb-tools">
          {info && (
            <>
              <button
                className={btn}
                disabled={locked}
                aria-expanded={panel === 'rules'}
                onClick={() => {
                  setHistory(false);
                  setPanel(panel === 'rules' ? '' : 'rules');
                }}
              >
                已保存规则
              </button>
              <button
                className={btn}
                disabled={locked}
                aria-expanded={panel === 'access'}
                onClick={() => {
                  setHistory(false);
                  setPanel(panel === 'access' ? '' : 'access');
                }}
              >
                {portal ? '允许的目标地址' : '访客目标授权'}
              </button>
            </>
          )}
          <button
            className={btn}
            disabled={locked}
            aria-expanded={history}
            onClick={() => {
              setPanel('');
              setHistory(!history);
            }}
          >
            <History size={15} /> {history ? '收起历史' : '修改历史'}
          </button>
        </div>
      </header>
      <p>仅修改本地 Git 远端名称和地址，不会重命名服务器仓库或推送代码。</p>
      {!info && !error && <Skeleton kind="list" label="读取授权目录…" />}
      {history && (
        <div className="grb-box grb-history" ref={historyBox} tabIndex={-1} aria-label="修改历史">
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
              {new Date(b.time).toLocaleString()} · {b.actor} · {b.undo ? '撤销' : '修改'}{' '}
              {b.remote || '按项目识别'} · 成功 {b.done}/{b.total}
              {b.pending > 0 && ' · 待核对 ' + b.pending} ·{' '}
              <span title={rootName(b.root)}>{shortRoot(b.root)}</span>
            </button>
          ))}
        </div>
      )}
      {info && (
        <div className="grb-main">
          {panel === 'rules' && (
            <aside className="grb-box">
              <div className="grb-line">
                <strong>已保存规则</strong>
                <button
                  disabled={locked}
                  className="text-button"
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
                      {r.name}
                    </button>
                    {canModify && (
                      <button
                        className="text-button"
                        disabled={locked}
                        onClick={async () => {
                          if (
                            await confirm({
                              title: '删除规则',
                              detail: r.name,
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
            <aside className="grb-box">
              {!portal ? (
                <>
                  <strong>访客目标授权</strong>
                  <p>每行一个完整地址前缀，留空禁止访客写入。撤销时原地址也须在允许范围内。</p>
                  <textarea
                    aria-label="允许的地址前缀"
                    rows={4}
                    placeholder="git@example.com:team/"
                    value={targets}
                    disabled={locked}
                    onChange={(e) => setTargets(e.target.value)}
                  />
                  <button
                    className={btn}
                    disabled={locked}
                    onClick={() =>
                      manage('targets', {
                        targets: targets
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                  >
                    保存授权
                  </button>
                </>
              ) : (
                <>
                  <strong>允许的目标地址</strong>
                  {info.targets.map((t) => (
                    <p key={t}>{t}</p>
                  ))}
                  {!info.targets.length && <p>管理员尚未授权目标。</p>}
                </>
              )}
            </aside>
          )}
          <div className="grb-steps">
            <ol aria-label="批量修改步骤">
              {['目录','扫描','规则','核对','结果'].map((label,i)=><li key={label} aria-current={i===(past?4:ready?3:result?2:rule.root?1:0)?'step':undefined}>{i+1} · {label}</li>)}
            </ol>
            {!!result&&(ready||past)&&!pending&&<button className={btn} disabled={locked} onClick={()=>{setConfigure(collapsed);requestAnimationFrame(()=>{(collapsed?setup.current:list.current)?.focus()})}}>{collapsed?'查看目录与规则':'收起目录与规则'}</button>}
          </div>
          <fieldset ref={setup} tabIndex={-1} disabled={locked} hidden={collapsed} className="grb-box grb-setup">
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
                  {!info.roots.length && <option value="">尚无授权目录</option>}
                  {info.roots.map((r) => (
                    <option key={r.id} value={r.id} title={r.name}>
                      {shortRoot(r.id)}
                    </option>
                  ))}
                </select>
              </label>
              {!portal && (
                <>
                  <button className={btn} onClick={() => manage('add-root')}>
                    <FolderOpen size={15} />
                    选择目录
                  </button>
                  {rule.root && (
                    <button
                      className="text-button"
                      onClick={async () => {
                        if (
                          await confirm({
                            title: '移除授权目录',
                            detail: rootName(rule.root) + ' 下的保存规则将一并删除。项目文件不会被删除。',
                            confirm: '移除',
                          })
                        )
                          manage('remove-root', { id: rule.root });
                      }}
                    >
                      移除授权
                    </button>
                  )}
                </>
              )}
            </div>
            {rule.root ? (
              !portal && <DirectoryPath path={rootName(rule.root)} key={rule.root} />
            ) : (
              <p>
                {portal
                  ? '请联系管理员添加授权目录。'
                  : '选择项目父目录后，获准访问本栏目的访客可扫描其中的项目。'}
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
                    <label key={key}>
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
                  ))}
                </div>
              )}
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
            <div className="grb-line grb-save">
              {canModify && (
                <>
                  <input
                    className="grb-grow"
                    aria-label="规则名称"
                    placeholder="规则名称"
                    maxLength={64}
                    value={rule.name}
                    onChange={(e) => setRule({ ...draft, name: e.target.value })}
                  />
                  <button
                    className={btn}
                    disabled={!rule.name.trim() || !complete}
                    onClick={() => manage('save-rule', rule)}
                  >
                    {info.rules.some((r) => r.name === rule.name) ? '更新规则' : '保存规则'}
                  </button>
                </>
              )}
              <button className="run-button" disabled={!canPreview} onClick={preview}>
                生成预览
              </button>
            </div>
          </fieldset>
          {locked && !running && !result && (
            <p role="status">
              {busy === 'scan' || busy === 'preview' ? '正在扫描仓库…' : '正在读取或保存设置…'}
            </p>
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
                  {ready && result.expires && !running && <span>
                    预览有效至 {new Date(result.expires).toLocaleTimeString()}，生成新预览会使此前的预览失效。
                  </span>}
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
                </div>
                {selectable && (
                  <div className="grb-select">
                    {['全选本页', '全选筛选结果', '反选筛选结果', '清空选择'].map((label, i) => (
                      <button
                        key={label}
                        disabled={locked}
                        className="text-button"
                        onClick={() =>
                          select(
                            i === 0 ? slice : i === 3 ? rows : displayed,
                            i === 2 ? 'invert' : i === 3 ? 'clear' : 'all',
                          )
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {!locked &&
                  (pages > 1 ||
                    (selectable && !conflict && chosen.length > 0) ||
                    (pending && canPreview)) && (
                    <button
                      className="secondary-button grb-skip"
                      onClick={() =>
                        list.current?.querySelector<HTMLElement>('.grb-footer button:enabled')?.focus()
                      }
                    >
                      跳到结果操作栏
                    </button>
                  )}
                <div className="grb-rows" key={page + status + filter}>
                  {!slice.length && <p>没有符合条件的项目。</p>}
                  {slice.map((r, index) => (
                    <article key={r.remote ? rowKey(r) : index}>
                      <div className="grb-line">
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
                        <span>
                          {r.pending
                            ? '待重新预览'
                            : r.state
                              ? states[r.state]
                              : r.reason
                                ? '已跳过'
                                : ready
                                  ? '匹配'
                                  : '已发现'}
                        </span>
                      </div>
                      {r.old && (
                        <code>
                          <Address value={r.old} />
                        </code>
                      )}
                      {r.push && <p>独立推送地址 {r.push}</p>}
                      {r.pending ? (
                        <div className="grb-pending">
                          {overrides.get(rowKey(r))?.nextRemote && (
                            <div>新远端名称 {overrides.get(rowKey(r))?.nextRemote}</div>
                          )}
                          {overrides.get(rowKey(r))?.next && <code>{overrides.get(rowKey(r))?.next}</code>}
                          {!overrides.has(rowKey(r)) && '已清空单独设置，将按规则生成预览'}
                        </div>
                      ) : (
                        r.next &&
                        r.next !== r.old && (
                          <code className="grb-next">
                            <span aria-hidden="true">→</span>
                            <span>
                              <Address value={r.next} />
                            </span>
                          </code>
                        )
                      )}
                      {r.reason && <p>{r.reason}</p>}
                      {!past && !result.undo && !result.retry && r.old && !r.push && (
                        <div className="grb-line">
                          {rule.mode !== 'protocol' && sourceValue(r.old, rule.mode) && (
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
                          <details>
                            <summary>单独设置目标</summary>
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
                          </details>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </div>
              {showFooter && (
                <div className="grb-footer" role="group" aria-label="结果操作栏">
                  {running ? (
                    <div className="grb-line" role="status">
                      <strong>{progress}</strong>
                      <button
                        className={btn}
                        onClick={() => void request('stop').catch((e) => setError(e.message))}
                      >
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
                            <button
                              className={btn}
                              disabled={page + 1 >= pages}
                              onClick={() => turnPage(page + 1)}
                            >
                              下一页
                            </button>
                          </div>
                        )}
                        {selectable && (
                          <div className="grb-line grb-submit">
                            <b>
                              已选 {chosen.length} / {rows.length} 项
                            </b>
                            <button
                              className="run-button"
                              disabled={!!conflict || !chosen.length}
                              onClick={execute}
                            >
                              确认{result.undo ? '撤销' : '修改'} {chosen.length} 个远端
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
