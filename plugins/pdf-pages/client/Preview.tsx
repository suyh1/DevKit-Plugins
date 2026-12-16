import { useState, useRef, useEffect } from 'devkit:react';
export function Preview({ report, change, slot, o }) {
  const [n, pick] = useState(0),
    [warning, warn] = useState(''),
    canvas = useRef(null);
  const rows = JSON.parse(report.rows);
  useEffect(() => {
    let live = true,
      loading,
      worker;
    async function draw() {
      const pdf = await import(report.assetUrl('preview.mjs'));
      if (!live) return;
      worker = new Worker(report.assetUrl('pdf.worker.mjs'), { type: 'module' });
      const renderer = new pdf.PDFWorker({ port: worker });
      loading = pdf.getDocument({
        worker: renderer,
        data: await report.blob.arrayBuffer(),
        isEvalSupported: false,
        useWasm: false,
        disableFontFace: true,
        disableAutoFetch: true,
        disableStream: true,
        isOffscreenCanvasSupported: false,
        maxImageSize: 4000000,
        stopAtErrors: true,
      });
      const source = await loading.promise,
        page = await source.getPage(n + 1);
      if (!live) return;
      const size = page.getViewport({ scale: 1 }),
        view = page.getViewport({ scale: 260 / Math.max(size.width, size.height) });
      const c = canvas.current;
      c.width = Math.ceil(view.width);
      c.height = Math.ceil(view.height);
      const task = page.render({ canvas: c, viewport: view });
      await task.promise;
    }
    warn('');
    void draw().catch(() => {
      if (live) warn('该页无法生成缩略图，请核对源文件。');
    });
    return () => {
      live = false;
      void loading?.destroy();
      worker?.terminate();
    };
  }, [n, report]);
  function apply(items) {
    slot.undo = o.pages;
    change({ pages: items.map((x) => x.file + ':' + x.page + (x.angle ? '@' + x.angle : '')).join(',') });
  }
  return (
    <>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {slot.undo !== undefined && (
          <button
            className="secondary-button"
            onClick={() => {
              change({ pages: slot.undo });
              slot.undo = undefined;
            }}
          >
            撤销上次调整
          </button>
        )}
        <button
          className="secondary-button"
          onClick={() => apply(rows.map((x, i) => (i === n ? { ...x, angle: (x.angle + 90) % 360 } : x)))}
        >
          顺时针旋转 90°
        </button>
        <button
          className="secondary-button"
          disabled={!n}
          onClick={() => {
            [rows[n - 1], rows[n]] = [rows[n], rows[n - 1]];
            apply(rows);
          }}
        >
          前移一页
        </button>
        <small>调整后请重新生成预览。</small>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ overflow: 'auto', maxHeight: 260, minWidth: 0, flex: '1 1 210px' }}>
          {rows.map((x, i) => (
            <div key={i}>
              <button className="secondary-button" aria-pressed={n === i} onClick={() => pick(i)}>
                第 {i + 1} 页 · {x.file} 第 {x.page} 页 · +{x.angle}°
              </button>
            </div>
          ))}
        </div>
        <div>
          <strong>目标第 {n + 1} 页</strong>
          <p>{warning}</p>
          <canvas style={{ maxWidth: '100%', height: 'auto' }} ref={canvas} />
        </div>
      </div>
    </>
  );
}
