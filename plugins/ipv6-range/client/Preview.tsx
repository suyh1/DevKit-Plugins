import { useState, useMemo, useRef } from 'devkit:react';
import { TaskSurface, Find, useList, useNarrow, goTo } from '../../../tool-ui/TaskSurface';

function Verdict({ row }) {
  const valid = !!row[2];
  if (valid && row[8] === '—') return null;
  return (
    <span className={'dk-tag ' + (!valid ? 'dk-bad' : row[8] === '包含' ? 'dk-good' : 'v6-other')}>
      {valid ? row[8] : '需修正'}
    </span>
  );
}

function Details({ row, locate, copy, original }) {
  const [line, short, full, zone, prefix, first, last, total] = row;
  const exponent = 128 - Number(prefix);
  const power = String(exponent).replace(/\d/g, (v) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(v)]);
  return (
    <>
      <header className="dk-head dk-bar">
        <h2 className="dk-mono">
          {full ? short + (zone ? '%' + zone : '') + '/' + prefix : '第 ' + line + ' 行'}
        </h2>
        <Verdict row={row} />
        <button type="button" className="dk-button dk-end" onClick={() => locate(line)}>
          定位第 {line} 行
        </button>
      </header>
      {full ? (
        <>
          <section className="v6-total dk-pad">
            <div className="dk-bar">
              <h3>地址总数</h3>
              <button type="button" className="dk-button dk-end" onClick={() => copy(total)}>
                复制完整整数
              </button>
            </div>
            {exponent > 63 && <strong>2{power}</strong>}
            <code data-large={exponent > 63 || undefined}>{total}</code>
          </section>
          <dl className="v6-details">
            <dt>压缩地址</dt>
            <dd>
              <code>{short}</code>
            </dd>
            <dt>展开地址</dt>
            <dd>
              <code>{full}</code>
            </dd>
            {zone && (
              <>
                <dt>范围标识</dt>
                <dd>
                  <code>%{zone}</code>
                </dd>
              </>
            )}
            <dt>首地址</dt>
            <dd>
              <code>{first}</code>
            </dd>
            <dt>末地址</dt>
            <dd>
              <code>{last}</code>
            </dd>
          </dl>
          <div className="dk-line dk-bar">
            <button type="button" className="dk-button" onClick={() => copy(first + '\n' + last)}>
              复制地址范围
            </button>
            <button type="button" className="dk-button" onClick={() => copy(original)}>
              复制原始输入{zone && '（含范围标识）'}
            </button>
            <button type="button" className="dk-button" onClick={() => copy(full)}>
              复制展开地址{zone && '（不含范围标识）'}
            </button>
          </div>
        </>
      ) : (
        <p role="alert" className="dk-notice dk-bad">
          {short}
        </p>
      )}
    </>
  );
}

