import { useMemo, useState, useEffect } from 'devkit:react';
import { saveText } from 'devkit:files';
import { csv } from '../../../sdk/tool';
import { reportRows, useSources } from '../../../tool-ui/TextReports';
import type { TextDesk } from '../../../tool-ui/tool-types';
import { pauses } from '../inspection';

type Pause = ReturnType<typeof pauses>['events'][number];
const fixed = (n: number) => Number(n.toFixed(6));
function pauseScale(peak: number) {
  if (!peak) return 1;
  const base = 10 ** Math.floor(Math.log10(peak));
  return ([1, 2, 4, 5, 8, 10].find((v) => v * base >= peak) ?? 10) * base;
}
function Chart({
  series,
  peak,
  current,
  select,
}: {
  series: Pause[];
  peak: Pause;
  current: Pause;
  select: (i: number) => void;
}) {
  const max = pauseScale(peak.ms);
  const few = series.length <= 6;
  return (
    <div className="gc-plot" data-few={few} aria-label="停顿毫秒">
      <div className="gc-levels" aria-hidden>
        {[4, 3, 2, 1, 0].map((n) => (
          <span key={n}>{fixed((max * n) / 4)} ms</span>
        ))}
      </div>
      <div className="gc-bars" style={{ gridTemplateColumns: `repeat(${series.length},minmax(0,1fr))` }}>
        {series.map((event, i) => (
          <button
            key={event.index}
            type="button"
            aria-label={'第 ' + (event.index + 1) + ' 次 · ' + event.type + ' · ' + event.ms + ' ms'}
            title={event.type + ' · ' + event.ms + ' ms'}
            tabIndex={current === event ? 0 : -1}
            aria-pressed={current === event}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              e.preventDefault();
              const index = i + (e.key === 'ArrowLeft' ? -1 : 1);
              if (series[index]) {
                select(series[index].index);
                const button = e.currentTarget.parentElement?.children[index] as HTMLButtonElement;
                button?.focus({ preventScroll: true });
              }
            }}
            onClick={() => select(event.index)}
          >
            <span style={{ height: (100 * event.ms) / max + '%' }}>
              {(few || event === peak) && <b>{fixed(event.ms)} ms</b>}
            </span>
            {few && (
              <small>
                #{event.index + 1} {event.type}
              </small>
            )}
          </button>
        ))}
      </div>
      {!few && (
        <div className="gc-axis">
          {[0, 0.25, 0.5, 0.75, 1].map((k) => (
            <span key={k}>#{series[Math.round(k * (series.length - 1))].index + 1}</span>
          ))}
        </div>
      )}
    </div>
  );
}

