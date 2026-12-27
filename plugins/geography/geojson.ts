import geo from 'geographiclib-geodesic';
import { csv, register, type Opt, type FileReport } from '../../sdk/tool';
type Geometry = {
  type: string;
  properties?: {name?:unknown; title?:unknown; 名称?:unknown};
  coordinates?: unknown;
  features?: Geometry[];
  geometry?: Geometry;
  geometries?: Geometry[];
};
export type Shape = { type: string; paths: number[][][]; name: string; title?: string };
export function shapes(input: string, withTitles = false) {
  const result: Shape[] = [];
  function visit(g: Geometry, name: string, depth=0, title?:string) {
    if (depth > 64) throw Error('要素嵌套超过 64 层，请简化集合');
    if (!g) return;
    if (g.type === 'FeatureCollection') {
      g.features?.forEach((f, i) => visit(f, String(i + 1), depth+1));
      return;
    }
    if (g.type === 'Feature') {
      const label=g.properties?.name??g.properties?.title??g.properties?.名称;
      if (g.geometry) visit(g.geometry, name, depth+1, withTitles&&typeof label==='string'?label:title);
      return;
    }
    if (g.type === 'GeometryCollection') {
      g.geometries?.forEach((f, i) => visit(f, name + '.' + (i + 1), depth+1,title));
      return;
    }
    const c = g.coordinates as number[][][];
    switch (g.type) {
      case 'MultiPoint':
      case 'MultiLineString':
      case 'MultiPolygon':
        for (const [i, v] of c.entries())
          visit({ type: g.type.slice(5), coordinates: v }, name + '.' + (i + 1),depth+1,title);
        return;
      case 'Point':
        result.push({ ...(title?{title}:{}), type: g.type, paths: [[c as unknown as number[]]], name });
        break;
      case 'LineString':
        result.push({ ...(title?{title}:{}), type: g.type, paths: [c as unknown as number[][]], name });
        break;
      case 'Polygon':
        result.push({ ...(title?{title}:{}), type: g.type, paths: c, name });
        break;
      default:
        throw Error('未知要素：' + g.type);
    }
  }
  visit(JSON.parse(input), '1');
  return result;
}
export async function geojson(input: string) {
  const rows: unknown[][] = [['要素', '类型', '长度 / 周长（米）', '面积（平方米）', '检查']];
  for (const shape of shapes(input)) {
    let length = 0,
      area = 0;
    const issues = new Set<string>();
    shape.paths.forEach((coords, i) => {
      const polygon = shape.type === 'Polygon',
        calc = geo.Geodesic.WGS84.Polygon(!polygon);
      if (polygon && (coords.length < 4 || JSON.stringify(coords[0]) !== JSON.stringify(coords.at(-1))))
        issues.add('环未闭合或顶点不足');
      for (const p of coords) {
        if (
          !Array.isArray(p) ||
          p.length < 2 ||
          !Number.isFinite(p[0]) ||
          !Number.isFinite(p[1]) ||
          Math.abs(p[0]) > 180 ||
          Math.abs(p[1]) > 90
        ) {
          issues.add('经纬度越界，请核对顺序');
          return;
        }
        if (!issues.size) calc.AddPoint(p[1], p[0]);
      }
      if (issues.size) return;
      const stats = calc.Compute(false, true);
      length += stats.perimeter;
      area += (i ? -1 : 1) * Math.abs(stats.area ?? 0);
    });
    rows.push([
      shape.name,
      shape.type,
      issues.size ? '' : length.toFixed(2),
      shape.type === 'Polygon' && !issues.size ? area.toFixed(2) : '',
      [...issues].join('、') || '通过',
    ]);
  }
  return csv(rows);
}
