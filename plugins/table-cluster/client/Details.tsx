import { useLayoutEffect, useMemo, useRef, useId, useState } from 'devkit:react';
import { Pager, goTo } from '../../../tool-ui/TaskSurface';
import { exportTable } from '../export';
import { normalize } from '../rules';

const size = 10;
const labels = { space: '前后或连续空格', case: '大小写', width: '全半角' };

function reason(group, o) {
  return Object.entries(labels)
    .filter(([rule]) => {
      if (o[rule] === 'no') return false;
      const alone = { ...o, [rule]: 'no' };
      const first = normalize(group[0].value, alone);
      return group.some(({ value }) => normalize(value, alone) !== first);
    })
    .map(([, title]) => title)
    .join('、');
}
function Value({ text }) {
  return (
    <code className="cluster-value">
      {text.split(/(\s+)/).map((v, i) =>
        i % 2 ? (
          <mark key={i} title="空白字符">
            {v.replace(/\n/g, '↵').replace(/\t/g, '⇥').replace(/\s/g, '␣')}
          </mark>
        ) : (
          v
        ),
      )}
    </code>
  );
}

function Queue({ groups, active, choose, decisions, skipped, count, basis }) {
  const page = Math.floor(active / size);
  return (
    <section className="dk-card">
      <div className="dk-bar dk-head">
        <h2>候选组</h2>
        <span className="dk-tag" role="status">
          已确认 {count} / {groups.length} 组
        </span>
        <small className="dk-end">第 {active + 1} 组</small>
      </div>
      <div className="cluster-queue">
        {groups.slice(page * size, page * size + size).map((g, i) => {
          const id = page * size + i;
          const ok = decisions[id] !== undefined;
          return (
            <button
              type="button"
              key={id}
              aria-pressed={active === id}
              aria-label={'第 ' + (id + 1) + ' 组 ' + (decisions[id] ?? g[0].value)}
              onClick={() => choose(id)}
              onKeyDown={(e) => {
                const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
                if (step) {
                  e.preventDefault();
                  choose(Math.max(0, Math.min(id + step, groups.length - 1)), true);
                }
              }}
            >
              <small>{String(id + 1).padStart(2, '0')}</small>
              <b>
                <Value text={decisions[id] ?? g[0].value} />
              </b>
              <span className="dk-muted">{basis[id]}</span>
              <span>{g.length} 项</span>
              <span className={ok ? 'dk-good dk-tag' : 'dk-muted'}>
                {ok ? '已确认' : skipped[id] ? '保留原文' : '待核对'}
              </span>
            </button>
          );
        })}
      </div>
      {groups.length > size && (
        <div className="dk-foot">
          <Pager
            label="候选组"
            page={page}
            size={size}
            count={groups.length}
            change={(p) => choose(p * size, true)}
          />
        </div>
      )}
    </section>
  );
}

function Variants({ group, picked, set, decide, last }) {
  const name = useId();
  const rows = group.filter((item) => item.value !== picked).reduce((n, a) => n + a.rows.length, 0);
  return (
    <section className="dk-card">
      <div className="dk-bar dk-head">
        <h2>选择标准值</h2>
        <span className="dk-end dk-muted">按出现次数排序</span>
      </div>
      <div className="cluster-choices dk-pane">
        {group.map(({ value, rows }) => (
          <label key={value}>
            <input type="radio" name={name} checked={value === picked} onChange={() => set(value)} />
            <Value text={value} />
            <span>{rows.length} 次</span>
            <span>
              第 {rows.slice(0, 20).join('、')} 行{rows.length > 20 ? ' 等（列出前 20 行）' : ''}
            </span>
          </label>
        ))}
      </div>
      <div className="dk-bar dk-line">
        <div className="dk-grow">
          归并到 <Value text={picked} />　<span className="dk-tag dk-good">影响 {rows} 行</span>
        </div>
        <button type="button" className="dk-button" onClick={() => decide(false)}>
          保留原文
        </button>
        <button type="button" className="secondary-button dk-primary" onClick={() => decide(true)}>
          {last ? '归并到此值' : '确认并下一组'}
        </button>
      </div>
    </section>
  );
}