export function Pauses(desk: TextDesk) {
  const { task, Frame, Code, ready, maximized } = desk;
  const data = useMemo(() => reportRows(ready ? task.output : ''), [ready, task.output]);
  const { events, summary, peak } = useMemo(() => pauses(data), [data]);
  const [index, pick] = useState<number>();
  const [start, move] = useState(0);
  const [filter, choose] = useState('');
  useEffect(() => {
    pick(undefined);
    move(0);
    choose('');
  }, [task.input]);
  const current = events[index ?? peak?.index] ?? peak;
  const from = Math.min(
    Math.max(0, events.length - 200),
    index === undefined && peak?.index >= 200 ? Math.max(0, peak.index - 100) : start,
  );
  const window = events.slice(from, from + 200);
  const visible = events.filter((e) => !filter || e.type === filter);
  const found = visible.indexOf(current);
  const first = Math.max(0, Math.min(found - 3, visible.length - 8));
  const [manual, page] = useState<number>();
  const shown = Math.min(manual ?? first, Math.max(0, visible.length - 8));
  const docs = useSources(desk, { title: 'GC 日志', meta: events.length + ' 次停顿' });
  function select(n: number) {
    if (!events[n]) return;
    pick(n);
    page(undefined);
    if (n < from || n >= from + 200) move(Math.max(0, Math.min(n - 100, events.length - 200)));
    else move(from);
  }
  function locate(event: Pause) {
    select(event.index);
    const index = task.input
      .split('\n', event.line)
      .slice(0, -1)
      .reduce((n, line) => n + line.length + 1, 0);
    docs.reveal('input', index);
  }
  async function save(stats: boolean) {
    const table = stats
      ? [
          ['统计', '停顿毫秒'],
          ['峰值', peak.ms],
          ...summary.filter((r) => r[2].startsWith('P')).map((row) => row.slice(2, 4)),
        ]
      : [['行', '运行时间', '停顿类型', '停顿毫秒', '堆变化', '分布'], ...data.filter((row) => row[0])];
    try {
      const message = await saveText(csv(table), stats ? 'GC-统计.csv' : 'GC-事件.csv');
      desk.onNotice(message, message === '已取消保存' ? 'info' : 'success');
    } catch (error) {
      desk.onNotice(error instanceof Error ? error.message : '保存失败', 'error');
    }
  }
  const skipped = summary.find((r) => !r[2].startsWith('P'));
  return (
    <Frame
      inputLabel="日志原文"
      outputLabel="暂停事件"
      onShow={docs.onShow}
      settings={docs.strip}
      commands={desk.largeReport}
      showRouting={false}
      accept=".txt,.log"
      extra={
        ready && (
          <button type="button" className="text-button" onClick={() => save(true)}>
            导出统计
          </button>
        )
      }
    >
      <Code
        side="input"
        title="GC 日志"
        hidden={!docs.visible('input')}
        language="text"
        highlight={current?.line}
        placeholder="打开 GC 日志或粘贴带暂停时长的记录"
      />
      {ready && current && !maximized && (
        <>
          <div className="gc-metrics">
            {[
              ['最大停顿', String(peak.ms)],
              ...summary.filter((r) => /^P\d+$/.test(r[2])).map((r) => r.slice(2, 4)),
            ].map(([title, n]) => (
              <section className="report-card tr-pad" key={title}>
                <span>{title}</span>
                <strong>{fixed(+n)} ms</strong>
              </section>
            ))}
          </div>
          {skipped && (
            <p className="tr-note">
              {skipped[2]} · {skipped[5]}
            </p>
          )}
          <div className="tr-columns gc-desk">
            <section className="report-card output-card" tabIndex={-1}>
              <header className="tr-head">
                <h2>按日志事件序号 · 停顿毫秒</h2>
                {events.length > 200 && (
                  <label>
                    起始事件 {from + 1}
                    <input
                      aria-label="起始事件"
                      type="range"
                      value={from}
                      min={0}
                      max={events.length - 200}
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        move(next);
                        pick(Math.max(next, Math.min(current.index, next + 199)));
                        page(undefined);
                      }}
                    />
                  </label>
                )}
                <button type="button" className="text-button" onClick={() => select(peak.index)}>
                  定位峰值
                </button>
              </header>
              <Chart series={window} peak={peak} current={current} select={select} />
            </section>
            <section aria-label="当前停顿" className="report-card gc-event">
              <header className="tr-head">
                <h2>
                  第 {current.index + 1} 次 · {current.type}
                </h2>
                <input
                  aria-label="选中事件"
                  type="range"
                  min={0}
                  max={events.length - 1}
                  value={current.index}
                  onChange={(e) => select(Number(e.target.value))}
                />
              </header>
              <div className="tr-pad">
                <span>暂停时间</span>
                <strong>{fixed(current.ms)} ms</strong>
                <div>
                  堆内存 <b>{current.heap.replace('->', ' → ') || '未记录'}</b>
                </div>
              </div>
              <footer className="tr-foot">
                运行时间 {current.uptime || '未记录'}
                <button type="button" className="text-button" onClick={() => locate(current)}>
                  原文第 {current.line} 行
                </button>
              </footer>
            </section>
          </div>
          <section className="report-card">
            <header className="tr-head">
              <h2>事件明细 · {events.length} 次</h2>
              <select
                aria-label="停顿类型"
                value={filter}
                onChange={(e) => {
                  choose(e.target.value);
                  page(undefined);
                }}
              >
                <option value="">全部类型</option>
                {[...new Set(events.map((e) => e.type))].map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </select>
              <button type="button" className="secondary-button" onClick={() => save(false)}>
                导出事件 CSV
              </button>
            </header>
            {found === -1 && <p className="tr-note tr-pad">当前事件不在列表筛选范围内。</p>}
            <div className="gc-table">
              <table>
                <thead>
                  <tr>
                    <th>序号</th>
                    <th>原文</th>
                    <th>运行时间</th>
                    <th>类型</th>
                    <th>停顿</th>
                    <th>堆变化</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.slice(shown, shown + 8).map((e) => (
                    <tr key={e.line} data-current={e === current} onClick={() => select(e.index)}>
                      <th scope="row">
                        <button
                          type="button"
                          className="text-button"
                          aria-pressed={current === e}
                          onClick={() => select(e.index)}
                        >
                          #{e.index + 1}
                        </button>
                      </th>
                      <td>
                        <button
                          type="button"
                          className="text-button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            locate(e);
                          }}
                        >
                          第 {e.line} 行
                        </button>
                      </td>
                      <td>{e.uptime || '—'}</td>
                      <td>{e.type}</td>
                      <td>{fixed(e.ms)} ms</td>
                      <td>{e.heap.replace('->', ' → ') || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <footer className="tr-foot">
              {visible.length > 8 && (
                <>
                  <button
                    type="button"
                    className="text-button"
                    disabled={!shown}
                    onClick={() => page(Math.max(0, shown - 8))}
                  >
                    上一页
                  </button>
                  <span>
                    {shown + 1}–{shown + 8} / {visible.length}
                  </span>
                  <button
                    type="button"
                    className="text-button"
                    disabled={shown + 8 >= visible.length}
                    onClick={() => page(Math.min(visible.length - 8, shown + 8))}
                  >
                    下一页
                  </button>
                </>
              )}
              <button type="button" className="text-button" title="导出结果文件" onClick={desk.download}>
                下载完整报告
              </button>
              <button type="button" className="text-button" title="复制结果" onClick={() => desk.copy(task.output)}>
                复制完整报告
              </button>
              {desk.resultRouting}
            </footer>
          </section>
        </>
      )}
    </Frame>
  );
}
