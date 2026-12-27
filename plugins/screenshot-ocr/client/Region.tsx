import { useEffect, useState, useRef } from 'devkit:react';

function rectangle(start, end) {
  return [
    Math.min(start[0], end[0]),
    Math.min(start[1], end[1]),
    Math.abs(start[0] - end[0]),
    Math.abs(start[1] - end[1]),
  ];
}
export function Region({ slot, busy, o, change, mark, measure }) {
  const file = slot.file;
  const [preview, setPreview] = useState(null);
  const [drag, setDrag] = useState(null);
  const anchor = useRef(null);
  const canvas = useRef(null);
  useEffect(() => {
    if (mark) canvas.current?.scrollIntoView({ block: 'nearest' });
  }, [mark]);
  useEffect(() => {
    anchor.current = null;
    setDrag(null);
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview({ url, file });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    function escape(e) {
      if (e.key === 'Escape' && anchor.current) {
        e.preventDefault();
        e.stopPropagation();
        clear();
      }
    }
    document.addEventListener('keydown', escape, true);
    return () => document.removeEventListener('keydown', escape, true);
  }, []);
  if (!file || preview?.file !== file) return null;
  const { url, width: w, height: h } = preview;
  const [x, y, width, height] = drag || (o.region ? o.region.split(/[,，]/).map(Number) : []);
  const valid = w && h && x >= 0 && y >= 0 && width > 0 && height > 0 && x + width <= w && y + height <= h;
  function point(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    return [
      Math.min(w, Math.max(0, Math.round(((e.clientX - rect.left) * w) / rect.width))),
      Math.min(h, Math.max(0, Math.round(((e.clientY - rect.top) * h) / rect.height))),
    ];
  }
  function clear() {
    anchor.current = null;
    setDrag(null);
  }
  return (
    <div className="ocr-region">
      <div className="ocr-meta">
        <strong>原图</strong>
        <span aria-live="polite">
          {preview.error
            ? '无法预览，请重新选择截图'
            : w
              ? valid
                ? '选区 ' + width + ' × ' + height
                : o.region
                  ? '请检查选区坐标'
                  : '拖动框选局部'
              : '正在加载本机截图'}
        </span>
        {o.region && (
          <button
            type="button"
            className="secondary-button"
            disabled={busy || !o.region}
            onClick={() => change({ region: '' })}
          >
            恢复整张
          </button>
        )}
      </div>
      <div className="ocr-canvas" ref={canvas}>
        <div
          style={{
            width: 'fit-content',
            overflow: 'hidden',
            maxWidth: '100%',
            position: 'relative',
            touchAction: 'none',
            cursor: busy ? 'wait' : 'crosshair',
            userSelect: 'none',
          }}
          onPointerDown={(e) => {
            if (!w || !h || busy || e.button !== 0 || !e.isPrimary) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            anchor.current = point(e);
          }}
          onPointerMove={(e) => {
            if (anchor.current && e.isPrimary) setDrag(rectangle(anchor.current, point(e)));
          }}
          onPointerCancel={clear}
          onLostPointerCapture={clear}
          onPointerUp={(e) => {
            if (!anchor.current || !e.isPrimary) return;
            const rect = rectangle(anchor.current, point(e));
            clear();
            if (!busy && rect[2] > 0 && rect[3] > 0) change({ region: rect.join(',') });
          }}
        >
          <img
            src={url}
            alt="待识别的截图"
            draggable={false}
            className="ocr-image"
            onError={() => setPreview({ url, file, error: true })}
            onLoad={(e) => {
              measure({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight });
              setPreview({
                url,
                file,
                width: e.currentTarget.naturalWidth,
                height: e.currentTarget.naturalHeight,
              });
            }}
          />
          {valid ? (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                pointerEvents: 'none',
                boxSizing: 'border-box',
                border: '2px solid #148bff',
                boxShadow: '0 0 0 100vmax #10182870',
                left: (100 * x) / w + '%',
                top: (100 * y) / h + '%',
                width: (100 * width) / w + '%',
                height: (100 * height) / h + '%',
              }}
            />
          ) : null}
          {mark && w && h && (
            <div
              className="ocr-highlight"
              style={{
                left: (100 * mark.x) / w + '%',
                top: (100 * mark.y) / h + '%',
                width: (100 * mark.w) / w + '%',
                height: (100 * mark.h) / h + '%',
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
