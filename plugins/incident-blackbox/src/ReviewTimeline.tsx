import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Clock3, Pencil, MessageSquarePlus, Save } from 'lucide-react';
import { MotionButton } from 'devkit:v1/Motion';
import { type SnapshotDetail, type TimelineEvent, type Review, timeText, dateText, latencySeries } from './incident-view';

type Props = {
  detail: SnapshotDetail;
  selected?: TimelineEvent;
  choose: (event: TimelineEvent) => void;
  adjust: (source: string, shiftMs: number) => void;
  error: (message: string) => void;
  canEdit: boolean;
  busy: boolean;
  note: string;
  tag: string;
  cause: string;
  hasCauseDraft: boolean;
  edit: (change: Partial<Review>) => void;
  add: () => void;
  save: () => Promise<unknown>;
};

function LatencyChart({ detail, selected }: Pick<Props, 'detail' | 'selected'>) {
  const [target, setTarget] = useState('');
  const fill = useId();
  const monitors = (detail.sections.monitors ?? []).filter((m) => (m.samples?.length ?? 0) >= 3);
  const monitor = monitors.find((m) => m.id === target) ?? monitors.find((m) => '监控:' + m.name === selected?.source) ?? monitors[0];
  if (!monitor?.samples) return null;
  const offset = detail.clockOffsets?.['监控:' + monitor.name] || 0;
  const series = latencySeries(monitor.samples, offset, selected);
  if (!series) return null;
  const { data, peak, marker, recovery, start, end } = series;
  const path = data.map((point) => point.x + ',' + point.y).join(' ');
  return (
    <section className="ops-card incident-chart">
      <header className="ops-toolbar">
        <strong>
          响应耗时 <small>ms</small>
        </strong>
        {monitors.length > 1 ? (
          <select value={monitor.id} aria-label="响应耗时监控项" onChange={(e) => setTarget(e.target.value)}>
            {monitors.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        ) : (
          <span>{monitor.name}</span>
        )}
        <div className="ops-row-actions">
          <span className="ops-badge" data-tone="danger">
            峰值 {peak} ms
          </span>
          {recovery && (
            <span className="ops-badge" data-tone="ok">
              恢复 {timeText(recovery.at)}
            </span>
          )}
        </div>
      </header>
      <div className="incident-plot">
        <svg
          role="img"
          aria-label={monitor.name + '，共 ' + data.length + ' 个采样，峰值 ' + peak + ' 毫秒'}
          viewBox="0 0 1000 100"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id={fill} x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".24" />
              <stop offset="1" stopColor="currentColor" stopOpacity=".015" />
            </linearGradient>
          </defs>
          {[10, 50, 92].map((y) => (
            <line key={y} x1="0" x2="1000" y1={y} y2={y} stroke="var(--line)" strokeDasharray="3 5" />
          ))}
          <polygon points={'0,100 ' + path + ' 1000,100'} fill={'url(#' + fill + ')'} />
          <polyline points={path} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          {marker !== null && (
            <line
              className="incident-marker"
              x1={marker}
              x2={marker}
              y1="0"
              y2="100"
              stroke="var(--accent)"
              strokeWidth="2"
              strokeDasharray="4 3"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {recovery && (
          <span
            className="incident-recovery"
            style={{ left: recovery.x / 10 + '%', top: recovery.y + '%' }}
            title={'恢复 ' + timeText(recovery.at)}
          />
        )}
      </div>
      <footer>
        <time>{marker === null || marker > 180 ? timeText(start) : ''}</time>
        {selected &&
          (marker === null ? (
            <small>所选事件在采样时段外</small>
          ) : (
            <time style={{ left: 'clamp(32px,' + marker / 10 + '%,calc(100% - 32px))' }}>{timeText(selected.alignedAt)}</time>
          ))}
        <time>{marker === null || marker < 820 ? timeText(end) : ''}</time>
      </footer>
    </section>
  );
}

function GrowingText({
  value,
  change,
  disabled,
  label,
  placeholder,
  limit,
}: {
  value: string;
  change: (value: string) => void;
  disabled: boolean;
  label: string;
  placeholder: string;
  limit: number;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const field = input.current;
    if (!field) return;
    function measure() {
      if (!field?.clientWidth) return;
      const top = field.scrollTop;
      field.style.height = 'auto';
      field.style.height = field.scrollHeight + field.offsetHeight - field.clientHeight + 'px';
      field.scrollTop = top;
    }
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (field.clientWidth !== width) {
        width = field.clientWidth;
        measure();
      }
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, [value]);
  return (
    <textarea
      ref={input}
      rows={2}
      value={value}
      aria-label={label}
      placeholder={placeholder}
      maxLength={limit}
      readOnly={disabled}
      onChange={(e) => change(e.target.value)}
    />
  );
}

const levels: Record<string, string> = { info: '信息', error: '错误', warn: '警告' };
export default function ReviewTimeline({
  detail,
  selected,
  choose,
  adjust,
  error,
  canEdit,
  busy,
  note,
  tag,
  cause,
  hasCauseDraft,
  edit,
  add,
  save,
}: Props) {
  const [filter, select] = useState('all');
  const [editing, write] = useState(hasCauseDraft);
  const eventDay = (value: string) => new Date(value).toLocaleDateString('zh-CN');
  const acrossDays =
    detail.timeline.length > 1 && eventDay(detail.timeline[0].alignedAt) !== eventDay(detail.timeline.at(-1)!.alignedAt);
  const sources = [...new Set(detail.timeline.map((e) => e.source))];
  const visible = detail.timeline.filter((e) => filter === 'all' || e.level === filter);
  const editor = useRef<HTMLDivElement>(null);
  return (
    <div className="incident-desk">
      <div className="incident-lane">
        <LatencyChart key={selected?.source} detail={detail} selected={selected} />
        <section className="ops-card incident-events">
          <header className="ops-toolbar">
            <strong>事件时间线 · {visible.length}</strong>
            <select value={filter} onChange={(e) => select(e.target.value)} aria-label="事件级别">
              <option value="all">全部级别</option>
              {Object.entries(levels).map(([key, value]) => (
                <option key={key} value={key}>
                  {value}
                </option>
              ))}
            </select>
          </header>
          {detail.coverage?.events && detail.coverage.events > 300 ? (
            <p>原始事件共 {detail.coverage.events} 条，留存前 300 条。</p>
          ) : null}
          {(detail.coverage?.incidents || 0) > 25 && <p>监控故障共 {detail.coverage?.incidents} 起，收录最近 25 起。</p>}
          <div className="incident-timeline">
            {visible.map((event) => (
              <article key={event.id} data-level={event.level} data-selected={event.id === selected?.id}>
                <button type="button" aria-pressed={event.id === selected?.id} onClick={() => choose(event)}>
                  <time title={dateText(event.alignedAt)}>
                    {acrossDays && (
                      <small>{new Date(event.alignedAt).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}</small>
                    )}
                    <span>{timeText(event.alignedAt)}</span>
                  </time>
                  <span className="event-dot" />
                  <span className="event-copy">
                    <strong>{event.message}</strong>
                    <small>
                      {event.source}
                      {event.timeBasis === 'capture' ? ' · 采集时间' : ''}
                      {event.shiftMs ? ' · 偏移 ' + event.shiftMs + ' ms' : ''}
                    </small>
                  </span>
                  <span
                    className="ops-badge"
                    data-tone={event.level === 'error' ? 'danger' : event.level === 'warn' ? 'warn' : undefined}
                  >
                    {levels[event.level] || event.level}
                  </span>
                </button>
                {event.id === selected?.id && (
                  <details className="incident-raw">
                    <summary>原始时间与事件详情</summary>
                    <p>
                      {event.at} · 偏移 {event.shiftMs || 0} ms
                    </p>
                    <pre className="ops-pre">{event.message}</pre>
                  </details>
                )}
              </article>
            ))}
            {!visible.length && <p role="status">暂无此类事件。</p>}
          </div>
          <footer className="ops-toolbar">
            <small>{Intl.DateTimeFormat().resolvedOptions().timeZone} · 按校准时间排序</small>
            {canEdit && sources.length > 0 && (
              <details className="incident-offset">
                <summary>
                  <Clock3 size={14} />
                  校准多源时间
                </summary>
                <div className="ops-form-grid">
                  {sources.map((src) => (
                    <label key={src} className="ops-field">
                      {src} · 偏移 (ms)
                      <input
                        key={detail.clockOffsets[src] || 0}
                        type="number"
                        step="1"
                        min={-86400000}
                        max={86400000}
                        defaultValue={detail.clockOffsets[src] || 0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur();
                        }}
                        onBlur={(e) => {
                          if (!e.currentTarget.validity.valid) {
                            error('时钟偏移须为 ±86,400,000 毫秒以内的整数。');
                            return;
                          }
                          const value = e.currentTarget.valueAsNumber || 0;
                          if (value !== (detail.clockOffsets[src] || 0)) adjust(src, value);
                        }}
                      />
                    </label>
                  ))}
                </div>
              </details>
            )}
          </footer>
        </section>
      </div>
      <aside className="incident-lane">
        <section className="ops-card incident-notes">
          <header className="ops-toolbar">
            <strong>事件批注</strong>
            <span className="ops-badge">{note ? '草稿' : '已保存 ' + (detail.annotations?.length || 0)}</span>
          </header>
          <div className="ops-toolbar">
            <b>{selected ? timeText(selected.alignedAt) + ' · ' + selected.source : '当前快照'}</b>
            {canEdit && (
              <select value={tag} aria-label="批注类型" disabled={busy} onChange={(e) => edit({ tag: e.target.value })}>
                {['线索', '根因', '止血', '待跟进'].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            )}
          </div>
          {canEdit ? (
            <>
              <GrowingText
                label="事件批注"
                value={note}
                change={(note) => edit({ note })}
                placeholder="向时间线追加协作排查批注…"
                limit={1000}
                disabled={busy}
              />
              <footer className="ops-toolbar">
                <small>{note.length} / 1000</small>
                <MotionButton className="run-button" busy={busy} disabled={!note.trim()} onClick={add}>
                  <MessageSquarePlus size={14} />
                  追加批注
                </MotionButton>
              </footer>
            </>
          ) : (
            <small>批注可在时间线查看。</small>
          )}
        </section>
        <div ref={editor} className="ops-card incident-cause">
          <header className="ops-toolbar">
            <strong>根因分析</strong>
            {canEdit && !editing && (
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  write(true);
                  requestAnimationFrame(() => editor.current?.querySelector('textarea')?.focus());
                }}
              >
                <Pencil size={14} />
                编辑根因
              </button>
            )}
          </header>
          {editing && canEdit ? (
            <>
              <GrowingText
                value={cause}
                limit={2000}
                label="初步根因"
                placeholder="记录初步根因与止血结论…"
                disabled={busy}
                change={(rootCause) => edit({ rootCause })}
              />
              <div className="ops-toolbar">
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={() => {
                    edit({ rootCause: undefined });
                    write(false);
                  }}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={busy}
                  onClick={async () => {
                    if (await save()) write(false);
                  }}
                >
                  <Save size={14} />
                  保存根因
                </button>
              </div>
            </>
          ) : (
            <p>{cause || '待分析'}</p>
          )}
        </div>
      </aside>
    </div>
  );
}
