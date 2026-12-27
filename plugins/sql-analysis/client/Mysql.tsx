import { useMemo, useState, useEffect } from 'devkit:react';
import { TextInput } from 'devkit:TextControl';
import { useSources, reportRows } from '../../../tool-ui/TextReports';
import type { TextDesk } from '../../../tool-ui/tool-types';
import { PlanTable, PlanExport, PlanMode } from './PlanViews';
import { mysqlKeys, mysqlSource, accessTree } from './mysql-source';
import { objectPosition } from '../plans';

const headers = [
  '节点路径',
  '计划树',
  '表',
  '访问方式',
  '所用索引',
  '每次估读行数',
  '通过率 %',
  '排序',
  '依据（原始字段）',
];
type Access = ReturnType<typeof accessTree>['nodes'][number];
function Estimate({ current, locate }: { current: Access; locate: () => void }) {
  const { table, count, access, key, percent, sort } = current;
  const ratio = Number(percent);
  const measured = !!percent && Number.isFinite(ratio) && ratio >= 0 && ratio <= 100;
  const fields = [
    ['access_type', access],
    ['key', key],
    ['rows_examined_per_scan', count],
    ['filtered', percent],
  ].filter(([, value]) => value && value !== '未知' && value !== '未声明');
  return (
    <section className="report-card mq-estimate">
      <header className="tr-head">
        <h2>{table || current.label}</h2>
        {table && <small>每次扫描估值</small>}
        <button type="button" className="text-button" onClick={locate}>
          定位 JSON
        </button>
      </header>
      {table && (
        <div className="mq-stats">
          {measured && (
            <div
              className="mq-ring"
              style={{ background: 'conic-gradient(var(--success) ' + ratio + '%, var(--line) 0)' }}
            >
              <div>
                <strong>{percent}%</strong>
                <small>通过率</small>
              </div>
            </div>
          )}
          <div>
            <small>每次估读</small>
            <strong>{count === '未知' ? '未提供' : count + ' 行'}</strong>
            {access !== '未知' && (
              <span>
                {access}
                {key && key !== '未声明' ? ' · ' + key : ''}
              </span>
            )}
            {!measured && <small>未提供有效通过率</small>}
          </div>
        </div>
      )}
      {!!fields.length && (
        <dl className="tr-pad">
          {fields.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {sort && <div className="tr-foot">{sort}</div>}
    </section>
  );
}

export function Mysql(desk: TextDesk) {
  const { task, ready, Frame, Code, maximized } = desk;
  const [selected, pick] = useState('');
  const [query, search] = useState('');
  const [limit, more] = useState(100);
  const [open, toggle] = useState(false);
  const [tree, mode] = useState(true);
  const [raw, show] = useState(true);
  useEffect(() => {
    pick('');
    more(100);
    toggle(false);
    search('');
    mode(true);
    show(true);
  }, [task.input]);
  const rows = useMemo(() => (ready ? reportRows(task.output) : []), [task.output, ready]);
  const info = useMemo(() => accessTree(rows), [rows]);
  const needle = query.trim().toLowerCase();
  const visible = useMemo(
    () => (needle ? info.leaves.filter((n) => n.needle.includes(needle)) : info.leaves),
    [info, needle],
  );
  const item = info.byPath.get(selected);
  const leaf = visible.find((n) => n.path === selected || n.parents.includes(selected)) ?? visible[0];
  const current = !tree && item ? item : item && leaf?.parents.includes(selected) && !needle ? item : leaf;
  const source = useMemo(() => (ready ? JSON.parse(task.input) : undefined), [ready, task.input]);
  const snippet = useMemo(() => (current ? mysqlSource(source, current.path) : ''), [source, current]);
  const highlight = useMemo(() => {
    const line = snippet.split('\n').findIndex((s) => /^\s*"rows_examined_per_scan":/.test(s));
    return line >= 0 ? line + 1 : undefined;
  }, [snippet]);
  const docs = useSources(desk, { title: 'EXPLAIN JSON', meta: 'MySQL 8 · ' + info.count + ' 个节点' });
  const simple = visible.length === 1 && !needle;
  const parents = leaf?.parents.map((path) => info.byPath.get(path)!).filter(Boolean) ?? [];
  function locate() {
    const path = mysqlKeys(current.path);
    docs.reveal('input', path && objectPosition(task.input, path));
  }
  function select(path: string) {
    pick(path);
    show(true);
    if (!tree) {
      search('');
      more(Math.max(100, info.leaves.findIndex((n) => n.path === path || n.parents.includes(path)) + 1));
    }
  }
  const tools = ready && (
    <div className="rp-line mq-tools">
      <PlanMode tree={tree} change={mode} />
      {tree && (
        <>
          <TextInput
            type="search"
            aria-label="筛选表、索引或路径"
            placeholder="按表、索引或路径筛选"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              more(100);
            }}
          />
          {query && (
            <button type="button" className="text-button" onClick={() => search('')}>
              清空筛选
            </button>
          )}
        </>
      )}
    </div>
  );
  const results = current && (
    <Code
      side="output"
      title={current.path}
      language="json"
      label="当前 JSON 节点"
      copyLabel="复制节点"
      value={snippet}
      highlight={highlight}
      extraClass="mq-node"
      actions={
        <>
          <button type="button" className="text-button" aria-expanded={raw} onClick={() => show(!raw)}>
            {raw ? '收起原文' : '查看原文节点'}
          </button>
          <button type="button" className="text-button" onClick={locate}>
            编辑计划
          </button>
        </>
      }
      body={raw ? undefined : <span />}
      footer={
        <span>
          {current.table || current.label} · {raw ? snippet.length + ' 字符' : '已收起'}
        </span>
      }
    />
  );
  const nav = !maximized && (
    <section className="report-card mq-access">
      <header className="tr-head">
        <h2>访问路径</h2>
        <small>
          {needle ? visible.length + ' 条匹配 · ' : ''}
          {info.count} 个节点
        </small>
      </header>
      {leaf && (
        <div className="tr-pad mq-path">
          {!!parents.length && (
            <button
              className="text-button"
              type="button"
              aria-label="展开祖先路径"
              aria-expanded={open}
              onClick={() => toggle(!open)}
            >
              {open ? '▾' : '▸'} {parents.map((n) => n.label).join(' › ')}
            </button>
          )}
          <button type="button" className="text-button" onClick={() => desk.copy(current.path)}>
            复制路径
          </button>
        </div>
      )}
      {open && leaf && (
        <div className="mq-parents">
          {parents.map((n) => (
            <button
              type="button"
              key={n.path}
              className="text-button"
              aria-pressed={current === n}
              onClick={() => {
                search('');
                select(n.path);
              }}
            >
              {n.path}
            </button>
          ))}
        </div>
      )}
      {!leaf && (
        <p role="status" className="tr-pad">
          没有匹配的节点。
        </p>
      )}
      <div className="tr-list">
        {visible.slice(0, limit).map((n) => (
          <button
            type="button"
            key={n.path}
            title={n.path}
            aria-pressed={current === n}
            onClick={() => select(n.path)}
          >
            <span>{n.subscript}</span>
            <b>{n.table || n.label}</b>
            {n.access && n.access !== '未知' ? <span className="tr-value">{n.access}</span> : <span />}
            <code>{n.key && n.key !== '未声明' ? n.key : n.sort}</code>
          </button>
        ))}
      </div>
      {simple && leaf?.table && (
        <div className="tr-pad mq-mini">
          {leaf.count !== '未知' && (
            <div>
              <span>每次估读</span>
              <strong>{leaf.count} 行</strong>
            </div>
          )}
          {leaf.percent !== '未知' && (
            <div>
              <span>通过率</span>
              <strong>{leaf.percent}%</strong>
            </div>
          )}
        </div>
      )}
      {visible.length > limit && (
        <div className="tr-foot">
          <span>
            {limit} / {visible.length}
          </span>
          <button type="button" className="text-button" onClick={() => more(limit + 100)}>
            再显示 100 个节点
          </button>
        </div>
      )}
    </section>
  );
  return (
    <Frame
      settings={docs.strip}
      extra={<PlanExport desk={desk} count={rows.length} />}
      commands={desk.largeReport}
      inputLabel="完整计划"
      outputLabel="原文节点"
      showRouting={false}
      onShow={docs.onShow}
      accept=".json,.txt"
    >
      {!maximized && tools}
      {ready && !tree && !maximized && (
        <PlanTable rows={rows} path={current?.path} labels={headers} pick={select} />
      )}
      {ready && tree && (
        <div className={'mq-grid tr-columns'} data-simple={simple} data-full={!!maximized}>
          {nav}
          {current && !maximized && (
            <Estimate
              current={current}
              locate={() => {
                show(true);
                desk.focusDocument('output');
              }}
            />
          )}
          {results}
        </div>
      )}
      <Code
        side="input"
        title="EXPLAIN JSON"
        language="json"
        hidden={!docs.visible('input')}
        placeholder="粘贴 MySQL 8 EXPLAIN FORMAT=JSON 计划"
      />
    </Frame>
  );
}
