import {useMemo, useState} from 'devkit:react';
import {MotionDetails} from 'devkit:Motion';
import {parseCsv} from 'devkit:practical';
export function PauseChart({ text }: { text: string }) {
  const all = useMemo(
      () =>
        parseCsv(text, ',')
          .slice(1)
          .filter((r) => r[0]),
      [text],
    ),
    [at, setAt] = useState(0),
    [cursor, setCursor] = useState(0),
    start = Math.min(at, Math.max(0, all.length - 200)),
    rows = all.slice(start, start + 200),
    selected = Math.min(cursor, rows.length - 1),
    event = rows[selected];
  const max = Math.max(1, ...rows.map((r) => +r[3]));
  return (
    <MotionDetails className="workbench-disclosure" open>
      <summary>GC 停顿 · {all.length} 次</summary>
      <svg viewBox="0 0 800 130" role="img" aria-label="按日志先后绘制的停顿毫秒">
        {rows.map((r, i) => {
          const height = (+r[3] / max) * 118;
          return (
            <rect
              key={i}
              onPointerEnter={() => setCursor(i)} onClick={() => setCursor(i)}
              x={(800 * i) / rows.length}
              y={125 - height}
              height={Math.max(1, height)}
              width={Math.max(1, 800 / rows.length - 1)}
              fill={i === selected ? 'var(--text)' : 'var(--accent)'}
            >
              <title>
                {r[1]} · {r[2]} · {r[3]} ms · {r[4]}
              </title>
            </rect>
          );
        })}
      </svg>
      {event && <label className="analysis-cursor">选中事件
        <input type="range" min={0} max={rows.length - 1} value={selected}
          onChange={e => setCursor(Number(e.target.value))} />
        <output>第 {start + selected + 1} 次 · {event.slice(1, 3).join(' · ')} · {event[3]} ms · {event.slice(4).filter(Boolean).join(' · ')}</output>
      </label>}
      {all.length > 200 && (
        <label>
          起始事件 {start + 1}
          <input
            type="range"
            value={start}
            min={0}
            max={all.length - 200}
            onChange={(e) => setAt(+e.target.value)}
          />
        </label>
      )}
    </MotionDetails>
  );
}
export function ThreadGroups({ text }: { text: string }) {
  const rows = useMemo(() => parseCsv(text, ',', true, Number.MAX_SAFE_INTEGER).slice(1), [text]);
  const [selected, select] = useState(0);
  const row = rows[selected] ?? rows[0];
  if (!row) return null;
  return <div className="thread-inspector">
    <label>线程状态与同栈组<select value={rows.indexOf(row)} onChange={e => select(Number(e.target.value))}>
      {rows.map((group, i) => <option key={i} value={i}>{group[0]} · {group[1]} 个线程 · {group[2].split('\n')[0]}</option>)}
    </select></label>
    <section aria-label="线程详情"><h3>{row[0]} · {row[1]} 个线程</h3>
      <dl><dt>线程名</dt><dd><pre>{row[2]}</pre></dd>
        <dt>等待锁 → 持有者</dt><dd><pre>{row[3] || '无已记录的等待锁'}</pre></dd>
        <dt>调用栈</dt><dd><pre>{row[4] || '无可用栈帧'}</pre></dd></dl></section>
  </div>;
}

