import { GitFork } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { gitRequest, type Repository } from './git-api';
import { remoteAccess } from 'devkit:v1/remote';

type Summary = {
  checked: number;
  branch: string;
  head: string;
  upstream?: string;
  tracked?: boolean;
  ahead?: number;
  behind?: number;
  changed?: number;
  conflicts?: number;
};
type Entry = { data?: Summary; error?: string };
export function directoryScope(portal: boolean, repos: Repository[]) {
  return JSON.stringify([portal, portal ? remoteAccess()?.visitor : '', repos.map((r) => [r.id, r.access])]);
}
export function GitDirectory({
  portal,
  repos,
  active,
  open,
  generation,
  current,
  busy,
}: {
  portal: boolean;
  repos: Repository[];
  active: boolean;
  open: (id: string) => void;
  generation: number;
  current?: string;
  busy: boolean;
}) {
  const [query, search] = useState(''),
    [filter, show] = useState('all'),
    [page, setPage] = useState(0);
  const [pins, pin] = useState<string[]>([]),
    [recent, visit] = useState<string[]>([]);
  const [cache, update] = useState<Record<string, Entry>>({});
  const [all, scan] = useState(false),
    [running, setRunning] = useState(false);
  const [now, setNow] = useState(Date.now);
  const stop = useRef<(() => void) | null>(null),
    returnTo = useRef<HTMLButtonElement | null>(null);
  // Local calls may still be running after cancellation. Count them until they settle.
  const inFlight = useRef(new Set<Promise<void>>());
  const named = useMemo(() => repos.filter((r) => r.name.toLowerCase().includes(query.trim().toLowerCase())), [query, repos]);
  const byId = useMemo(() => new Map(named.map((item) => [item.id, item])), [named]);
  const ranked = filter === 'recent' ? recent : filter === 'pinned' ? pins : null;
  const result = ranked
    ? ranked.map((id) => byId.get(id)).filter((x): x is Repository => !!x)
    : named.filter((r) => {
        const row = cache[r.id]?.data;
        return filter === 'all' || (filter === 'conflict' ? !!row?.conflicts : !!row?.changed);
      });
  const lastPage = Math.max(0, Math.ceil(result.length / 25) - 1),
    currentPage = Math.min(page, lastPage);
  const visible = result.slice(currentPage * 25, currentPage * 25 + 25);
  const rail = useRef<HTMLElement>(null);
  const [showRail, setRail] = useState(false);
  useEffect(() => {
    const el = rail.current;
    if (active || !el) {
      setRail(false);
      return;
    }
    const observer = new ResizeObserver(() => setRail(el.clientWidth > 0));
    observer.observe(el);
    return () => observer.disconnect();
  }, [active, current]);
  useEffect(() => {
    if (current)
      visit((previous) => (previous[0] === current ? previous : [current, ...previous.filter((id) => id !== current)]));
  }, [current]);
  const recentRepos = useMemo(() => {
    const lookup = new Map(repos.map((row) => [row.id, row]));
    const order = new Set([...(current ? [current] : []), ...recent, ...pins, ...lookup.keys()]);
    return Array.from(order)
      .slice(0, 6)
      .map((id) => lookup.get(id))
      .filter((repo): repo is Repository => !!repo);
  }, [current, recent, pins, repos]);
  const ids = JSON.stringify((active ? (all ? repos : visible) : recentRepos).map((r) => r.id));
  const checked = repos.filter((r) => cache[r.id]?.data?.changed !== undefined).length;
  const lastGeneration = useRef(-1);
  const [retry, requestRetry] = useState(''),
    skip = useRef(false);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 15000);
    returnTo.current?.focus();
    return () => clearInterval(timer);
  }, [active]);
  useEffect(() => {
    if (!active && !showRail) return;
    if (skip.current) {
      skip.current = false;
      return;
    }
    const force = generation !== lastGeneration.current;
    lastGeneration.current = generation;
    const queue: string[] = active && retry ? [retry] : JSON.parse(ids);
    const pending = queue.filter(
      (id) => force || all || retry || !cache[id] || (!!cache[id].data && Date.now() - cache[id].data!.checked > 60000),
    );
    const abort = new AbortController();
    let staged: Record<string, Entry> = {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    function flush() {
      if (timer === undefined) return;
      clearTimeout(timer);
      timer = undefined;
      const batch = staged;
      staged = {};
      update((old) => ({ ...old, ...batch }));
      setNow(Date.now());
    }
    stop.current = () => {
      flush();
      abort.abort();
    };
    async function read(id: string) {
      let row: Entry;
      try {
        row = { data: await gitRequest<Summary>(portal, 'summary', { id }, abort.signal) };
      } catch (e) {
        row = { error: (e as Error).message };
      }
      if (!abort.signal.aborted) {
        staged[id] = row;
        timer ??= setTimeout(flush, 50);
      }
    }
    async function worker() {
      const pool = inFlight.current;
      while (!abort.signal.aborted && pending.length) {
        if (pool.size >= 3) {
          await Promise.race(pool);
          continue;
        }
        const task = read(pending.shift()!);
        pool.add(task);
        try {
          await task;
        } finally {
          pool.delete(task);
        }
      }
    }
    setRunning(!!pending.length);
    void Promise.all(Array.from({ length: 3 }, worker)).then(() => {
      if (!abort.signal.aborted) {
        flush();
        skip.current = !!retry;
        setRunning(false);
        scan(false);
        requestRetry('');
      }
    });
    return () => {
      clearTimeout(timer);
      abort.abort();
      stop.current = null;
    };
  }, [active, showRail, generation, ids, all, portal, retry]);
  return (
    <>
      {!active && current && (
        <aside ref={rail} className="git-recent" aria-label="近期仓库">
          <h3>
            近期仓库 <small>{repos.length} 个登记</small>
          </h3>
          {recentRepos.map((repo) => {
            const summary = cache[repo.id]?.data;
            const status = summary?.conflicts ? summary.conflicts + ' 冲突' : summary?.changed ? summary.changed + ' 处变更' : '';
            return (
              <button
                key={repo.id}
                className="git-recent-card"
                aria-current={current === repo.id || undefined}
                title={repo.root || repo.name}
                disabled={busy}
                onClick={() => open(repo.id)}
              >
                <GitFork size={17} />
                <span>
                  <strong>{repo.name}</strong>
                  <small>
                    {summary ? (
                      <>
                        {summary.branch === '(detached)' ? '分离 HEAD' : summary.branch}
                        {summary.upstream && summary.tracked !== false && (
                          <>
                            {' '}
                            · ↑ {summary.ahead} ↓ {summary.behind}
                          </>
                        )}
                      </>
                    ) : cache[repo.id]?.error ? (
                      '状态读取失败'
                    ) : (
                      '读取状态…'
                    )}
                  </small>
                </span>
                {status && <b data-warn={!!summary?.conflicts}>{status}</b>}
              </button>
            );
          })}
        </aside>
      )}
      <section className="git-panel git-directory" hidden={!active}>
        <header>
          <h3>仓库一览 · {result.length}</h3>
          <div className="git-actions">
            <input
              placeholder="搜索仓库名称"
              aria-label="搜索仓库名称"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                setPage(0);
              }}
            />
            <select
              aria-label="仓库筛选"
              value={filter}
              onChange={(e) => {
                show(e.target.value);
                setPage(0);
              }}
            >
              {Object.entries({
                all: '全部',
                recent: '最近访问',
                pinned: '已固定',
                changed: '有改动',
                conflict: '有冲突',
              }).map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
            <button
              className="secondary-button"
              onClick={() => {
                if (running) {
                  stop.current?.();
                  skip.current = all || !!retry;
                  setRunning(false);
                  scan(false);
                  requestRetry('');
                } else scan(true);
              }}
            >
              {running ? '停止检查' : '检查所有可见仓库'}
            </button>
          </div>
        </header>
        <p className="git-quiet">已检查 {checked} 个可读工作区。改动与冲突筛选只包含已检查结果，领先和落后按本地跟踪记录计算。</p>
        <div className="git-rows">
          {visible.map((r) => {
            const { data, error } = cache[r.id] || {};
            return (
              <div key={r.id} className="git-directory-row">
                <div>
                  <strong title={r.name}>{r.name}</strong>
                  <details>
                    <summary>位置 · {r.id.slice(0, 8)}</summary>
                    {r.root || r.name}
                  </details>
                </div>
                {error ? (
                  <div role="alert">
                    {error}
                    <button className="text-button" disabled={running} onClick={() => requestRetry(r.id)}>
                      重试
                    </button>
                  </div>
                ) : !data ? (
                  <span>待检查</span>
                ) : (
                  <div>
                    <b title={data.branch}>{data.branch === '(detached)' ? '分离 HEAD ' + data.head.slice(0, 8) : data.branch}</b>
                    <small>
                      {!data.head ? '等待首次提交 · ' : ''}
                      {data.changed === undefined
                        ? '仅历史'
                        : data.changed +
                          ' 个改动 · ' +
                          data.conflicts +
                          ' 个冲突 · ' +
                          (!data.upstream ? '未设置上游' : !data.tracked ? '上游未知' : '↑ ' + data.ahead + ' ↓ ' + data.behind)}
                    </small>
                    <small>
                      {new Date(data.checked).toLocaleTimeString()}
                      {now - data.checked > 60000 ? ' · 已过期' : ''}
                    </small>
                  </div>
                )}
                <div className="git-actions">
                  <button
                    className="text-button"
                    aria-pressed={pins.includes(r.id)}
                    onClick={() => pin((p) => (p.includes(r.id) ? p.filter((x) => x !== r.id) : [r.id, ...p]))}
                  >
                    {pins.includes(r.id) ? '取消固定' : '固定'}
                  </button>
                  <button
                    className="secondary-button git-directory-open"
                    onClick={(e) => {
                      returnTo.current = e.currentTarget;
                      open(r.id);
                    }}
                  >
                    打开
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        {!result.length && (
          <p className="git-quiet">
            当前筛选无结果。
            <button
              className="text-button"
              onClick={() => {
                search('');
                show('all');
                setPage(0);
              }}
            >
              清除筛选
            </button>
          </p>
        )}
        <div className="git-review-tools">
          <button className="text-button" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>
            上一页
          </button>
          <span>
            第 {currentPage + 1} / {lastPage + 1} 页
          </span>
          <button className="text-button" disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)}>
            下一页
          </button>
        </div>
      </section>
    </>
  );
}
