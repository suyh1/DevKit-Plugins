import { useEffect, useRef, useState } from 'devkit:react';
import type { PointerEvent } from 'react';

// SVG is always an image. Never attach imported or generated XML to the DOM.
export function VectorImage({
  svg,
  alt,
  width,
  height,
}: {
  svg: string;
  alt: string;
  width: number;
  height: number;
}) {
  const [image, set] = useState<{ svg: string; url: string; failed?: boolean }>();
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    set({ svg, url });
    return () => URL.revokeObjectURL(url);
  }, [svg]);
  if (!image || image.svg !== svg) return null;
  if (image.failed) return <span role="status">当前图像无法预览，请核对源码。</span>;
  return (
    <img
      draggable={false}
      alt={alt}
      src={image.url}
      width={width}
      height={height}
      onError={() => set((current) => (current?.url === image.url ? { ...current, failed: true } : current))}
    />
  );
}

export function usePan() {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown(e: PointerEvent<HTMLDivElement>) {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      const el = e.currentTarget;
      if (el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight) return;
      el.setPointerCapture(e.pointerId);
      start.current = { x: e.clientX + el.scrollLeft, y: e.clientY + el.scrollTop };
    },
    onPointerMove(e: PointerEvent<HTMLDivElement>) {
      if (!start.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
      e.currentTarget.scrollTo(start.current.x - e.clientX, start.current.y - e.clientY);
    },
    onLostPointerCapture() {
      start.current = null;
    },
  };
}
