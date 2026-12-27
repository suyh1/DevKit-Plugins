import { useRef, useMemo, useState, useLayoutEffect, useId } from 'devkit:react';
import { goTo, Pager } from '../../../tool-ui/TaskSurface';

const pageSize = 50;
const hues = [
  'var(--accent)',
  'light-dark(#00766b,#58ccbc)',
  'light-dark(#7350ba,#b3a1ff)',
  'light-dark(#9c5809,#e6ae6f)',
];
const clock = (n) => n.toLocaleString('en-US') + ' μs';
const tick = (n) =>
  n >= 1000 ? (n / 1000).toLocaleString('en-US', { maximumFractionDigits: 3 }) + ' ms' : clock(n);

function SpanInfo({ current: s, t, close, box, id }) {
  const parent = t.spans.find((item) => item.id === s.parent);
  const ratio = t.duration
    ? ((100 * s.duration) / t.duration).toLocaleString('en-US', { maximumFractionDigits: 3 }) + '%'
    : '—';
  return (
    <section className="jt-info dk-card" tabIndex={-1} ref={box} id={id} aria-label="跨度详情">
      <div className="dk-bar dk-head">
        <h2>
          {s.service} / {s.op}
        </h2>
        <code>Span {s.id}</code>
        {s.failed && <span className="dk-tag dk-bad">错误</span>}
        {s.issues.length > 0 && <span className="dk-tag dk-caution">{s.issues.join('、')}</span>}
        <button className="dk-button dk-end" type="button" onClick={close}>
          收起跨度详情
        </button>
      </div>
      <dl className="dk-line">
        <div>
          <dt>相对起点</dt>
          <dd>+{clock(s.offset)}</dd>
        </div>
        <div>
          <dt>耗时</dt>
          <dd>{clock(s.duration)}</dd>
        </div>
        <div>
          <dt>占整条调用链</dt>
          <dd>{ratio}</dd>
        </div>
        <div>
          <dt>自身耗时</dt>
          <dd>{s.self === null ? '无法可靠估算' : clock(s.self)}</dd>
        </div>
        <div>
          <dt>父节点</dt>
          <dd>{parent && parent.op !== s.parent ? parent.op + ' · ' + s.parent : s.parent || '—'}</dd>
        </div>
      </dl>
      {s.tags.length > 0 && (
        <div className="dk-bar dk-foot">
          {s.tags.map((tag, i) => (
            <code key={i}>{tag}</code>
          ))}
        </div>
      )}
    </section>
  );
}

function Axis({ duration, ticks }) {
  return (
    <div className="jt-axis" aria-hidden="true">
      <div className="jt-label">
        <span>服务 / 操作</span>
        <span>耗时</span>
      </div>
      <div className="jt-track">
        {Array.from({ length: duration ? ticks + 1 : 1 }, (_, i) => (
          <small key={i} style={{ left: (i / ticks) * 100 + '%' }}>
            {tick((duration * i) / ticks)}
          </small>
        ))}
      </div>
    </div>
  );
}

function SpanRow({ span: s, hue, inspect, active, duration, id }) {
  const ratio = (value) => (duration ? (100 * value) / duration + '%' : '0%');
  return (
    <button
      type="button"
      className="jt-row"
      onClick={(e) => inspect(e.currentTarget, s)}
      aria-expanded={active}
      aria-controls={active ? id : undefined}
      title={s.service + ' / ' + s.op + '　+' + clock(s.offset) + ' · ' + clock(s.duration)}
    >
      <span className="jt-label">
        <span>
          {s.service} / <strong>{s.op}</strong>
          {s.failed && <span className="dk-tag dk-bad">错误</span>}
          {s.issues.length > 0 && <span className="dk-tag dk-caution">{s.issues.join('、')}</span>}
        </span>
        <span>{clock(s.duration)}</span>
      </span>
      <span className="jt-track" aria-hidden="true">
        <span
          className="jt-span"
          style={{ left: ratio(s.offset), width: ratio(s.duration), background: s.failed ? 'var(--error)' : hue }}
        />
      </span>
    </button>
  );
}