function Results({ result, task, source, locate, copy, exportsFor }) {
  const lines = useMemo(() => task.input.split(/\r?\n/), [task.input]);
  const [query, setQuery] = useState('');
  const [selected, select] = useState(null);
  const area = useRef(null),
    detail = useRef(null),
    lastButton = useRef(null);
  const narrow = useNarrow(area);
  const rows = result.rows;
  const records = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term
      ? rows.filter(
          (row) =>
            lines[row[0] - 1].toLowerCase().includes(term) ||
            row.some((x) => String(x).toLowerCase().includes(term)),
        )
      : rows;
  }, [query, rows, lines]);
  const list = useList(records);
  const active = list.visible.find((x) => x[0] === selected) ?? list.visible[0];
  function focusRow(row, button) {
    select(row[0]);
    lastButton.current = button;
    if (narrow) requestAnimationFrame(() => goTo(detail.current, 'start'));
  }
  return (
    <div className="dk-split v6-columns" ref={area}>
      <section className="dk-card">
        <header className="dk-bar dk-head">
          <h2>IPv6 输入</h2>
          <span className="dk-muted">
            {query ? records.length + ' / ' : ''}
            {rows.length} 行
          </span>
          <div className="dk-end">
            <Find
              label="筛选地址或判断"
              value={query}
              onChange={(v) => {
                list.change(0);
                setQuery(v);
              }}
            />
          </div>
        </header>
        <div className="dk-pane v6-list" ref={list.pane}>
          {!records.length && (
            <p className="dk-muted dk-line">{query ? '未找到匹配的地址。' : '没有非空地址，请编辑原文。'}</p>
          )}
          {list.visible.map((row) => (
            <div key={row[0]} data-current={row === active || undefined} className="v6-row">
              <button
                type="button"
                className="dk-button"
                onClick={() => {
                  select(row[0]);
                  locate(row[0]);
                }}
              >
                第 {row[0]} 行
              </button>
              <button
                type="button"
                className="v6-select"
                aria-pressed={active === row}
                onClick={(e) => focusRow(row, e.currentTarget)}
              >
                <code>{lines[row[0] - 1].slice(0, 170)}</code>
                <Verdict row={row} />
                {!row[2] && <small>{row[1]}</small>}
              </button>
            </div>
          ))}
        </div>
        {records.length > list.visible.length && <footer className="dk-foot">{list.pager}</footer>}
      </section>
      <div className="dk-stack">
        <section ref={detail} tabIndex={-1} className="dk-card">
          {active && <Details {...{ copy, locate, row: active, original: lines[active[0] - 1] }} />}
          <footer className="dk-bar dk-foot">
            {narrow && lastButton.current && (
              <button type="button" className="dk-button" onClick={() => goTo(lastButton.current)}>
                返回地址列表
              </button>
            )}
            <div className="dk-end dk-bar">{exportsFor('全部 ' + rows.length + ' 条')}</div>
          </footer>
        </section>
        {source({
          title: '输入原文',
          collapsed: true,
          hint: <small>{lines.length} 行</small>,
          under: !narrow && active && rows.length > 8 && (
            <div className="v6-fragment">
              {lines.slice(Math.max(0, active[0] - 2), active[0] + 1).map((s, i) => {
                const n = Math.max(1, active[0] - 1) + i;
                return (
                  <button
                    type="button"
                    key={n}
                    data-current={n === active[0] || undefined}
                    onClick={() => locate(n)}
                  >
                    <small>{n}</small>
                    <code>{s.slice(0, 170) || ' '}</code>
                  </button>
                );
              })}
            </div>
          ),
        })}
      </div>
    </div>
  );
}

export function Preview(props) {
  const {
    actions: { sample, status, execute, headingActions, receipt, error },
    source,
    o,
    d,
    busy,
    result,
    option,
  } = props;
  const [ask, show] = useState(false);
  const active = ask || !!o.contains;
  const field = useRef(null);
  return (
    <TaskSurface
      className="v6"
      actions={
        <>
          {sample}
          {status}
          <div className="dk-end dk-bar">
            {headingActions}
            <label className="dk-check">
              <input
                type="checkbox"
                checked={active}
                disabled={busy}
                onChange={(e) => {
                  show(e.target.checked);
                  if (!e.target.checked && o.contains) option('contains', '');
                  if (e.target.checked) requestAnimationFrame(() => field.current?.focus());
                }}
              />
              判断包含关系
            </label>
            {active && (
              <input
                type="text"
                disabled={busy}
                ref={field}
                aria-label={d.fields[0].label}
                className="dk-mono"
                placeholder="目标地址或子网"
                value={o.contains}
                onChange={(e) => option('contains', e.target.value)}
              />
            )}
            {execute}
          </div>
        </>
      }
    >
      {error}
      {result ? (
        <Results {...props} />
      ) : (
        source({ placeholder: '每行一个 IPv6 地址，可附前缀或范围标识。', rows: 26 })
      )}
      {receipt}
    </TaskSurface>
  );
}
