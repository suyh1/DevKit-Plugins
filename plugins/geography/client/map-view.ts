import { shapes, type Shape } from '../geojson';

export const batchSize = 50;
export function validPosition(p: number[]) {
  return (
    Array.isArray(p) &&
    Number.isFinite(p[0]) &&
    Number.isFinite(p[1]) &&
    Math.abs(p[0]) <= 180 &&
    Math.abs(p[1]) <= 90
  );
}
export function closedRing(path: number[][]) {
  return path.length >= 4 && JSON.stringify(path[0]) === JSON.stringify(path.at(-1));
}

export type FeatureRow = Shape & {
  id: number;
  number: string;
  count: number;
  first?: number[];
  status: string;
  length: string;
  area: string;
};
export function featureRows(input: string, report: string[][]): FeatureRow[] {
  let geometry: Shape[];
  // An older task snapshot may not have a matching, valid source.
  try {
    geometry = shapes(input, true);
  } catch {
    return [];
  }
  return geometry.map((item, id) => {
    const row = report[id + 1];
    const matched = row && row[0] === item.name && row[1] === item.type;
    const shapePaths = Array.isArray(item.paths) ? item.paths.filter(Array.isArray) : [];
    return {
      ...item,
      id,
      number: String(id + 1).padStart(2, '0'),
      paths: shapePaths,
      first: shapePaths[0]?.[0],
      count: shapePaths.reduce((n, path) => n + path.length, 0),
      status: matched ? row[4] : '缺少检查结果',
      length: matched ? row[2] : '',
      area: matched ? row[3] : '',
    };
  });
}

export function degrees(value: number, longitude: boolean) {
  if (!Number.isFinite(value)) return '—';
  const sign = longitude ? (value < 0 ? 'W' : 'E') : value < 0 ? 'S' : 'N';
  return Math.abs(value) + '° ' + sign;
}
export function position(p?: number[]) {
  return p && validPosition(p) ? degrees(p[0], true) + '，' + degrees(p[1], false) : '无有效坐标';
}

export type XY = { x: number; y: number };
export type Plot = { id: number; d: string; anchor?: XY; polygon: boolean; point: boolean; vertices: XY[] };

// Equal angular scale, with room for vertex annotations in the visible map.
export function projection(features: FeatureRow[], width: number, height: number) {
  let left = Infinity,
    right = -Infinity,
    top = -Infinity,
    bottom = Infinity;
  for (const item of features)
    for (const path of item.paths)
      for (const p of path)
        if (validPosition(p)) {
          left = Math.min(left, p[0]);
          right = Math.max(right, p[0]);
          top = Math.max(top, p[1]);
          bottom = Math.min(bottom, p[1]);
        }
  if (left === Infinity) return;
  const insetX = Math.min(width * 0.19, 100),
    insetY = Math.min(height * 0.18, 55);
  const ratio = Math.min(
    left === right ? Infinity : (width - insetX * 2) / (right - left),
    top === bottom ? Infinity : (height - insetY * 2) / (top - bottom),
  );
  const scale = Number.isFinite(ratio) ? ratio : 1;
  const centerX = (left + right) / 2,
    centerY = (bottom + top) / 2;
  const project = ([x, y]: number[]) => ({
    x: width / 2 + (x - centerX) * scale,
    y: height / 2 + (centerY - y) * scale,
  });
  const items = features.map((shape): Plot => {
    const polygon = shape.type === 'Polygon',
      point = shape.type === 'Point';
    const vertices: XY[] = [];
    let sx = 0,
      sy = 0,
      n = 0,
      d = '';
    const stride = Math.max(1, Math.ceil(shape.count / 220));
    for (const [ring, path] of shape.paths.entries()) {
      const loop = polygon && closedRing(path);
      let open = false,
        broken = false;
      for (const [i, raw] of path.entries()) {
        if (!validPosition(raw)) {
          open = false;
          broken = true;
          continue;
        }
        const p = project(raw);
        if (!point) d += (open ? 'L' : 'M') + p.x.toFixed(2) + ' ' + p.y.toFixed(2);
        open = true;
        if (loop && i === path.length - 1) continue;
        if (i % stride === 0) vertices.push(p);
        if (!ring) {
          sx += p.x;
          sy += p.y;
          n++;
        }
      }
      if (open && loop && !broken) d += 'Z';
    }
    return { id: shape.id, d, point, polygon, vertices, anchor: n ? { x: sx / n, y: sy / n } : vertices[0] };
  });
  return { items, corner: project([left, top]), opposite: project([right, bottom]), left, right, top, bottom };
}

// Move a number, never its actual point. A short leader line keeps displaced labels unambiguous.
export function markerPositions(items: Plot[], selected: number, width: number, height: number, zoom: number) {
  const labels = new Map<number, XY>();
  const occupied = items
    .filter((item) => item.polygon || (!item.point && item.id === selected))
    .flatMap((item) => item.vertices.map((p) => ({ x: p.x * zoom, y: p.y * zoom })));
  const ordered = [...items].sort((a, b) => Number(b.point) - Number(a.point));
  for (const item of ordered) {
    if (!item.anchor) continue;
    const x = item.anchor.x * zoom,
      y = item.anchor.y * zoom;
    let best = { x, y };
    for (let attempt = 0; attempt <= 48; attempt++) {
      const r = attempt ? Math.ceil(attempt / 12) * 32 : 0;
      const radians = (attempt * Math.PI) / 6;
      const cx = x + Math.cos(radians) * r,
        cy = y - Math.sin(radians) * r;
      if (cx < 18 || cy < 18 || cx > width - 18 || cy > height - 18) continue;
      if (occupied.some((p) => (p.x - cx) ** 2 + (p.y - cy) ** 2 < 30 ** 2)) continue;
      best = { x: cx, y: cy };
      break;
    }
    labels.set(item.id, best);
    occupied.push(best);
  }
  return labels;
}
