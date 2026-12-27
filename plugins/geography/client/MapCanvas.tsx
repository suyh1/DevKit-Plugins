import { useLayoutEffect, useMemo, useRef, useState } from 'devkit:react';
import type { PointerEvent } from 'react';
import { batchSize, degrees, position, markerPositions, projection, type FeatureRow } from './map-view';

type Props = { features: FeatureRow[]; index: number; zoom: number; choose(id: number): void };
type Gesture = { id: number; x: number; y: number; top: number; left: number; moved: boolean };

export function MapCanvas({ features, index, zoom, choose }: Props) {
  const plane = useRef<HTMLDivElement>(null);
  const drag = useRef<Gesture | undefined>(undefined);
  const [frame, size] = useState({ w: 940, h: 510 });
  const factor = zoom / 100;
  const projected = useMemo(() => projection(features, frame.w, frame.h), [features, frame]);
  const first = Math.floor(index / batchSize) * batchSize;
  const items = useMemo(() => projected?.items.slice(first, first + batchSize) ?? [], [projected, first]);
  const active = projected?.items[index];
  const backdrop = useMemo(
    () =>
      projected && features.length > batchSize
        ? projected.items
            .map((item) =>
              item.point && item.anchor ? 'M' + item.anchor.x + ' ' + item.anchor.y + 'h.1' : item.d,
            )
            .join(' ')
        : '',
    [projected, features.length],
  );
  const width = frame.w * factor,
    height = frame.h * factor;
  const labels = useMemo(
    () => markerPositions(items, index, width, height, factor),
    [items, index, width, height, factor],
  );
  const previous = useRef({ id: index, zoom: 100 });
  useLayoutEffect(() => {
    const el = plane.current;
    if (!el) return;
    const measure = () => {
      if (!el.clientWidth || !el.clientHeight) return;
      size((prev) =>
        prev.w === el.clientWidth && prev.h === el.clientHeight ? prev : { w: el.clientWidth, h: el.clientHeight },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = plane.current;
    if (!el) return;
    const prior = previous.current;
    const center = prior.id !== index || prior.zoom === 100;
    previous.current = { id: index, zoom };
    if (zoom === 100) {
      el.scrollTo(0, 0);
      return;
    }
    const x = center
      ? (active?.anchor?.x ?? frame.w / 2) * factor
      : ((el.scrollLeft + frame.w / 2) * zoom) / prior.zoom;
    const y = center
      ? (active?.anchor?.y ?? frame.h / 2) * factor
      : ((el.scrollTop + frame.h / 2) * zoom) / prior.zoom;
    el.scrollTo({ left: x - frame.w / 2, top: y - frame.h / 2, behavior: 'instant' });
  }, [frame, index, zoom, active, factor]);
  function down(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    const el = event.currentTarget;
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: el.scrollLeft,
      top: el.scrollTop,
      moved: false,
    };
  }
  function pan(event: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== event.pointerId || zoom === 100) return;
    const dx = event.clientX - d.x,
      dy = event.clientY - d.y;
    if (dx * dx + dy * dy > 16) {
      d.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (!d.moved) return;
    event.currentTarget.scrollTop = d.top - dy;
    event.currentTarget.scrollLeft = d.left - dx;
  }
  return (
    <div className="gm-plot">
      <div
        ref={plane}
        className="gm-plane"
        data-zoomed={zoom > 100 || undefined}
        role="region"
        tabIndex={0}
        aria-label="经纬坐标平面预览"
        onPointerDown={down}
        onPointerMove={pan}
        onPointerCancel={() => {
          drag.current = undefined;
        }}
        onPointerUp={(event) => {
          if (drag.current?.moved) event.preventDefault();
          drag.current = undefined;
        }}
      >
        {!projected ? (
          <p>没有可绘制的有效坐标，检查结果见要素清单。</p>
        ) : (
          <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-label="离线地图">
            <g fill="none" strokeWidth="2" transform={`scale(${factor})`}>
              {backdrop && (
                <path
                  d={backdrop}
                  className="gm-context"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {items
                .filter((item) => item.d)
                .map((item) => (
                  <path
                    key={item.id}
                    d={item.d}
                    className="gm-boundary"
                    fillRule="evenodd"
                    data-polygon={(item.polygon && features[item.id].status === '通过') || undefined}
                    data-selected={index === item.id || undefined}
                    vectorEffect="non-scaling-stroke"
                    onClick={() => choose(item.id)}
                  >
                    <title>
                      {features[item.id].title || features[item.id].type} · {item.id + 1}
                    </title>
                  </path>
                ))}
            </g>
            {active?.point &&
              items.length <= 10 &&
              items
                .filter((item) => item.polygon)
                .map((item) => (
                  <g key={item.id}>
                    {item.vertices.map(({ x, y }, i) => (
                      <circle key={i} className="gm-vertex" cx={x * factor} cy={y * factor} r="4" />
                    ))}
                  </g>
                ))}
            {active &&
              !active.point &&
              active.vertices.map(({ x, y }, i) => (
                <circle key={i} className="gm-vertex" cx={x * factor} cy={y * factor} r="5" />
              ))}
            <g className="gm-ticks" textAnchor="middle" pointerEvents="none">
              <text x={projected.corner.x * factor} y={projected.opposite.y * factor + 30}>
                {degrees(projected.left, true)}
              </text>
              {projected.opposite.x - projected.corner.x >= 78 && (
                <text x={projected.opposite.x * factor} y={projected.opposite.y * factor + 30}>
                  {degrees(projected.right, true)}
                </text>
              )}
              {frame.w >= 470 && (
                <>
                  <text x={projected.opposite.x * factor + 55} y={projected.corner.y * factor + 5}>
                    {degrees(projected.top, false)}
                  </text>
                  {projected.opposite.y - projected.corner.y >= 32 && (
                    <text x={projected.opposite.x * factor + 55} y={projected.opposite.y * factor + 5}>
                      {degrees(projected.bottom, false)}
                    </text>
                  )}
                </>
              )}
            </g>
            {items.map((item) => {
              const label = labels.get(item.id);
              if (!item.anchor || !label) return null;
              const x = item.anchor.x * factor,
                y = item.anchor.y * factor;
              const f = features[item.id],
                selected = item.id === index;
              const radius = Math.max(selected ? 19 : 15, String(item.id + 1).length * 4 + 7);
              return (
                <g
                  key={item.id}
                  data-feature={item.id + 1}
                  role="button"
                  tabIndex={selected ? 0 : -1}
                  className="gm-marker"
                  aria-label={`地图第 ${item.id + 1} 项 · ${f.title || f.type}`}
                  aria-pressed={selected}
                  onClick={() => choose(item.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      choose(item.id);
                    }
                  }}
                >
                  <title>
                    {f.title || f.type} · {position(f.first)}
                  </title>
                  {(x !== label.x || y !== label.y) && (
                    <>
                      <line x1={x} y1={y} x2={label.x} y2={label.y} stroke="currentColor" strokeWidth="1.5" />
                      <circle cx={x} cy={y} r="3" fill="currentColor" />
                    </>
                  )}
                  <circle className="gm-label" cx={label.x} cy={label.y} r={radius} />
                  <text x={label.x} y={label.y} textAnchor="middle" dy=".34em">
                    {item.id + 1}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
      {projected && (
        <svg className="gm-north" viewBox="0 0 28 60" aria-hidden="true">
          <text x="14" y="12" textAnchor="middle">
            N
          </text>
          <path d="M14,18 25,54 14,45 3,54Z" />
        </svg>
      )}
    </div>
  );
}
