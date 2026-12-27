import { useMemo, useState, useRef, useEffect } from 'devkit:react';
import { ArrowRight } from 'devkit:icons';
import type { TextDesk } from '../../../tool-ui/tool-types';
import { reportRows, useSources } from '../../../tool-ui/TextReports';
import { threadIndex } from '../inspection';

type Selection = { filter: string; group: number; member?: number };
const initial = { filter: '', group: 0 };
export function ThreadView(desk: TextDesk) {
  const { task, ready, Frame, Code, maximized, narrow } = desk;
  const groups = useMemo(
    () => (ready ? threadIndex(task.input, reportRows(task.output)) : []),
    [ready, task.output, task.input],
  );
  const [selection, set] = useState<Selection>(initial);
  const [back, remember] = useState<Selection[]>([]);
  const [list, show] = useState(false);
  const [member, pick] = useState(0);
  const [limit, expand] = useState(80);
  useEffect(() => {
    set(initial);
    remember([]);
    show(false);
    pick(0);
    expand(80);
  }, [task.input]);
  const target = useRef<HTMLDivElement>(null);
  const summary = useMemo(() => {
    const totals = new Map<string, number>();
    let count = 0;
    for (const g of groups) {
      count += g.count;
      totals.set(g.state, (totals.get(g.state) ?? 0) + g.count);
    }
    return { totals, count };
  }, [groups]);
  const filter = summary.totals.has(selection.filter) ? selection.filter : '';
  const visible = filter ? groups.filter((g) => g.state === filter) : groups;
  const current = visible.find((g) => g.index === selection.group) ?? visible[0];
  const origin = current?.threads[member] ?? current?.threads[0];
  const docs = useSources(desk, {
    title: '线程转储',
    meta: summary.count + ' 个线程 · ' + groups.length + ' 个同栈组',
  });
  const compact = summary.count <= 4;
  function locate() {
    docs.reveal('input', origin?.start);
  }
  function focus(group: number) {
    requestAnimationFrame(() => {
      const button = target.current?.querySelector<HTMLButtonElement>('[data-group="' + group + '"]');
      button?.focus({ preventScroll: true });
      button?.scrollIntoView({ block: 'nearest' });
    });
  }
  function jump(next: Selection, restore = false) {
    if (!current) return;
    if (restore) remember(back.slice(0, -1));
    else remember([...back, { group: current.index, filter, member }]);
    set(next);
    pick(next.member ?? 0);
    expand(Math.max(limit, next.group + 1));
    show(false);
    if (narrow) requestAnimationFrame(() => desk.focusDocument('output'));
    else focus(next.group);
  }
  return (
    <Frame
      outputLabel="锁与栈帧"
      inputLabel="转储原文"
      accept=".log,.txt,.dump"
      commands={desk.largeReport}
      settings={docs.strip}
      showRouting={false}
      onShow={(role) => {
        if (role === 'output') show(false);
        docs.onShow(role);
      }}
    >
      {current && !maximized && (
        <div className="tr-columns jt-desk">
          {(!narrow || list) && (
            <section className="report-card" aria-label="线程组">
              <header className="tr-head">
                <h2>按状态分组</h2>
                <select
                  aria-label="线程状态"
                  value={filter}
                  onChange={(e) => {
                    set({ group: -1, filter: e.target.value });
                    pick(0);
                    expand(80);
                    remember([]);
                  }}
                >
                  <option value="">全部 · {summary.count}</option>
                  {[...summary.totals].map(([name, n]) => (
                    <option key={name} value={name}>
                      {name} · {n}
                    </option>
                  ))}
                </select>
              </header>
              <div ref={target} className="tr-list jt-list">
                {visible.slice(0, limit).map((g) => (
                  <button
                    type="button"
                    key={g.index}
                    data-group={g.index}
                    aria-pressed={g === current}
                    onClick={() => {
                      set({ group: g.index, filter });
                      remember([]);
                      pick(0);
                      show(false);
                      if (narrow) requestAnimationFrame(() => desk.focusDocument('output'));
                    }}
                  >
                    <span
                      className="tr-value"
                      data-tone={g.state === 'BLOCKED' ? 'warn' : g.state === 'RUNNABLE' ? 'good' : ''}
                    >
                      {g.state}
                    </span>
                    <b>{g.names[0]}</b>
                    <span className="tr-note">{g.count} 个线程</span>
                  </button>
                ))}
              </div>
              <footer className="tr-foot">
                共 {visible.length} 组
                {visible.length > limit && (
                  <button type="button" className="text-button" onClick={() => expand(limit + 80)}>
                    再显示 80 组
                  </button>
                )}
                <button type="button" className="text-button" title="导出结果文件" onClick={desk.download}>
                  导出所有线程组
                </button>
              </footer>
            </section>
          )}
          {(!narrow || !list) && (
            <section tabIndex={-1} className="report-card output-card jt-info" aria-label="锁与栈帧">
              <header className="tr-head">
                <div className="rp-line">
                  <h2>{origin?.name ?? current.names[0]}</h2>
                  <span className="tr-value">{current.state}</span>
                </div>
                <div className="rp-line">
                  {narrow && (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => {
                        show(true);
                        focus(current.index);
                      }}
                    >
                      返回分组
                    </button>
                  )}
                  {!!back.length && (
                    <button type="button" className="text-button" onClick={() => jump(back.at(-1)!, true)}>
                      返回原线程组
                    </button>
                  )}
                  {origin && (
                    <button type="button" className="text-button" onClick={locate}>
                      原文第 {origin.line} 行
                    </button>
                  )}
                </div>
              </header>
              {!!current.locks.length && (
                <div className="jt-links">
                  {current.locks.map(({ id, waiter, owner, target }) => (
                    <div key={id} className="jt-link" data-compact={compact}>
                      <span>
                        <b>{waiter ?? current.names[0]}</b>
                        <small>等待线程</small>
                      </span>
                      <ArrowRight size={15} aria-hidden />
                      <span>
                        <code>{id}</code>
                        <small>等待的锁</small>
                      </span>
                      <ArrowRight size={15} aria-hidden />
                      <span>
                        <b>{owner}</b>
                        <small>持有者</small>
                      </span>
                      {target !== undefined && (
                        <button
                          type="button"
                          className="text-button"
                          onClick={() =>
                            jump({
                              filter: '',
                              group: target,
                              member: Math.max(
                                0,
                                groups[target].threads.findIndex((t) => t.name === owner),
                              ),
                            })
                          }
                        >
                          查看持锁线程组
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <header className="tr-head">
                <h2>调用栈</h2>
                {current.stack && (
                  <button type="button" className="text-button" onClick={() => desk.copy(current.stack)}>
                    复制当前栈
                  </button>
                )}
              </header>
              {origin ? (
                <pre className="tr-raw jt-source">
                  {origin.lines.map((line, i) =>
                    line.trim() && !/^"|java\.lang\.Thread\.State:/.test(line) ? (
                      <span key={i} data-lock={line.includes('<')}>
                        <i>{origin.line + i}</i>
                        {line.trim()}
                      </span>
                    ) : null,
                  )}
                </pre>
              ) : (
                <pre className="tr-raw tr-pad">{current.stack}</pre>
              )}
              {!current.stack && <p className="tr-pad">此线程组没有记录调用栈。</p>}
              <footer className="tr-foot">
                同栈线程 · {current.count}
                {current.threads.length > 1 && (
                  <select aria-label="查看同栈线程" value={member} onChange={(e) => pick(Number(e.target.value))}>
                    {current.threads.map((thread, i) => (
                      <option key={i} value={i}>
                        {thread.name}
                      </option>
                    ))}
                  </select>
                )}
              </footer>
            </section>
          )}
        </div>
      )}
      <Code
        side="input"
        title="线程转储原文"
        language="text"
        highlight={ready ? origin?.line : undefined}
        highlightEnd={ready ? origin?.end : undefined}
        hidden={ready && !compact && !docs.visible('input')}
        actions={
          ready &&
          !compact && (
            <button type="button" className="text-button" onClick={docs.hide}>
              收起原文
            </button>
          )
        }
        placeholder="粘贴 Java 线程转储，保留线程名、状态与锁信息"
      />
      {ready && !maximized && (
        <div className="rp-line">
          <button type="button" className="text-button" title="复制结果" onClick={() => desk.copy(task.output)}>
            复制所有线程组
          </button>
          {desk.resultRouting}
        </div>
      )}
    </Frame>
  );
}
