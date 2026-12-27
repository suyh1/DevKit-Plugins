import { useLayoutEffect, useRef, useState } from 'devkit:react';
import type { ReactNode } from 'react';
import SegmentedControl from 'devkit:SegmentedControl';
import type { Raster } from './ImageBase';
import { fitSize, dimensions } from './image-view';

export type CompareMode = 'swipe' | 'heat' | 'blend';
type Props = {
  left?: Raster;
  right?: Raster;
  heat?: Raster;
  edge?: Raster;
  title: string;
  caption: string;
  footer?: ReactNode;
  mode?: CompareMode;
  changeMode?(mode: CompareMode): void;
};

export function ImageCompare({
  left,
  right,
  heat,
  edge,
  title,
  caption,
  footer,
  mode = 'swipe',
  changeMode,
}: Props) {
  const [zoom, magnify] = useState(0);
  const [split, move] = useState(50);
  const pane = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState({ width: 620, height: 620 });
  const size = left?.size;
  const dim = size && fitSize(size, limit, zoom);
  const rightReady =
    !!right?.url && !!size && right.size?.width === size.width && right.size?.height === size.height;
  const showHeat = mode === 'heat' && !!heat?.url;
  const swipe = rightReady && !showHeat && mode === 'swipe';
  const scale = zoom || Math.round((100 * (dim?.width ?? 1)) / (size?.width ?? 1));
  useLayoutEffect(() => {
    const el = pane.current;
    if (!el) return;
    function update() {
      if (!el?.clientWidth || !el.clientHeight) return;
      const width = Math.max(1, el.clientWidth - 24),
        height = Math.max(1, el.clientHeight - 20);
      setLimit((previous) =>
        previous.width === width && previous.height === height ? previous : { width, height },
      );
    }
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = pane.current;
    if (!el || !dim) return;
    el.scrollTo({
      left: (dim.width - el.clientWidth) / 2,
      top: (dim.height - el.clientHeight) / 2,
      behavior: 'instant',
    });
  }, [zoom, dim?.width, dim?.height]);
  return (
    <section className="im-card im-view" aria-label={title}>
      <header className="im-row">
        {changeMode && heat?.url ? (
          <SegmentedControl
            label="对照方式"
            value={mode}
            options={[
              { value: 'swipe', label: '滑动对照' },
              { value: 'heat', label: '热图' },
              { value: 'blend', label: '叠加' },
            ]}
            onChange={changeMode}
          />
        ) : (
          <h2>{title}</h2>
        )}
        <div className="im-row im-end im-zoom">
          <button className="text-button" aria-pressed={!zoom} onClick={() => magnify(0)}>
            适应窗口
          </button>
          <button
            className="text-button"
            aria-label="1:1"
            aria-pressed={zoom === 100}
            onClick={() => magnify(100)}
          >
            1:1
          </button>
          <input
            type="range"
            aria-label="缩放"
            min={25}
            max={300}
            step={1}
            value={Math.max(25, Math.min(300, scale))}
            onChange={(e) => magnify(+e.target.value)}
          />
          <output>{scale}%</output>
        </div>
      </header>
      <div className="im-legend im-row">
        {showHeat ? (
          '不同像素热图'
        ) : (
          <>
            <span>A　原图</span>
            <span className="im-end">{rightReady ? 'B　' + caption : '原图预览'}</span>
          </>
        )}
      </div>
      <div className="im-board" ref={pane} tabIndex={0} role="region" aria-label="图片对照画布">
        {dim && left?.url && (
          <div className="im-center">
            <div className="im-frame" style={dim}>
              {showHeat ? (
                <img alt="不同像素热图" src={heat.url} />
              ) : (
                <>
                  <img alt="原图" src={left.url} />
                  {rightReady && (
                    <img
                      className="im-b"
                      alt="对照图"
                      src={right!.url}
                      style={mode === 'blend' ? { opacity: 0.5 } : { clipPath: 'inset(0 0 0 ' + split + '%)' }}
                    />
                  )}
                  {edge?.url && <img alt="" aria-hidden="true" src={edge.url} />}
                  {swipe && (
                    <>
                      <i className="im-line" aria-hidden="true" style={{ left: split + '%' }}>
                        <span style={{ left: split === 0 ? 14 : split === 100 ? -14 : 0 }}>‹ ›</span>
                      </i>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        className="im-grip"
                        aria-label="对照分界"
                        value={split}
                        aria-valuetext={'原图 ' + split + '%'}
                        onChange={(e) => move(+e.target.value)}
                      />
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
      <footer className="im-row">
        {footer ?? (
          <>
            {swipe ? (
              <span>分界 {split}% · 拖动或按左右键调整</span>
            ) : (
              <span>{showHeat ? '红色表示差异像素' : mode === 'blend' ? '原图与对照图各占 50%' : '原图预览'}</span>
            )}
            <span className="im-end">{size && dimensions(size)}</span>
          </>
        )}
        {swipe && (
          <button className="text-button" onClick={() => move(50)}>
            复位分界
          </button>
        )}
      </footer>
    </section>
  );
}
