import { useState, useRef } from 'devkit:react';

const weekday = (date) => '日一二三四五六'[new Date(date.slice(0, 10) + 'T00:00:00Z').getUTCDay()];
const iso = (y, m, d) => [y, String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('-');

function Calendar({ rows, selected, choose, basis }) {
  const [date, offset, stamp, reason] = rows[selected];
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const start = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const byDay = new Map();
  rows.forEach(([value], i) => {
    const key = value.slice(0, 10);
    if (!byDay.has(key)) byDay.set(key, i);
  });
  const previous = rows.findLastIndex(([value]) => value.slice(0, 7) < date.slice(0, 7));
  const next = rows.findIndex(([value]) => value.slice(0, 7) > date.slice(0, 7));
  return (
    <section className="dk-card">
      <header className="dk-bar dk-head">
        <h2>
          {year} 年 {month} 月
        </h2>
        <button
          type="button"
          aria-label="上一命中月份"
          className="dk-button dk-end"
          disabled={previous < 0}
          onClick={() => choose(previous)}
        >
          ‹
        </button>
        <button
          type="button"
          aria-label="下一命中月份"
          className="dk-button"
          disabled={next < 0}
          onClick={() => choose(next)}
        >
          ›
        </button>
      </header>
      <div className="qt-days">
        {'一二三四五六日'.split('').map((s) => (
          <small key={s}>{s}</small>
        ))}
        {Array.from({ length: days }, (_, i) => {
          const key = iso(year, month, i + 1);
          const index = byDay.get(key);
          const style = i === 0 ? { gridColumnStart: start + 1 } : undefined;
          return index === undefined ? (
            <span key={key} style={style}>
              {i + 1}
            </span>
          ) : (
            <button
              className="dk-button"
              type="button"
              key={key}
              style={style}
              aria-pressed={i + 1 === day}
              aria-label={key + ' 有触发'}
              onClick={() => choose(index)}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <section className="qt-selected" aria-label="当前命中" role="status">
        <div className="dk-bar">
          <strong className="dk-mono">{date}</strong>
          <span>周{weekday(date)}</span>
          <span className="dk-end">
            {basis.zone} · UTC{offset}
          </span>
        </div>
        <div className="dk-bar">
          <span>{reason}</span>
          {basis.changes.includes(date.slice(0, 10)) && <span className="dk-tag dk-caution">当日偏移变化</span>}
          <code className="dk-end">{stamp} ms</code>
        </div>
      </section>
    </section>
  );
}

export function Details({ result, exportsFor, copy, basis }) {
  const { rows } = result;
  const [selected, set] = useState(0);
  const [expanded, expand] = useState(-1);
  const list = useRef(null);
  if (!rows.length)
    return (
      <section className="dk-card dk-pad dk-stack">
        <h2>搜索范围内没有触发日期</h2>
        <p>{result.message}</p>
        <div className="dk-bar">{exportsFor()}</div>
      </section>
    );
  const long = rows.length > 10;
  function choose(index) {
    set(index);
    expand(-1);
    const active = list.current?.querySelectorAll('summary')?.[index];
    if (active && list.current) {
      const bounds = list.current.getBoundingClientRect(),
        item = active.getBoundingClientRect();
      if (item.top < bounds.top || item.bottom > bounds.bottom) list.current.scrollTop += item.top - bounds.top;
    }
  }
  return (
    <div className="dk-split qt-results">
      <Calendar {...{ selected, rows, choose, basis }} />
      <section className="dk-card qt-times">
        <header className="dk-bar dk-head">
          <h2>未来 {rows.length} 次</h2>
          <button
            type="button"
            className="dk-button dk-end"
            onClick={() => copy(() => rows.map(([date, offset]) => date + ' UTC' + offset).join('\n'))}
          >
            复制时间序列
          </button>
        </header>
        <div className="qt-cells qt-label">
          <span>日期</span>
          <span>星期</span>
          <span>时刻</span>
          {long && <span>时间戳（毫秒）</span>}
        </div>
        <div className="dk-pane" aria-label="触发日期与匹配规则" ref={list}>
          {rows.map(([date, offset, stamp, reason], i) => (
            <details open={i === expanded} key={stamp} data-active={selected === i || undefined}>
              <summary
                className="qt-cells"
                onClick={(e) => {
                  e.preventDefault();
                  set(i);
                  expand(i === expanded ? -1 : i);
                }}
              >
                <span>{date.slice(0, 10)}</span>
                <span>周{weekday(date)}</span>
                <span>{date.slice(11)}</span>
                {long && <span>{stamp}</span>}
              </summary>
              <section className="dk-line dk-stack">
                <div>{reason}</div>
                <div className="dk-bar">
                  <span>UTC{offset}</span>
                  <code>{stamp} ms</code>
                </div>
              </section>
            </details>
          ))}
        </div>
        <footer className="dk-foot dk-bar">
          <span>{basis.zone}</span>
          <div className="dk-end dk-bar">{exportsFor()}</div>
        </footer>
      </section>
    </div>
  );
}