export function Details({ result, source, upload, exportsFor }) {
  const [index, pick] = useState(0),
    [service, choose] = useState(''),
    [order, sort] = useState('time'),
    [page, go] = useState(0),
    [scale, zoom] = useState(1);
  const [current, set] = useState(null);
  const panel = useRef(null),
    box = useRef(null),
    origin = useRef(null),
    previous = useRef(scale);
  const detailId = useId();
  const t = result.timelines[index];
  const services = useMemo(() => [...new Set(t.spans.map((s) => s.service))], [t]);
  const visible = useMemo(() => {
    const spans = t.spans.filter((s) => !service || s.service === service);
    if (order === 'service') spans.sort((a, b) => a.service.localeCompare(b.service) || a.offset - b.offset);
    return spans;
  }, [t, order, service]);
  const slice = visible.slice(page * pageSize, (page + 1) * pageSize);
  const ticks = Math.min(t.duration || 1, 6 * scale);

  function reset(n = 0) {
    set(null);
    origin.current = null;
    go(n);
    panel.current?.scrollTo(0, 0);
  }
  function close() {
    set(null);
    const saved = origin.current;
    if (!saved || !panel.current) return;
    goTo(saved.element);
    // Focusing a zoomed row can itself pan a scroll container. Restore both axes.
    panel.current.scrollTo(saved.left, saved.top);
    origin.current = null;
  }
  function inspect(element, span) {
    if (current === span) return close();
    origin.current = { element, left: panel.current.scrollLeft, top: panel.current.scrollTop };
    set(span);
  }
  useLayoutEffect(() => {
    if (!current) return;
    // Keep a keyboard-selected bar in sight without losing the user's original pan.
    const panelNode = panel.current;
    const row = origin.current.element;
    const bar = row.querySelector('.jt-span');
    const left = panelNode.scrollLeft;
    const width = panelNode.clientWidth - row.querySelector('.jt-label').offsetWidth;
    if (bar.offsetLeft + bar.offsetWidth < left || bar.offsetLeft > left + width)
      panelNode.scrollLeft = bar.offsetLeft + (Math.min(bar.offsetWidth, width) - width) / 2;
    goTo(box.current);
  }, [current]);
  useLayoutEffect(() => {
    if (!panel.current) return;
    const before = previous.current;
    previous.current = scale;
    const el = panel.current;
    const row = el.querySelector('.jt-row[aria-expanded=true] .jt-span');
    if (row) {
      const viewport = el.clientWidth - el.querySelector('.jt-label').offsetWidth;
      el.scrollLeft = row.offsetLeft + Math.min(row.offsetWidth, viewport) / 2 - viewport / 2;
      if (origin.current) origin.current.left = el.scrollLeft;
    } else el.scrollLeft *= scale / before;
  }, [scale]);
  const trace = (
    <>
      <label className="dk-check">
        Trace
        <select
          aria-label="调用链"
          value={index}
          onChange={(e) => {
            pick(+e.target.value);
            choose('');
            reset();
            zoom(1);
          }}
        >
          {result.timelines.map((x, i) => (
            <option key={x.trace} value={i}>
              {x.trace}
            </option>
          ))}
        </select>
      </label>
      <small>{t.roots} 个根节点</small>
      <strong>{clock(t.duration)}</strong>
    </>
  );
  return (
    <>
      {source({
        title: 'Jaeger JSON',
        collapsed: true,
        showPick: false,
        hint: trace,
        tools: (
          <>
            {exportsFor('全部调用链')}
            {upload}
          </>
        ),
      })}
      <div
        className="dk-stack"
        onKeyDown={(e) => {
          if (current && e.key === 'Escape' && e.target.tagName !== 'SELECT') {
            e.preventDefault();
            e.stopPropagation();
            close();
          }
        }}
      >
        <section className="dk-card">
          <div className="dk-bar dk-line jt-toolbar">
            <label>
              服务
              <select
                aria-label="服务"
                value={service}
                onChange={(e) => {
                  choose(e.target.value);
                  reset();
                }}
              >
                <option value="">全部服务</option>
                {services.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              排列
              <select
                aria-label="排列"
                value={order}
                onChange={(e) => {
                  sort(e.target.value);
                  reset();
                }}
              >
                <option value="time">按开始时间</option>
                <option value="service">按服务分组</option>
              </select>
            </label>
            <small>共 {visible.length} 个 Span</small>
            <div className="dk-end dk-bar jt-zoom">
              <button
                type="button"
                className="dk-button"
                aria-label="缩小"
                disabled={scale === 1}
                onClick={() => zoom(scale - 1)}
              >
                −
              </button>
              <input
                aria-label="时间轴缩放"
                type="range"
                min="1"
                max="10"
                value={scale}
                onChange={(e) => zoom(+e.target.value)}
              />
              <button
                type="button"
                className="dk-button"
                aria-label="放大"
                disabled={scale === 10}
                onClick={() => zoom(scale + 1)}
              >
                ＋
              </button>
              <output>{scale * 100}%</output>
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  zoom(1);
                  panel.current.scrollLeft = 0;
                }}
              >
                适配
              </button>
            </div>
          </div>
          <div ref={panel} className="jt-panel" role="region" aria-label="调用时间轴" tabIndex={0}>
            <div className="jt-track-list" style={{ '--jt-zoom': scale, '--jt-grid': 100 / ticks + '%' }}>
              <Axis duration={t.duration} ticks={ticks} />
              {slice.map((s) => (
                <SpanRow
                  key={s.id}
                  span={s}
                  inspect={inspect}
                  active={s === current}
                  id={detailId}
                  duration={t.duration}
                  hue={hues[services.indexOf(s.service) % hues.length]}
                />
              ))}
            </div>
          </div>
          {visible.length > pageSize && (
            <div className="dk-foot">
              <Pager label="跨度" page={page} size={pageSize} count={visible.length} change={reset} />
            </div>
          )}
        </section>
        {current && <SpanInfo current={current} t={t} close={close} box={box} id={detailId} />}
        <small>{result.message}</small>
      </div>
    </>
  );
}
