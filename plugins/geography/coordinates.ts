import { csv, register, type Opt, type FileReport } from '../../sdk/tool';
const PI = Math.PI;
const X_PI = (PI * 3000.0) / 180.0;
const A = 6378245.0;
const EE = 0.00669342162296594323;

function outOfChina(lng: number, lat: number): boolean {
  return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
}

function transformLat(x: number, y: number): number {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin((y / 12.0) * PI) + 320 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function transformLng(x: number, y: number): number {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0;
  return ret;
}

export function wgs84ToGcj02(lng: number, lat: number): [number, number] {
  if (outOfChina(lng, lat)) return [lng, lat];
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((A * (1 - EE)) / (magic * sqrtMagic)) * PI);
  dLng = (dLng * 180.0) / ((A / sqrtMagic) * Math.cos(radLat) * PI);
  return [lng + dLng, lat + dLat];
}

// Iterative inverse achieves sub-millimeter round-trip precision
export function gcj02ToWgs84(lng: number, lat: number): [number, number] {
  if (outOfChina(lng, lat)) return [lng, lat];
  let wLng = lng;
  let wLat = lat;
  for (let i = 0; i < 12; i++) {
    const [gLng, gLat] = wgs84ToGcj02(wLng, wLat);
    const dLng = gLng - lng;
    const dLat = gLat - lat;
    wLng -= dLng;
    wLat -= dLat;
    if (Math.abs(dLng) < 1e-10 && Math.abs(dLat) < 1e-10) break;
  }
  return [wLng, wLat];
}

export function gcj02ToBd09(lng: number, lat: number): [number, number] {
  const z = Math.sqrt(lng * lng + lat * lat) + 0.00002 * Math.sin(lat * X_PI);
  const theta = Math.atan2(lat, lng) + 0.000003 * Math.cos(lng * X_PI);
  return [z * Math.cos(theta) + 0.0065, z * Math.sin(theta) + 0.006];
}

export function bd09ToGcj02(lng: number, lat: number): [number, number] {
  const x = lng - 0.0065;
  const y = lat - 0.006;
  const z = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin(y * X_PI);
  const theta = Math.atan2(y, x) - 0.000003 * Math.cos(x * X_PI);
  return [z * Math.cos(theta), z * Math.sin(theta)];
}

export function convertCoord(lng: number, lat: number, from: string, to: string): [number, number] {
  if (from === to) return [lng, lat];
  const [gLng, gLat] = from === 'wgs84' ? wgs84ToGcj02(lng, lat) : from === 'bd09' ? bd09ToGcj02(lng, lat) : [lng, lat];
  return to === 'wgs84' ? gcj02ToWgs84(gLng, gLat) : to === 'bd09' ? gcj02ToBd09(gLng, gLat) : [gLng, gLat];
}

