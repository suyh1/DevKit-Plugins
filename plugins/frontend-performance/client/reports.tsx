import {useMemo, useState} from 'devkit:react';
import {MotionDetails} from 'devkit:Motion';
import {parseCsv} from 'devkit:practical';
export function Samples({ text:source }: { text: string }) {
  const [head, ...rows] = useMemo(() => parseCsv(source, ',', true, Number.MAX_SAFE_INTEGER), [source]);
  const [cursor, setCursor] = useState(0);
  const timeline = head[0] === '起点 ms',
    stackIdx = timeline ? 2 : 3;
  const bars = rows.slice(0, 180).map((r) => ({
    label: r[stackIdx],
    start: timeline ? +r[0] : 0,
    parts: [+r[1]],
    duration: +r[1],
  }));
  const total = bars.reduce((n, r) => Math.max(n, r.start + r.duration), 1),
    palette = ['#71899c', '#816cb1', '#4390ae', '#c38b49', '#4d9273', '#577ac2'];
  const selected = Math.min(cursor, bars.length - 1);
  const current = bars[selected];
  const readout = current && <label className="analysis-cursor">采样
    <input type="range" min={0} max={bars.length - 1} value={selected} onChange={e => setCursor(Number(e.target.value))} />
    <output>{selected + 1}. {current.label} · 起点 {current.start} ms · 用时 {current.duration} ms</output>
  </label>;
  if (timeline) {
    const depth = Math.min(
      35,
      bars.reduce((n, b) => Math.max(n, b.label.split(' → ').length), 0),
    );
    return (
      <section>{readout}<svg viewBox={'0 0 1000 ' + Math.max(1, depth * 20)} role="img" aria-label="调用栈火焰图">
        {bars.flatMap((bar, i) =>
          bar.label
            .split(' → ')
            .slice(0, depth)
            .map((name, j) => (
              <rect
                key={i + '-' + j} onPointerEnter={() => setCursor(i)} onClick={() => setCursor(i)}
                stroke={i === selected ? 'var(--text)' : 'none'}
                x={(bar.start / total) * 1000}
                y={j * 20}
                width={(bar.duration / total) * 1000}
                height={19}
                fill={palette[(name.length + j) % 6]}
              >
                <title>
                  {name} · {bar.duration} ms
                </title>
              </rect>
            )),
        )}
      </svg></section>
    );
  }
  return (
    <MotionDetails className="workbench-disclosure" open>
      <summary>
        采样自身用时 · 前 {bars.length} 项
      </summary>
      {readout}
      <div className="analysis-bars">
        {bars.map((r, i) => (
          <div key={i} onClick={() => setCursor(i)} onPointerEnter={() => setCursor(i)}>
            <small title={r.label}>{r.label}</small>
            <span>
              {r.parts.map((n, j) => (
                <i
                  key={j}
                  style={{ marginLeft: j === 0 ? (r.start / total) * 100 + '%' : 0, width: (Math.max(0, n) / total) * 100 + '%', background: palette[j] }}
                  title={n + ' ms'}
                />
              ))}
            </span>
          </div>
        ))}
      </div>
    </MotionDetails>
  );
}
