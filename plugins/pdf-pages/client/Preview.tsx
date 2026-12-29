import { TaskSurface, goTo, Pager } from '../../../tool-ui/TaskSurface';
import { previewOrder, changeOrder } from '../order';
import { useState, useMemo, useRef, useEffect } from 'devkit:react';

function Thumbnail({ source, pageNumber, index, rotation }) {
  const canvas = useRef(null);
  const [warning, warn] = useState('');
  useEffect(() => {
    if (!source) return;
    let live = true,
      rendering;
    async function draw() {
      const page = await source.getPage(pageNumber);
      if (!live) return;
      const size = page.getViewport({ scale: 1 });
      const view = page.getViewport({ scale: 260 / Math.max(size.width, size.height) });
      const c = canvas.current;
      c.width = Math.round(view.width);
      c.height = Math.round(view.height);
      rendering = page.render({ canvas: c, viewport: view });
      await rendering.promise;
      page.cleanup();
    }
    warn('');
    void draw().catch(() => {
      if (live) warn('缩略图生成失败，请核对源文件。');
    });
    return () => {
      live = false;
      rendering?.cancel();
    };
  }, [source, pageNumber]);
  return warning ? (
    <span role="alert">{warning}</span>
  ) : (
    <canvas
      aria-label={`目标第 ${index + 1} 页缩略图`}
      style={{ transform: `rotate(${rotation}deg)` }}
      ref={canvas}
    />
  );
}

function useDocument(report) {
  const [source, setSource] = useState(null);
  const [warning, warn] = useState('');
  useEffect(() => {
    let live = true,
      loading,
      worker,
      renderer;
    async function open() {
      const pdf = await import(report.assetUrl('preview.mjs'));
      const data = await report.blob.arrayBuffer();
      if (!live) return;
      worker = new Worker(report.assetUrl('pdf.worker.mjs'), { type: 'module' });
      renderer = new pdf.PDFWorker({ port: worker });
      loading = pdf.getDocument({
        worker: renderer,
        data,
        isEvalSupported: false,
        useWasm: false,
        disableFontFace: true,
        disableAutoFetch: true,
        disableStream: true,
        isOffscreenCanvasSupported: false,
        maxImageSize: 4000000,
        stopAtErrors: true,
      });
      const result = await loading.promise;
      if (live) setSource(result);
    }
    setSource(null);
    warn('');
    if (report)
      void open().catch(() => {
        if (live) warn('无法生成缩略图，请检查 PDF 及本地预览资源。');
      });
    return () => {
      live = false;
      void loading?.destroy().catch(() => {});
      renderer?.destroy();
      worker?.terminate();
    };
  }, [report]);

  return { source, warning };
}
const keyOf = (entry) => entry.file + ':' + entry.page;
const pageSize = 12;