function haversineMeters(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const rad = PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function decodePolyline(encoded: string): [number, number][] {
  const points: [number, number][] = [];
  let index = 0, lat = 0, lng = 0;
  const read = () => {
    let result = 0;
    for (let shift = 0; shift <= 30 && index < encoded.length; shift += 5) {
      const byte = encoded.charCodeAt(index++) - 63;
      if (byte < 0 || byte > 63) break;
      result += (byte & 31) * 2 ** shift;
      if (byte < 32) return result % 2 ? -(result + 1) / 2 : result / 2;
    }
    throw Error('折线路径编码无效或不完整');
  };
  while (index < encoded.length) {
    lat += read();
    lng += read();
    if (Math.abs(lat) > 9_000_000 || Math.abs(lng) > 18_000_000) throw Error('折线路径中的经纬度超出范围');
    points.push([lng / 1e5, lat / 1e5]);
  }
  return points;
}

function encodePolyline(points: [number, number][]): string {
  let prevLat = 0, prevLng = 0, out = '';
  const encodeVal = (v: number) => {
    let s = v < 0 ? ~(v << 1) : v << 1;
    while (s >= 0x20) { out += String.fromCharCode((0x20 | (s & 0x1f)) + 63); s >>= 5; }
    out += String.fromCharCode(s + 63);
  };
  for (const [lng, lat] of points) {
    const iLat = Math.round(lat * 1e5), iLng = Math.round(lng * 1e5);
    encodeVal(iLat - prevLat); encodeVal(iLng - prevLng);
    prevLat = iLat; prevLng = iLng;
  }
  return out;
}

export function coordConvert(input: string, o: Opt): string {
  const text = input.trim();
  if (!text) throw Error('请输入坐标对、WKT、GeoJSON 或 Polyline');
  const from = o.from || 'wgs84';
  const to = o.to || 'gcj02';
  const format = o.format || 'auto';

  // WKT -> GeoJSON or transformed WKT
  const wktMatch = /^(POINT|LINESTRING|POLYGON)\s*\(([\s\S]+)\)$/i.exec(text);
  if (format === 'wkt' || (format === 'auto' && wktMatch)) {
    if (!wktMatch) throw Error('不支持的 WKT 格式（支持 POINT / LINESTRING / POLYGON）');
    const type = wktMatch[1].toUpperCase();
    const parseRing = (s: string) => s.split(',').map((pair) => {
      const [x, y] = pair.trim().split(/\s+/).map(Number);
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw Error(`无效坐标：${pair}`);
      if(Math.abs(x)>180 || Math.abs(y)>90)throw Error('WKT 经纬度超出范围：'+pair);
      return convertCoord(x, y, from, to).map((n) => Number(n.toFixed(7))) as [number, number];
    });
    if (type === 'POINT') {
      const [pt] = parseRing(wktMatch[2]);
      return JSON.stringify({ type: 'Point', coordinates: pt, wkt: `POINT (${pt[0]} ${pt[1]})` }, null, 2);
    }
    if (type === 'LINESTRING') {
      const coords = parseRing(wktMatch[2]);
      return JSON.stringify({ type: 'LineString', coordinates: coords, wkt: `LINESTRING (${coords.map((c) => c.join(' ')).join(', ')})` }, null, 2);
    }
    const rings = wktMatch[2].replace(/^\s*\(|\)\s*$/g, '').split(/\)\s*,\s*\(/).map(parseRing);
    return JSON.stringify({ type: 'Polygon', coordinates: rings, wkt: `POLYGON (${rings.map((r) => `(${r.map((c) => c.join(' ')).join(', ')})`).join(', ')})` }, null, 2);
  }

  // Polyline decode
  if (format === 'polyline-decode') {
    const pts = decodePolyline(text);
    const rows: unknown[][] = [['序号', '源经度', '源纬度', `目标经度 (${to.toUpperCase()})`, `目标纬度 (${to.toUpperCase()})`, '偏移米']];
    pts.forEach(([lng, lat], i) => {
      const [tLng, tLat] = convertCoord(lng, lat, from, to);
      rows.push([i + 1, lng.toFixed(6), lat.toFixed(6), tLng.toFixed(6), tLat.toFixed(6), haversineMeters(lng, lat, tLng, tLat).toFixed(2)]);
    });
    return csv(rows);
  }

  // Batch coordinate pairs (also supports polyline-encode)
  const lines = input.split(/\r?\n/);
  const converted: [number, number][] = [];
  const rows: unknown[][] = [['行号', `源经度 (${from.toUpperCase()})`, `源纬度 (${from.toUpperCase()})`, `目标经度 (${to.toUpperCase()})`, `目标纬度 (${to.toUpperCase()})`, '偏移距离 m']];
  lines.forEach((raw, idx) => {
    const line=raw.trim();
    if(!line)return;
    const parts = line.split(/[,，\t\s]+/).map(Number);
    if (parts.length < 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) {
      throw Error(`第 ${idx + 1} 行坐标格式无效（应为 经度,纬度）`);
    }
    const [lng, lat] = o.order === 'latlng' ? [parts[1], parts[0]] : [parts[0], parts[1]];
    if (Math.abs(lng) > 180 || Math.abs(lat) > 90) throw Error(`第 ${idx + 1} 行经纬度超出范围`);
    const [tLng, tLat] = convertCoord(lng, lat, from, to);
    if(format==='polyline-encode'){ converted.push([tLng,tLat]);return; }
    rows.push([idx + 1, lng.toFixed(7), lat.toFixed(7), tLng.toFixed(7), tLat.toFixed(7), haversineMeters(lng, lat, tLng, tLat).toFixed(2)]);
  });
  if (format === 'polyline-encode') {
    return JSON.stringify({ count: converted.length, targetCrs: to.toUpperCase(), polyline: encodePolyline(converted) }, null, 2);
  }
  return csv(rows);
}
