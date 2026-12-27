import { useEffect, useMemo, useState, useRef } from 'devkit:react';
import { useSources, reportRows } from '../../../tool-ui/TextReports';
import type { TextDesk } from '../../../tool-ui/tool-types';
import { pgNodes, pgSource, objectPosition } from '../plans';
import { Pager, PlanTable, PlanMode, PlanExport } from './PlanViews';

type Node = ReturnType<typeof pgNodes>[number];
const labels = [
  '路径',
  '节点',
  '关系',
  '累计毫秒（含子节点）',
  '成本',
  '估计行',
  '实际行',
  '倍率',
  '条件',
  '耗时占比',
  '循环',
];
const span = (n: number) => (Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0);
function Meter({ percent }: { percent: number }) {
  return (
    <span className="pg-meter" aria-hidden="true">
      <i style={{ width: span(percent) + '%' }} />
    </span>
  );
}
function Time({ item }: { item: Node }) {
  return (
    <section className="report-card pg-cost">
      <header className="tr-head">
        <h2>{item.name}</h2>
        {item.table && <b className="tr-value">{item.table}</b>}
      </header>
      <div className="tr-pad">
        <small>{item.ms ? '累计耗时 · 含子节点' : '未提供完整计时 · 估计成本'}</small>
        <strong>{item.ms ? item.ms + ' ms' : item.cost || '—'}</strong>
        {item.share && <Meter percent={parseFloat(item.share)} />}
      </div>
      <div className="tr-foot">
        <span>{item.share ? '占根节点 ' + item.share : '根耗时不可用'}</span>
        <span>{item.loops ? '循环 ' + item.loops + ' 次' : '未提供循环数'}</span>
      </div>
    </section>
  );
}
function Estimate({ item }: { item: Node }) {
  const max = Math.max(+item.expected, +item.actual, 1);
  return (
    <section className="report-card pg-rows">
      <header className="tr-head">
        <h2>行数偏差</h2>
        <small>{item.table || item.name}</small>
      </header>
      <div className="tr-pad">
        {!item.ratio ? (
          <span>
            {!item.expected
              ? '未提供估计行数'
              : !item.actual
                ? '未提供实际行数'
                : +item.expected === 0
                  ? '估计为 0 行，无法计算倍率'
                  : '缺少有效行数'}
          </span>
        ) : (
          <strong data-warn={+item.ratio >= 10 || +item.ratio <= 0.1}>{Number(item.ratio)}×</strong>
        )}
        {(
          [
            ['估计', item.expected],
            ['实际', item.actual],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <Meter percent={(+value * 100) / max} />
            <span>{value ? value + ' 行' : '未提供'}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Postgres(desk: TextDesk) {
  const { Frame, Code, task, ready, maximized } = desk;
  const [selection, select] = useState('');
  const [tree, mode] = useState(true);
  const [hidden, hide] = useState<string[]>([]);
  const [conditions, inspect] = useState(false);
  const plan = useRef<HTMLDivElement>(null);
  const navigating = useRef(false);
  useEffect(() => {
    select('');
    mode(true);
    hide([]);
    inspect(false);
  }, [task.input]);
  const rows = useMemo(() => (ready ? reportRows(task.output) : []), [task.output, ready]);
  const source = useMemo(() => (ready ? JSON.parse(task.input) : undefined), [task.input, ready]);
  const nodes = useMemo(() => pgNodes(rows), [rows]);
  const groups = useMemo(() => new Map(nodes.map((n) => [n.path, n])), [nodes]);
  const parents = useMemo(() => new Set(nodes.map((n) => n.parent)), [nodes]);
  const peaks = useMemo(
    () =>
      nodes
        .filter((n) => n.depth && n.ms)
        .sort((a, b) => +b.ms - +a.ms)
        .slice(0, 5),
    [nodes],
  );
  const entries = useMemo(() => {
    if (!hidden.length) return nodes;
    const set = new Set(hidden);
    let skip = '';
    return nodes.filter((n) => {
      if (skip && n.path.startsWith(skip)) return false;
      skip = set.has(n.path) ? n.path + '.' : '';
      return true;
    });
  }, [nodes, hidden]);
  const current = groups.get(selection) ?? nodes[0];
  const size = 80;
  const page = Math.floor(Math.max(0, entries.indexOf(current)) / size);
  const pages = Math.ceil(entries.length / size);
  const single = nodes.length === 1;
  const docs = useSources(desk, { title: 'EXPLAIN JSON', meta: 'PostgreSQL · ' + nodes.length + ' 个节点' });
  const detail = useMemo(() => current && pgSource(source, current.path), [source, current]);
  const raw = detail?.json ?? '';
  const highlight = useMemo(() => {
    const index = raw.split('\n').findIndex((line) => /^\s*"Actual Rows"\s*:/.test(line));
    return index < 0 ? undefined : index + 1;
  }, [raw]);
  function locate(path: string, focus = true) {
    navigating.current = focus;
    hide((list) => list.filter((key) => !path.startsWith(key + '.')));
    select(path);
    inspect(false);
  }
  useEffect(() => {
    if (!tree || !navigating.current) return;
    navigating.current = false;
    const el = plan.current?.querySelector<HTMLElement>('button[aria-pressed=true]');
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'nearest' });
  }, [current, tree, entries]);
  function fold(item: Node) {
    select(item.path);
    inspect(false);
    hide((keys) => (keys.includes(item.path) ? keys.filter((k) => k !== item.path) : [...keys, item.path]));
  }
  const peak = (
    <button
      type="button"
      className="text-button"
      disabled={!peaks.length}
      onClick={() => peaks[0] && locate(peaks[0].path)}
    >
      定位最耗时子节点
    </button>
  );
  const views = ready && (
    <PlanMode
      tree={tree}
      change={(v) => {
        navigating.current = v;
        mode(v);
      }}
    />
  );
  const path =
    current &&
    current.path
      .split('.')
      .map((_, i, steps) => groups.get(steps.slice(0, i + 1).join('.'))!)
      .filter(Boolean);
  const actions = ready && !single && (
    <nav className="rp-line sql-plan-tools" aria-label="计划路径">
      {views}
      {tree && (
        <>
          {path?.map((item) => (
            <button
              type="button"
              className="text-button"
              key={item.path}
              aria-label={item.label}
              aria-current={item === current}
              onClick={() => locate(item.path)}
            >
              {item.label}
            </button>
          ))}
          <div className="rp-line rp-end">
            {peaks.length > 1 && (
              <select
                aria-label="耗时最高的子节点"
                value={peaks.find((n) => n === current)?.path || ''}
                onChange={(e) => {
                  if (e.target.value) locate(e.target.value);
                }}
              >
                <option value="">耗时前 {peaks.length} 项</option>
                {peaks.map((n) => (
                  <option key={n.path} value={n.path}>
                    {n.label} · {n.ms} ms
                  </option>
                ))}
              </select>
            )}
            {peak}
          </div>
        </>
      )}
    </nav>
  );
  return (
    <Frame
      inputLabel="完整计划"
      outputLabel="节点原文"
      settings={
        <>
          {docs.strip}
          {ready && single && (
            <>
              {views}
              {tree && peak}
            </>
          )}
        </>
      }
      accept=".json,.txt"
      commands={desk.largeReport}
      showRouting={false}
      onShow={docs.onShow}
      extra={<PlanExport desk={desk} count={nodes.length} />}
    >
      {ready && !maximized && actions}
      {ready && !tree && !maximized && (
        <PlanTable labels={labels} rows={rows} path={current.path} pick={(key) => locate(key, false)} />
      )}
      {ready && tree && current && (
        <div className={'pg-layout ' + (single || maximized ? 'tr-stack' : 'tr-columns')}>
          {!maximized &&
            (!single ? (
              <section className="report-card pg-tree">
                <header className="tr-head">
                  <h2>执行计划树</h2>
                  <small>
                    累计耗时含子节点 · {entries.length} / {nodes.length} 项
                  </small>
                </header>
                <div className="pg-columns">
                  <span>节点</span>
                  <span>耗时占比</span>
                  <span>毫秒</span>
                  <span>估计</span>
                  <span>实际</span>
                </div>
                <div className="pg-items" ref={plan}>
                  {entries.slice(page * size, (page + 1) * size).map((n) => (
                    <div key={n.path} data-current={n === current}>
                      {parents.has(n.path) && (
                        <button
                          className="pg-fold text-button"
                          type="button"
                          aria-expanded={!hidden.includes(n.path)}
                          aria-label={'展开或折叠节点 ' + n.path}
                          onClick={() => fold(n)}
                        >
                          {hidden.includes(n.path) ? '▸' : '▾'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="pg-columns"
                        aria-pressed={n === current}
                        onClick={() => locate(n.path, false)}
                      >
                        <span style={{ paddingInlineStart: Math.min(9, n.depth) * 13 }}>{n.label}</span>
                        {n.share ? (
                          <Meter percent={parseFloat(n.share)} />
                        ) : (
                          <small>{!n.ms ? '估计成本' : '—'}</small>
                        )}
                        <span>{n.ms || n.cost || '—'}</span>
                        <span>{n.expected || '—'}</span>
                        <span>{n.actual || '—'}</span>
                      </button>
                    </div>
                  ))}
                </div>
                <div className="tr-foot">
                  <span>{current.label}</span>
                  <span>
                    {current.share
                      ? '占根节点 ' + current.share
                      : current.ms
                        ? current.ms + ' ms'
                        : '估计成本 ' + (current.cost || '—')}
                  </span>
                  <span>{current.loops ? '循环 ' + current.loops + ' 次' : '未提供循环数'}</span>
                  <Pager count={pages} current={page} change={(i) => locate(entries[i * size].path)} />
                </div>
              </section>
            ) : (
              <div className="tr-columns">
                <Time item={current} />
                <Estimate item={current} />
              </div>
            ))}
          <div className="tr-stack">
            {!single && !maximized && <Estimate item={current} />}
            <Code
              side="output"
              title="节点原文"
              value={raw}
              language="json"
              highlight={highlight}
              label="节点原文"
              extraClass="pg-original"
              copyLabel="复制节点"
              subtitle={<small>{current.label}</small>}
              actions={
                <>
                  <button
                    type="button"
                    className="text-button"
                    aria-expanded={conditions}
                    onClick={() => inspect(!conditions)}
                  >
                    条件与估算依据
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => docs.reveal('input', detail && objectPosition(task.input, detail.keys))}
                  >
                    定位输入
                  </button>
                </>
              }
              heading={
                conditions && (
                  <div className="tr-pad pg-conditions">
                    {detail?.conditions.length ? (
                      detail.conditions.map(([key, value]) => (
                        <div key={key}>
                          <span>{key}</span> <code>{JSON.stringify(value)}</code>
                        </div>
                      ))
                    ) : (
                      <p>未提供过滤条件与成本依据。</p>
                    )}
                    {current.expected && <p>估计行数取自 Plan Rows = {current.expected}。</p>}
                  </div>
                )
              }
            />
          </div>
        </div>
      )}
      <Code
        side="input"
        title="EXPLAIN JSON"
        language="json"
        hidden={!docs.visible('input')}
        placeholder="粘贴 PostgreSQL 的 EXPLAIN (FORMAT JSON) 结果"
      />
    </Frame>
  );
}