function Document({ actions, d, o, picker, slot, busy, report, change }) {
  const [group, setGroup] = useState('');
  const [selected, pick] = useState(0);
  const [history, remember] = useState([]);
  const current = useRef(null);
  const previous = slot.lastReport?.counts ? slot.lastReport : report;
  const { source, warning } = useDocument(previous);
  const counts = previous?.counts;
  const rows = useMemo(() => (previous ? JSON.parse(previous.rows) : []), [previous]);
  const order = useMemo(() => {
    if (!previous) return [];
    try {
      return previewOrder(o.pages, counts, rows, previous === report);
    } catch {
      return [];
    }
  }, [previous, report, counts, rows, o.pages]);
  const layout = useMemo(() => {
    const last = new Map(rows.map((entry, index) => [keyOf(entry), { ...entry, index }]));
    return order.map((entry, index) => ({ ...entry, index, rendered: last.get(keyOf(entry)) }));
  }, [order, rows]);
  const target = Math.max(0, Math.min(selected, layout.length - 1));
  const active = layout[target];
  const visible = group ? layout.filter((entry) => entry.file === group).sort((a, b) => a.page - b.page) : layout;
  const position = visible.findIndex((entry) => entry.index === target);
  const page = Math.max(0, Math.floor(position / pageSize));
  function select(index, focus = false) {
    pick(index);
    requestAnimationFrame(() => {
      if (focus) goTo(current.current);
      else current.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  function modify(operation) {
    const next = changeOrder(order, target, operation);
    remember([...history, { pages: o.pages, selected: target, group }]);
    change({ pages: next.pages });
    setGroup('');
    select(next.selected, true);
  }
  function undo() {
    const item = history.at(-1);
    if (!item) return;
    change({ pages: item.pages });
    remember(history.slice(0, -1));
    setGroup(item.group);
    select(item.selected, true);
  }
  function write(value) {
    change({ pages: value });
    remember([]);
    setGroup('');
    pick(0);
  }
  function switchView(value) {
    setGroup(value);
    if (value && active.file !== value) pick(layout.find((entry) => entry.file === value).index);
  }
  return (
    <TaskSurface
      className="pdf-sort"
      actions={
        <>
          {actions.sample}
          {actions.status}
          <div className="dk-bar dk-end">
            {actions.headingActions}
            <button type="button" className="dk-button" disabled={!history.length || busy} onClick={undo}>
              撤销上次调整
            </button>
            {actions.execute}
            {actions.save}
          </div>
        </>
      }
    >
      {actions.error}
      <div className="dk-split">
        <div className="dk-line dk-card">{picker(false, 'PDF A' + (counts ? ' · ' + counts.A + ' 页' : ''))}</div>
        <div className="dk-line dk-card">{picker(true, 'PDF B' + (counts ? ' · ' + counts.B + ' 页' : ''))}</div>
      </div>
      <div className="dk-bar">
        {actions.swap}
        {slot.file && slot.right && (
          <button type="button" disabled={busy || o.pages === 'A:*,B:*'} className="dk-button"
            onClick={() => write('A:*,B:*')}>按 A、B 合并全部页</button>
        )}
        <small>每份最多 24 MiB、500 页。留空只取 A，最多输出 250 页。交换文件会重置页序。</small>
      </div>
      <section className="dk-card">
        <header className="dk-head dk-bar">
          <h2>目标文档{layout.length ? ' · ' + layout.length + ' 页' : ''}</h2>
          {report && <span className="dk-tag dk-good">已生成 {report.name}</span>}
          {!!previous && !report && !busy && (
            <span className="dk-tag dk-caution" role="status">
              请重新生成预览后另存
            </span>
          )}
          {layout.length > 0 && (
            <label className="dk-bar dk-end">
              查看
              <select
                disabled={busy}
                value={group}
                aria-label="查看顺序"
                onChange={(e) => switchView(e.target.value)}
              >
                <option value="">目标顺序</option>
                {['A', 'B'].map((file) => {
                  const n = layout.filter((x) => x.file === file).length;
                  return (
                    n > 0 && (
                      <option key={file} value={file}>
                        来源 {file} · {n} 页
                      </option>
                    )
                  );
                })}
              </select>
            </label>
          )}
        </header>
        {active && (
          <>
            <div className="dk-line dk-bar">
              <span className="dk-grow" role="status">
                目标第 {target + 1} 页 · {active.file} 第 {active.page} 页 · +{active.angle}° · {active.file === 'A' ? slot.file?.name ?? 'sample.pdf' : slot.right?.name}
              </span>
              <button
                type="button"
                className="secondary-button"
                disabled={busy || !target}
                onClick={() => modify(-1)}
              >
                前移一页
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={busy || target === layout.length - 1}
                onClick={() => modify(1)}
              >
                后移一页
              </button>
              <button type="button" className="secondary-button" disabled={busy} onClick={() => modify('rotate')}>
                顺时针旋转 90°
              </button>
            </div>
            {warning && (
              <div role="alert" className="dk-notice dk-bad">
                {warning}
              </div>
            )}
            <div className="pdf-thumbnails dk-pane">
              {visible.slice(page * pageSize, page * pageSize + pageSize).map((entry) => {
                const original = entry.rendered;
                const index = entry.index;
                return (
                  <button
                    type="button"
                    key={keyOf(entry)}
                    aria-pressed={target === index}
                    ref={target === index ? current : null}
                    className="pdf-thumbnail"
                    disabled={busy}
                    onClick={() => pick(index)}
                    onKeyDown={(e) => {
                      const direction = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
                      if (!direction) return;
                      e.preventDefault();
                      const next = visible[visible.indexOf(entry) + direction];
                      if (next) select(next.index, true);
                    }}
                  >
                    <span className="pdf-paper">
                      {source && original ? (
                        <Thumbnail
                          {...{
                            source,
                            index,
                            pageNumber: original.index + 1,
                            rotation: entry.angle - original.angle,
                          }}
                        />
                      ) : (
                        <small>{original ? '载入缩略图' : '待生成预览'}</small>
                      )}
                    </span>
                    <span>
                      <strong>第 {index + 1} 页</strong> · {entry.file} {entry.page}
                      {entry.angle ? ' · +' + entry.angle + '°' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
            {visible.length > pageSize && (
              <div className="dk-line">
                <Pager
                  page={page}
                  size={pageSize}
                  count={visible.length}
                  change={(to) => select(visible[to * pageSize].index, true)}
                  label="缩略图"
                />
              </div>
            )}
          </>
        )}
        <footer className="dk-foot dk-stack">
          <label className="dk-bar">
            <strong>目标页序</strong>
            <input
              aria-label={d.fields[0].label}
              type="text"
              className="dk-grow dk-mono"
              disabled={busy}
              spellCheck={false}
              placeholder={counts ? 'A:1-' + counts.A : '例如 A:1-3,B:1@90，留空取 A 全部'}
              value={o.pages}
              onChange={(e) => write(e.target.value)}
            />
            <small>按目标位置跨来源移动，调整后重新生成预览。</small>
          </label>
          {!previous && <small>{d.hint}</small>}
        </footer>
      </section>
      {actions.receipt}
    </TaskSurface>
  );
}

export function Preview(props) {
  return <Document {...props} key={props.slot.fileRevision ?? 0} />;
}