function Records({ result, header, basis, active, choices, skipped, choose }) {
  const start = header ? 1 : 0;
  const records = new Map();
  result.groups.forEach((group, i) => group.forEach((item) => item.rows.forEach((n) => records.set(n, i))));
  return (
    <table className="dk-table cluster-records">
      <thead>
        <tr>
          <th>来源行</th>
          <th>原值</th>
          <th>建议值</th>
          <th>归并依据</th>
        </tr>
      </thead>
      <tbody>
        {result.data.slice(start).map((row, j) => {
          const n = start + j + 1;
          const i = records.get(n);
          const group = result.groups[i];
          const value = row[result.col];
          return (
            <tr key={n} data-active={i === active || undefined}>
              <td>
                {group ? (
                  <button
                    type="button"
                    className="dk-button"
                    aria-label={'查看来源第 ' + n + ' 行的候选组'}
                    onClick={() => choose(i, true)}
                  >
                    {n}
                  </button>
                ) : (
                  n
                )}
              </td>
              <td>
                <Value text={value ?? ''} />
              </td>
              <td>{group ? <Value text={skipped[i] ? value : (choices[i] ?? group[0].value)} /> : '—'}</td>
              <td>{skipped[i] ? '保留原文' : (basis[i] ?? '—')}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function Details({ result, save, o, source, load }) {
  const { groups } = result;
  const [decisions, setDecisions] = useState({});
  const [skipped, setSkipped] = useState({});
  const [receipts, record] = useState({});
  const [saving, savingFile] = useState(false);
  async function download(kind, name) {
    if (saving) return;
    savingFile(true);
    try {
      const path = await save(() => exportTable(result, decisions, kind)[kind], name);
      if (path) record(previous => ({ ...previous, [kind]: path }));
    } finally {
      savingFile(false);
    }
  }
  const [active, select] = useState(0);
  const [proposal, setProposal] = useState(null);
  const root = useRef(null);
  const count = Object.keys(decisions).length;
  const kept = Object.values(skipped).filter(Boolean).length;
  const ext = result.delimiter === '\t' ? 'tsv' : 'csv';
  const group = groups[active];
  const picked = proposal ?? decisions[active] ?? group?.[0].value;
  const basis = useMemo(() => groups.map((g) => reason(g, o)), [groups]);
  const short = result.data.length <= 9;
  // Focus the new group as it mounts. A later frame could steal focus from the source editor.
  const focusTarget = useRef(null);
  useLayoutEffect(() => {
    if (focusTarget.current) goTo(root.current?.querySelector(focusTarget.current));
    focusTarget.current = null;
  }, [active]);
  function choose(i, focus = false) {
    const queue = '.cluster-queue [aria-pressed=true]';
    if (i === active && focus) goTo(root.current?.querySelector(queue));
    focusTarget.current = i !== active && focus ? queue : null;
    select(i);
    setProposal(null);
  }
  function decide(ok) {
    if (saving) return;
    record({});
    const next = { ...decisions };
    if (ok) next[active] = picked;
    else delete next[active];
    setDecisions(next);
    setSkipped({ ...skipped, [active]: !ok });
    if (active + 1 < groups.length) {
      choose(active + 1);
      focusTarget.current = '.cluster-choices :checked';
    } else setProposal(null);
  }
  const exports = (
    <div className="dk-bar cluster-export">
      <small>已确认 {count} 组 · 保留原文 {kept} 组 · 待核对 {groups.length - count - kept} 组
        {count ? ' · 仅替换已确认组' : ' · 至少确认一组后可另存'}</small>
      <button
        type="button"
        className="secondary-button"
        disabled={!count || saving}
        onClick={() => download('copy', 'cleaned.' + ext)}
      >
        另存清洗副本 .{ext}
      </button>
      <button
        type="button"
        className="secondary-button"
        disabled={!count || saving}
        onClick={() => download('map', 'replacements.csv')}
      >
        另存映射 .csv
      </button>
      {receipts.copy && <small>清洗副本 · {receipts.copy}</small>}
      {receipts.map && <small>映射表 · {receipts.map}</small>}
    </div>
  );
  const files = source({
    title: '依据来源',
    collapsed: true,
    showPick: false,
    tools: (
      <>
        {load}
        {exports}
      </>
    ),
    under: short && (
      <Records
        {...{
          result,
          header: o.header !== 'no',
          basis,
          active,
          choices: { ...decisions, [active]: picked },
          skipped,
          choose,
        }}
      />
    ),
    footer: <small className="dk-line">{result.message}</small>,
  });
  if (!group)
    return (
      <>
        <div className="dk-notice">当前列没有近似值，可更改目标列或匹配规则后再查找。</div>
        {files}
      </>
    );
  return (
    <>
      <div className="dk-split cluster-layout" ref={root}>
        <Queue {...{ groups, active, choose, decisions, skipped, count, basis }} />
        <div className="dk-stack">
          <Variants
            key={active}
            {...{ group, picked, set: setProposal, decide, last: active === groups.length - 1 }}
          />
          {!short && files}
        </div>
      </div>
      {short && files}
    </>
  );
}
