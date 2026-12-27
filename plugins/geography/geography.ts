import geographic from 'geographiclib-geodesic';
import DMS from 'geographiclib-dms';
import { csv, type Opt as Options } from '../../sdk/tool';
import { geoSignature, validateGeoOptions } from './geo-config';
import type { GeoMode } from './geo-config';
import { angleToken, dmsCandidates, dmsField, normal, role } from './dms-candidates';

export type GeoPoint = { lon: number; lat: number; rawLon?: string; rawLat?: string; source?: string; line?: number; direction?: string };
export type GeoIssue = { source: string; line: number; reason: string };
export type Inverse = { meters: number; bearing: number | null };
export type GeoResult = { distance?: Inverse; mode: GeoMode; signature: string; points: GeoPoint[]; issues: GeoIssue[]; removed: number };
type Angle = { value: number; axis?: 'lon' | 'lat' };
// Accept the complete finite Number representation used by internal point transfers.
// The anchored grammar excludes angle expressions; length and geographic ranges are checked separately.
const numeric = '[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:[eE][+-]?\\d+)?';
const hemisphere: Record<string, string> = { 东经: 'E', 西经: 'W', 北纬: 'N', 南纬: 'S' };
function decodeAngle(raw: string): Angle {
  if (raw.length > 200 || !raw.trim()) throw new Error('请输入经度和纬度。');
  let text = normal(raw).trim(), axis: Angle['axis'];
  const indicators: string[] = [];
  const take = (token: string) => {
    if (token === '经度' || token === '纬度') {
      const hint = token === '经度' ? 'lon' : 'lat';
      if (axis && axis !== hint) throw new Error('经纬标签冲突。');
      axis = hint;
    } else indicators.push(hemisphere[token] ?? token.toUpperCase());
  };
  const prefix = new RegExp(`^(${role})\\s*[:：]?\\s*`, 'i').exec(text);
  if (prefix) { take(prefix[1]); text = text.slice(prefix[0].length); }
  const suffix = new RegExp(`\\s*(${role})$`, 'i').exec(text);
  if (suffix) { take(suffix[1]); text = text.slice(0, suffix.index).trim(); }
  if (indicators.length > 1 && indicators[0] !== indicators[1]) throw new Error('方向标识冲突。');
  const h = indicators[0];
  if (h) {
    const hint = /[EW]/.test(h) ? 'lon' : 'lat';
    if (axis && axis !== hint) throw new Error('方向与经纬标签冲突。');
    axis = hint;
    if ((text.startsWith('-') && /[NE]/.test(h)) || (text.startsWith('+') && /[SW]/.test(h))) throw new Error('正负号与方向冲突。');
    // GeographicLib multiplies hemisphere and leading signs; remove a redundant consistent sign.
    text = text.replace(/^[+-]/, '');
  }
  const decimal = new RegExp(`^${numeric}\\s*[°度]?$`).test(text);
  const parts = dmsField.exec(text);
  if (!decimal && !parts) throw new Error('格式无效，请输入十进制度或完整的度分秒。');
  if (parts && (Number(parts[2]) >= 60 || Number(parts[3]) >= 60)) throw new Error('分和秒必须小于 60。');
  const standard = parts ? `${parts[1]}d${parts[2]}'${parts[3]}"` : text.replace(/[°度]/g, '').trim();
  const value = decimal ? Number(standard) * (h && /[SW]/.test(h) ? -1 : 1) : DMS.Decode(standard + (h ?? '')).val;
  if (!Number.isFinite(value)) throw new Error('坐标必须是有限数。');
  return { value: Object.is(value, -0) ? 0 : value, axis };
}
export function parseCoordinate(raw: string, axis: 'lon' | 'lat'): number {
  const angle = decodeAngle(raw);
  if (angle.axis && angle.axis !== axis) throw new Error(`${axis === 'lon' ? '经度' : '纬度'}方向标识不匹配。`);
  if (Math.abs(angle.value) > (axis === 'lon' ? 180 : 90)) throw new Error(`${axis === 'lon' ? '经度须在 -180～180°' : '纬度须在 -90～90°'}。`);
  return angle.value;
}
function longitudeFirst(first: string, second: string, order: string): boolean {
  const a = decodeAngle(first), b = decodeAngle(second);
  if (a.axis && b.axis && a.axis === b.axis) throw new Error('同组中缺少另一种经纬坐标。');
  return a.axis ? a.axis === 'lon' : b.axis ? b.axis === 'lat' : order !== 'lat-lon';
}
function pairFields(first: string, second: string, order: string): { lon: string; lat: string } {
  const fields = longitudeFirst(first, second, order) ? { lon: first.trim(), lat: second.trim() } : { lon: second.trim(), lat: first.trim() };
  parseCoordinate(fields.lon, 'lon'); parseCoordinate(fields.lat, 'lat');
  return fields;
}
export function splitCoordinatePair(text: string, order = 'lon-lat'): { lon: string; lat: string } {
  const raw = text.trim().replace(/^[（(\[]|[）)\]]$/g, '');
  // Normalization is length-preserving: recognize separators without rewriting the user's angle text.
  const input = normal(raw);
  const separated = input.split(/[,，;；\t\r\n]+/).map(s => s.trim()).filter(Boolean);
  if (separated.length === 2) {
    const original = raw.split(/[,，;；\t\r\n]+/).map(s => s.trim()).filter(Boolean);
    return pairFields(original[0], original[1], order);
  }
  const matches = [...input.matchAll(new RegExp(angleToken, 'gi'))];
  if (matches.length === 2 && !input.slice(0, matches[0].index).trim() && !input.slice(matches[0].index! + matches[0][0].length, matches[1].index).trim() && !input.slice(matches[1].index! + matches[1][0].length).trim()) return pairFields(...matches.map(m => raw.slice(m.index!, m.index! + m[0].length)) as [string, string], order);
  throw new Error('请输入一对坐标，用逗号分隔；度分秒可带方向标识。');
}
export function parseCoordinatePair(text: string, order = 'lon-lat'): GeoPoint {
  const fields = splitCoordinatePair(text, order);
  return { lon: parseCoordinate(fields.lon, 'lon'), lat: parseCoordinate(fields.lat, 'lat') };
}
// Source-backed points keep their representation; computed points retain the full Number precision.
export function coordinateInput(point: GeoPoint): { lon: string; lat: string } {
  const source = (axis: 'lon' | 'lat') => {
    const raw = point[axis === 'lon' ? 'rawLon' : 'rawLat'];
    try { if (raw !== undefined && parseCoordinate(raw, axis) === point[axis]) return raw; } catch { /* Fall back for old/imported caches. */ }
    return String(point[axis]);
  };
  return { lon: source('lon'), lat: source('lat') };
}
export function decimalText(value: number, places: number): string {
  const text = value.toFixed(places);
  return Number(text) === 0 ? Math.abs(Number(text)).toFixed(places) : text;
}
export function dmsText(value: number, axis: 'lon' | 'lat', places: number, style: string): string {
  // Encode handles carry into minutes/degrees. Canonical zero has N/E hemisphere.
  let text = DMS.Encode(Object.is(value, -0) ? 0 : value, DMS.SECOND, places, axis === 'lon' ? DMS.LONGITUDE : DMS.LATITUDE);
  if (style === 'chinese') {
    const suffix = text.slice(-1), names: Record<string, string> = { E: '东经', W: '西经', N: '北纬', S: '南纬' };
    text = names[suffix] + text.slice(0, -1).replace('°', '度').replace("'", '分').replace('"', '秒');
  } else text = text.replace("'", '′').replace('"', '″');
  return text;
}
export function coordinateCells(point: GeoPoint, options: Options): [string, string] {
  const format = (axis: 'lon' | 'lat') => options.representation === 'dms' ? dmsText(point[axis], axis, Number(options.seconds), options.style) : decimalText(point[axis], Number(options.decimals));
  return options.order === 'lat-lon' ? [format('lat'), format('lon')] : [format('lon'), format('lat')];
}
export function coordinatesText(points: GeoPoint[], options: Options, column?: 'lon' | 'lat'): string {
  const delimiter = options.delimiter === 'tab' ? '\t' : ',';
  const escape = (value: string) => /[",\r\n\t]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
  const rows = points.map(p => column ? [coordinateCells(p, { ...options, order: column === 'lon' ? 'lon-lat' : 'lat-lon' })[0]] : coordinateCells(p, options));
  if (options.headers === 'on') rows.unshift(column ? [column === 'lon' ? '经度' : '纬度'] : options.order === 'lat-lon' ? ['纬度', '经度'] : ['经度', '纬度']);
  return rows.map(row => row.map(value => delimiter === '\t' ? value : escape(value)).join(delimiter)).join('\n');
}
export function extractCoordinates(input: string, options: Options): { points: GeoPoint[]; issues: GeoIssue[]; removed: number } {
  if (input.length > 300_000) throw new Error('文本提取最多支持 300,000 字符。');
  const text = normal(input);
  const tokens = dmsCandidates(text);
  const lines = [0]; for (let i = 0; i < input.length; i++) if (input[i] === '\n') lines.push(i + 1);
  const lineAt = (index: number) => { let lo = 0, hi = lines.length; while (lo < hi) { const mid = (lo + hi) >>> 1; if (lines[mid] <= index) lo = mid + 1; else hi = mid; } return lo; };
  const points: GeoPoint[] = [], issues: GeoIssue[] = [], seen = new Set<string>(); let removed = 0;
  for (let i = 0; i < tokens.length; i++) {
    const a = tokens[i], b = tokens[i + 1], c = tokens[i + 2];
    const line = lineAt(a.start);
    const gap = b && text.slice(a.end, b.start);
    // A single orphan must never steal the first half of a complete next row.
    const nextRowPair = b && c && line < lineAt(b.start) && lineAt(b.start) === lineAt(c.start);
    const separate = !b || nextRowPair || !/^[\s,;、()\[\]|/]*$/.test(gap) || /\n\s*\n/.test(gap);
    // Clock times and short dates alone are not candidates. Keep an otherwise
    // ambiguous pair for review if one of its degree fields requires longitude.
    if (a.clockLike || b?.clockLike) {
      if (a.clockLike && (separate || !b.clockLike)) continue;
      if (a.clockLike && b.clockLike && ![a, b].some(t => {
        const degrees = Math.abs(parseInt(t.value, 10));
        return degrees > 90 && degrees <= 180;
      })) { i++; continue; }
    }
    if (separate || (b.clockLike && !a.clockLike)) {
      if (a.evidence === 'bare' && !a.directed) continue;
      let reason = '缺少可配对的经度或纬度。';
      try {
        const angle = decodeAngle(a.value);
        if (angle.axis) parseCoordinate(a.value, angle.axis);
      } catch (error) { reason = (error as Error).message; }
      issues.push({ source: input.slice(a.start, a.end), line, reason });
      continue;
    }
    const source = input.slice(a.start, b.end);
    // Consume even an invalid pair: do not shift its latitude into the next record.
    i++;
    try {
      if (a.problem || b.problem) throw Error(a.problem || b.problem);
      const [x, y] = longitudeFirst(a.value, b.value, options.inputOrder) ? [a, b] : [b, a];
      const lon = parseCoordinate(x.value, 'lon'), lat = parseCoordinate(y.value, 'lat');
      if (!a.directed && !b.directed && [a, b].some(t => t.evidence === 'bare' || t.evidence === 'partial')) {
        issues.push({ source, line, reason: '疑似度分秒，单位不完整。请核对原文，补上方向或度、分、秒后重新提取。' });
        continue;
      }
      const point: GeoPoint = { lon, lat, rawLon: input.slice(x.start, x.end), rawLat: input.slice(y.start, y.end), source, line };
      const key = `${point.lon},${point.lat}`;
      if (options.dedupe === 'on' && seen.has(key)) removed++;
      else { points.push(point); seen.add(key); }
    } catch (error) {
      issues.push({ source, line, reason: (error as Error).message });
    }
  }
  return { points, issues, removed };
}
export const SPHERE_RADIUS = 6_371_008.8;
export async function circlePoint(center: GeoPoint, distance: number, bearing: number, algorithm: string): Promise<GeoPoint> {
  if (!Number.isFinite(distance) || distance < 0 || distance > 10_000_000) throw new Error('半径须在 0～10,000 km 之间。');
  if (!['ellipsoid', 'sphere'].includes(algorithm)) throw new Error('圆周算法无效。');
  if (!Number.isFinite(bearing) || !Number.isFinite(center.lon) || !Number.isFinite(center.lat) || Math.abs(center.lon) > 180 || Math.abs(center.lat) > 90) throw new Error('圆心或方位角无效。');
  if (distance === 0) return { ...center };
  if (Math.abs(center.lat) === 90) throw new Error('圆心恰在极点时四方向参考不唯一，请调整圆心。');
  if (algorithm === 'ellipsoid') {
    const result = geographic.Geodesic.WGS84.Direct(center.lat, center.lon, bearing, distance);
    return { lon: result.lon2!, lat: result.lat2! };
  }
  // Spherical destination formula, as documented by Movable Type / Turf; all angles in radians.
  const rad = Math.PI / 180, phi = center.lat * rad, lambda = center.lon * rad, theta = bearing * rad, delta = distance / SPHERE_RADIUS;
  const lat = Math.asin(Math.max(-1, Math.min(1, Math.sin(phi) * Math.cos(delta) + Math.cos(phi) * Math.sin(delta) * Math.cos(theta))));
  const lon = lambda + Math.atan2(Math.sin(theta) * Math.sin(delta) * Math.cos(phi), Math.cos(delta) - Math.sin(phi) * Math.sin(lat));
  return { lon: ((lon / rad + 540) % 360) - 180, lat: lat / rad };
}
export function measurePair(input: string, target: string): Inverse {
  const a = parseCoordinatePair(input), b = parseCoordinatePair(target);
  const { s12, azi1 } = geographic.Geodesic.WGS84.Inverse(a.lat, a.lon, b.lat, b.lon);
  if (!Number.isFinite(s12)) throw Error('无效经纬度');
  return { meters: s12!, bearing: s12 ? (azi1! + 360) % 360 : null };
}

export function distanceCells({ meters, bearing }: Inverse) {
  return [meters.toFixed(3), (meters / 1000).toFixed(6), bearing == null ? '重合点，无方位' : bearing.toFixed(6)];
}

export const distanceLabels = ['距离（米）', '距离（公里）', '初始方位（度）'];
export function distanceCsv(value: Inverse) {
  return csv([distanceLabels, distanceCells(value)]);
}

export async function geographyTransform(input: string, incoming: Options): Promise<string> {
  const o = validateGeoOptions(incoming), result: GeoResult = { mode: o.mode as GeoMode, signature: geoSignature(input, o), points: [], issues: [], removed: 0 };
  if (o.mode === 'convert') {
    const fields = { lon: o.lon, lat: o.lat };
    result.points = [{ lon: parseCoordinate(fields.lon, 'lon'), lat: parseCoordinate(fields.lat, 'lat'), rawLon: fields.lon, rawLat: fields.lat }];
  }
  else if (o.mode === 'inverse') result.distance = measurePair(o.sourcePair, o.targetPair);
  else if (o.mode === 'extract') Object.assign(result, extractCoordinates(input, o));
  else {
    const center = { lon: parseCoordinate(o.centerLon, 'lon'), lat: parseCoordinate(o.centerLat, 'lat') };
    if (!/^\d+(?:\.\d+)?$/.test(o.radius)) throw new Error('请输入非负半径数字。');
    const directions: Record<string, number> = { north: 0, east: 90, south: 180, west: 270 };
    for (const name of o.direction === 'all' ? Object.keys(directions) : [o.direction]) result.points.push({ ...await circlePoint(center, Number(o.radius) * (o.unit === 'km' ? 1000 : 1), directions[name], o.algorithm), direction: name });
  }
  return JSON.stringify(result);
}
export function readGeoCache(output: string): Partial<Record<GeoMode, GeoResult>> {
  try {
    const value = JSON.parse(output), cache: Partial<Record<GeoMode, GeoResult>> = {};
    for (const mode of ['convert', 'circle', 'extract', 'inverse'] as const) {
      const r = value?.[mode];
      if (r?.mode !== mode || typeof r.signature !== 'string' || r.signature.length > 2_000_000 || !Number.isInteger(r.removed) || r.removed < 0 || !Array.isArray(r.points) || r.points.length > 5000 || !Array.isArray(r.issues) || r.issues.length > 10000) continue;
      if (!r.points.every((p: GeoPoint) => p && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180 && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && (p.source === undefined || typeof p.source === 'string') && (p.line === undefined || Number.isInteger(p.line)) && (p.direction === undefined || typeof p.direction === 'string'))) continue;
      if (!r.points.every((p: GeoPoint) => [p.rawLon, p.rawLat].every(raw => raw === undefined || typeof raw === 'string' && raw.length <= 200))) continue;
      if (!r.issues.every((p: GeoIssue) => p && typeof p.source === 'string' && typeof p.reason === 'string' && Number.isInteger(p.line))) continue;
      if (mode === 'inverse') {
        const d = r.distance;
        if (!d || !Number.isFinite(d.meters) || d.meters < 0 ||
          (d.meters === 0 ? d.bearing !== null : !Number.isFinite(d.bearing) || d.bearing < 0 || d.bearing >= 360)) continue;
      }
      cache[mode] = r;
    }
    return cache;
  } catch { return {}; }
}
export function mergeGeoOutput(previous: string, fresh: string): string {
  const result = JSON.parse(fresh) as GeoResult;
  return JSON.stringify({ ...readGeoCache(previous), [result.mode]: result });
}
