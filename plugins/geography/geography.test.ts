import { describe, expect, it } from 'vitest';
import { coordinateInput, splitCoordinatePair, circlePoint, coordinatesText, decimalText, dmsText, extractCoordinates, geographyTransform, mergeGeoOutput, parseCoordinate, parseCoordinatePair, readGeoCache, SPHERE_RADIUS } from './geography';
import { geoDefaults, geoSample, geoSignature } from './geo-config';
import { inverseDistance } from './tool';
import { geojson } from './geojson';
import { convertCoord, coordConvert } from './coordinates';

describe('geographic coordinates', () => {
  it('calculates immediately from extracted full-precision centers and reuses calculated points', async () => {
    const extracted = extractCoordinates(geoSample, geoDefaults).points[1];
    expect(String(extracted.lon).split('.')[1].length).toBeGreaterThan(12);
    for (const algorithm of ['ellipsoid', 'sphere']) {
      const calculated = JSON.parse(await geographyTransform('', { ...geoDefaults, mode: 'circle', algorithm, centerLon: String(extracted.lon), centerLat: String(extracted.lat) }));
      expect(calculated.points).toHaveLength(1);
      const p = calculated.points[0];
      const converted = JSON.parse(await geographyTransform('', { ...geoDefaults, lon: String(p.lon), lat: String(p.lat) }));
      expect(converted.points[0]).toMatchObject({ lon: p.lon, lat: p.lat, rawLon: String(p.lon), rawLat: String(p.lat) });
    }
    for (const value of [121.47366666666666, -0.000000000123456789, 1e-15]) expect(parseCoordinate(String(value), 'lon')).toBe(value);
  });
  it('parses decimal, Chinese, Unicode, ASCII and hemisphere prefix/suffix forms', () => {
    for (const text of ['116.3913', '116°23′28.68″E', '东经116度23分28.68秒', 'E116°23\'28.68"', '１１６°２３′２８．６８″E', '116:23:28.68']) expect(parseCoordinate(text, 'lon')).toBeCloseTo(116.3913, 10);
    for (const text of ['-116.3913', '西经116度23分28.68秒', '-116°23′28.68″W']) expect(parseCoordinate(text, 'lon')).toBeCloseTo(-116.3913, 10);
    expect(parseCoordinate('39°54′27″N', 'lat')).toBeCloseTo(39.9075, 10);
    expect(parseCoordinate('S0°30′0″', 'lat')).toBe(-0.5);
    expect(parseCoordinate('-0', 'lat')).toBe(0);
  });
  it('rejects range, minutes/seconds, expressions, hemisphere/sign conflicts and wrong axis', () => {
    for (const text of ['', 'Infinity', 'NaN', '181', '180°00′0.01″', '116°60′0″', '116°0′60″', '-116E', '+116W', 'N116°0′0″', '1d+2d', '12°-2′3″', '1e309', '1e2+1', '1e-', '1/2', 'true']) expect(() => parseCoordinate(text, 'lon'), text).toThrow();
    expect(parseCoordinate('1e2', 'lon')).toBe(100);
    expect(parseCoordinate('-.5', 'lon')).toBe(-0.5);
    expect(() => parseCoordinate('90°0′0.01″N', 'lat')).toThrow();
    expect(parseCoordinate('180°0′0″W', 'lon')).toBe(-180);
    expect(parseCoordinate('90°0′0″S', 'lat')).toBe(-90);
  });
  it('identifies axis and preserves explicit unlabelled order when pasting pairs', () => {
    expect(parseCoordinatePair('N39°54′27″ E116°23′28.68″')).toEqual({ lon: 116.3913, lat: 39.9075 });
    expect(parseCoordinatePair('39.9075,116.3913', 'lat-lon')).toEqual({ lon: 116.3913, lat: 39.9075 });
    expect(parseCoordinatePair('(116.3913,39.9075)')).toEqual({ lon: 116.3913, lat: 39.9075 });
    expect(() => parseCoordinatePair('E116°0′0″,W117°0′0″')).toThrow();
    expect(() => parseCoordinatePair('1,2,3')).toThrow();
  });
  it('formats carries, signed fractional degrees and stable zero with configurable precision', () => {
    expect(dmsText(116.3913, 'lon', 2, 'symbols')).toBe('116°23′28.68″E');
    expect(dmsText(-0.5, 'lat', 2, 'chinese')).toBe('南纬00度30分00.00秒');
    expect(dmsText(12 + 59 / 60 + 59.9999 / 3600, 'lon', 2, 'symbols')).toBe('013°00′00.00″E');
    expect(decimalText(-0.00000001, 6)).toBe('0.000000');
    for (const axis of ['lat', 'lon'] as const) for (const n of [-45.1234567, 0, 23.456789, 89.999999]) expect(parseCoordinate(dmsText(n, axis, 6, 'symbols'), axis)).toBeCloseTo(n, 9);
  });
  it('extracts all four standard forms, including hemisphere prefix order', () => {
    const result = extractCoordinates(geoSample, geoDefaults);
    expect(result.points).toHaveLength(3);
    expect(result.points.map(p => p.line)).toEqual([1, 2, 3]);
    expect(result.points[0]).toMatchObject({ lon: 116.3913, lat: 39.9075 });
    expect(result.points[2]).toMatchObject({ lon: 116.3913, lat: 39.9075 });
    expect(result.issues.some(p => p.reason.includes('180'))).toBe(true);
    expect(result.points[0].source).toContain('东经');
    expect(extractCoordinates('116°0′0″E 39°0′0″N', geoDefaults).points).toHaveLength(1);
    expect(extractCoordinates('116°0′0″ E 39°0′0″ N', geoDefaults).points[0]).toMatchObject({ lon: 116, lat: 39 });
    expect(extractCoordinates("116°0'0'' E 39°0'0'' N", geoDefaults).points[0]).toMatchObject({ lon: 116, lat: 39 });
  });
  it('handles labelled Chinese fields, unlabelled order, multiline groups and source positions', () => {
    const text = '记录😀\r\n经度：１２１度３０分０秒，\r\n纬度：３１度１５分０秒\n下一组：39°0′0″，116°0′0″';
    const result = extractCoordinates(text, { ...geoDefaults, inputOrder: 'lat-lon' });
    expect(result.points).toHaveLength(2);
    expect(result.points[0]).toMatchObject({ lon: 121.5, lat: 31.25, line: 2 });
    expect(result.points[0].source).toBe('经度：１２１度３０分０秒，\r\n纬度：３１度１５分０秒');
    expect(result.points[1]).toMatchObject({ lon: 116, lat: 39, line: 4 });
  });
  it('extracts pasted DMS glyphs and reuses their exact source in other coordinate tools', async () => {
    const cases = [
      ['東經１１６⁰２３＇２８．６８＂', '北緯３９∘５４‵２７‶'],
      ['１１６º２３´２８．６８˝Ｅ', '３９˚５４’２７’‘Ｎ'],
      ['E116ᵒ23ˊ28.68〃', 'N39◦54ʼ27❞'],
      ['116○23❜28.68〞', '39゜54‛27‟'],
      ['116\u030a23\u030128.68′\u2009′', '39°\u200b54｀27｀｀'],
      ['116\uf0b023\uf0a228.68\uf0b2', '39\uf0b054\uf0a227\uf0b2'],
      ['116o23′28.68″', '39D54′27″'],
      ['116Â°23â€²28.68â€³', '39Â°54â\u0080²27â\u0080³'],
      ['116⸰23ˈ28.68ˮ', '39￮54ˌ27\u030b'],
      ['116°23\ufffd28.68\ufffd\ufffdE', '39\ufffd54\ufffd27\ufffdN'],
    ];
    const rows = cases.map(([lon, lat]) => `${lon}，\u2060${lat}`);
    const text = ['📌 测绘记录', ...rows].join('\r\n');
    const result = JSON.parse(await geographyTransform(text, { ...geoDefaults, mode: 'extract' }));
    expect(result.issues).toEqual([]);
    expect(result.points).toHaveLength(cases.length);
    cases.forEach(([lon, lat], i) => {
      expect(result.points[i]).toMatchObject({ lon: 116.3913, lat: 39.9075, source: rows[i], line: i + 2 });
      expect(coordinateInput(result.points[i])).toEqual({ lon, lat });
      expect(splitCoordinatePair(`${lon} ${lat}`)).toEqual({ lon, lat });
    });
    expect(extractCoordinates(text, { ...geoDefaults, dedupe: 'on' }).removed).toBe(cases.length - 1);
  });
  it('respects hemisphere, range and grouping for unusual marks without guessing ordinary numeric data', () => {
    const result = extractCoordinates([
      '西經116⁰60´00˝，南緯39⁰54´27˝',
      '39˚54ʹ60ʺＳ 116˚23ʹ28.68ʺＷ',
      '39∘54‵27‶Ｓ 116∘23‵28.68‶Ｗ',
    ].join('\n'), geoDefaults);
    expect(result.issues).toHaveLength(2);
    expect(result.points).toMatchObject([{ lon: -116.3913, lat: -39.9075, line: 3 }]);
    for (const raw of [
      '１１：２３：５０，１２：０１：２３', '1-2-3, 4-5-6', '1/2/3, 4/5/6', '1.2.3, 4.5.6',
      '12\ufffd30\ufffd00,13\ufffd30\ufffd00', '12\ufffd30\ufffd00\ufffd 另一段 13\ufffd30\ufffd00\ufffd',
      '116⁰23′28.68,39⁰54′27', '116°23′28″E\n\n39∘54‵27‶N', '116˚23ʹ28.68ʺＥ 39˚54ʹ27ʺＷ',
    ]) expect(extractCoordinates(raw, geoDefaults).points, raw).toEqual([]);
  });
  it('does not pair across prose/paragraphs, same-axis angles or unrelated numeric values', () => {
    for (const text of ['116°0′0″E\n\n39°0′0″N', '116°0′0″E 其他记录 39°0′0″N', '116°0′0″E, 117°0′0″E', '订单 116.3,39.9 电话 12345678', '会议 12:30:00 至 13:30:00']) expect(extractCoordinates(text, geoDefaults).points, text).toHaveLength(0);
    expect(extractCoordinates('记录 116°60′0″E,39°0′0″N', geoDefaults).issues.length).toBeGreaterThan(0);
    const invalidThenValid = extractCoordinates('181°0′0″E,39°0′0″N\n116°0′0″E,40°0′0″N', geoDefaults);
    expect(invalidThenValid.points).toHaveLength(1);
    expect(invalidThenValid.points[0]).toMatchObject({ lon: 116, lat: 40, line: 2 });
    const badMinuteThenValid = extractCoordinates('116°60′0″E,39°0′0″N\n117°0′0″E,40°0′0″N', geoDefaults);
    expect(badMinuteThenValid.points).toHaveLength(1);
    expect(badMinuteThenValid.points[0]).toMatchObject({ lon: 117, lat: 40 });
  });
  it('keeps repeats unless opted in and never merges nearby rounded values', () => {
    const line = '116°0′0″E,39°0′0″N';
    const text = `${line}\n${line}\n116°0′0.00001″E,39°0′0″N`;
    expect(extractCoordinates(text, geoDefaults).points).toHaveLength(3);
    const deduped = extractCoordinates(text, { ...geoDefaults, dedupe: 'on' });
    expect(deduped.points).toHaveLength(2); expect(deduped.removed).toBe(1);
    expect(() => extractCoordinates('x'.repeat(300001), geoDefaults)).toThrow('300,000');
    expect(() => extractCoordinates((line + '\n').repeat(5001), geoDefaults)).toThrow('10,000');
  });
  it('extracts 5,000 mixed DMS pairs at the limit with original line numbers', () => {
    const degrees = [...'°度º˚⁰ᵒᴼ∘○◦〇◯゜￮⸰˳oD*`'];
    const minutes = [...'′分‘’‚‛ʼʹ´ˊˋʽʻˈˌ‵❛❜ꞌ＇'];
    const seconds = [...'″秒“”„‟ʺ‶˝ˮ〃〝〞〟❝❞＂', '′′', '’ ’', '｀｀'];
    const rows = Array.from({ length: 5000 }, (_, i) => {
      const d = degrees[i % degrees.length];
      const m = minutes[Math.floor(i / degrees.length) % minutes.length];
      const s = seconds[(i + Math.floor(i / (degrees.length * minutes.length))) % seconds.length];
      return `西經１１６${d}２３${m}２８．６８${s}，南緯３９${d}５４${m}２７${s}`;
    });
    const result = extractCoordinates(rows.join('\n'), geoDefaults);
    expect(result.points).toHaveLength(rows.length);
    expect(result.points.every(({ lon, lat, line, source }, i) =>
      lon === -116.3913 && lat === -39.9075 && line === i + 1 && source === rows[i])).toBe(true);
    expect(result.issues).toEqual([]);
  });
  it('copies clean columns, chosen order, DMS, CSV/TSV and headers without source data', () => {
    const points = [{ lon: 116.3913, lat: 39.9075, source: '秘密原文', line: 5 }, { lon: -0.5, lat: 0 }];
    expect(coordinatesText(points, geoDefaults)).toBe('116.391300,39.907500\n-0.500000,0.000000');
    expect(coordinatesText(points, geoDefaults, 'lon')).toBe('116.391300\n-0.500000');
    expect(coordinatesText(points, { ...geoDefaults, order: 'lat-lon', headers: 'on', delimiter: 'tab' })).toBe('纬度\t经度\n39.907500\t116.391300\n0.000000\t-0.500000');
    expect(coordinatesText(points.slice(0, 1), { ...geoDefaults, representation: 'dms' })).toBe('116°23′28.68″E,39°54′27.00″N');
    expect(coordinatesText(points, geoDefaults)).not.toContain('秘密');
  });
  it('matches the WGS84 equatorial analytic solution and a published spherical destination example', async () => {
    const ellipsoid = await circlePoint({ lon: 0, lat: 0 }, 1000, 90, 'ellipsoid');
    expect(ellipsoid.lat).toBe(0); expect(ellipsoid.lon).toBeCloseTo(1000 / 6378137 * 180 / Math.PI, 12);
    const sphere = await circlePoint({ lon: 0, lat: 0 }, SPHERE_RADIUS * Math.PI / 6, 90, 'sphere');
    expect(sphere.lat).toBeCloseTo(0, 12); expect(sphere.lon).toBeCloseTo(30, 10);
    // Turf documentation: [-75.343,39.984], 50 miles, bearing 90. Independent formula implementation.
    const p = await circlePoint({ lon: -75.343, lat: 39.984 }, 50 * 1609.344, 90, 'sphere');
    expect(p.lat).toBeLessThan(39.984); expect(p.lon).toBeGreaterThan(-75.343);
    expect(ellipsoid.lon).not.toBeCloseTo((await circlePoint({ lon: 0, lat: 0 }, 1000, 90, 'sphere')).lon, 6);
    // GeographicLib published test vector #1 (lat1,lon1,azi1,s12 -> lat2,lon2).
    const benchmark = await circlePoint({ lat: 35.60777, lon: -139.44815 }, 8935244.5604818305, 111.098748429560326, 'ellipsoid');
    expect(benchmark.lat).toBeCloseTo(-11.17491, 10); expect(benchmark.lon).toBeCloseTo(-69.95921, 10);
  });
  it('handles cardinal directions, crossing the date line, zero, invalid radii and poles', async () => {
    for (const model of ['ellipsoid', 'sphere']) {
      const c = { lon: 116, lat: 39 };
      expect((await circlePoint(c, 1000, 0, model)).lat).toBeGreaterThan(c.lat);
      expect((await circlePoint(c, 1000, 180, model)).lat).toBeLessThan(c.lat);
      expect((await circlePoint(c, 1000, 90, model)).lon).toBeGreaterThan(c.lon);
      expect((await circlePoint(c, 1000, 270, model)).lon).toBeLessThan(c.lon);
      expect((await circlePoint({ lon: 179.999, lat: 0 }, 1000, 90, model)).lon).toBeLessThan(-179);
      const polar = await circlePoint({ lon: 179, lat: 89.9 }, 1000, 90, model);
      expect(Number.isFinite(polar.lon) && Number.isFinite(polar.lat)).toBe(true);
      expect(polar.lat).toBeLessThan(89.9);
      const acrossPole = await circlePoint({ lon: 179, lat: 89.9 }, 50_000, 0, model);
      expect(acrossPole.lon).toBeCloseTo(-1, 7);
      expect(Math.abs(acrossPole.lat)).toBeLessThan(90);
      expect(await circlePoint(c, 0, 90, model)).toEqual(c);
      for (const r of [-1, Infinity, NaN, 10_000_001]) await expect(circlePoint(c, r, 90, model)).rejects.toThrow();
      await expect(circlePoint({ lon: 0, lat: 90 }, 1, 90, model)).rejects.toThrow('极点');
    }
  });
  it('routes Worker transforms, validates restored options and keeps per-mode results independent', async () => {
    const options = { ...geoDefaults, lon: '116.3913', lat: '39.9075' };
    const converted = await geographyTransform('', options);
    const circle = await geographyTransform('', { ...geoDefaults, mode: 'circle', centerLon: '116', centerLat: '39', direction: 'all' });
    const merged = mergeGeoOutput(mergeGeoOutput('', converted), circle);
    expect(readGeoCache(merged).circle?.points).toHaveLength(4);
    expect(readGeoCache(merged).convert?.signature).toBe(geoSignature('', options));
    await expect(geographyTransform('', { ...options, algorithm: 'bad' })).rejects.toThrow();
    await expect(geographyTransform('', { ...options, decimals: '11' })).rejects.toThrow();
    expect(readGeoCache('{"convert":{"mode":"convert","signature":"x","points":[null],"issues":[]}}')).toEqual({});
    const escapedInput = '"'.repeat(200_000) + '\n116°0′0″E,39°0′0″N';
    expect(readGeoCache(mergeGeoOutput('', await geographyTransform(escapedInput, { ...geoDefaults, mode: 'extract' }))).extract?.points).toHaveLength(1);
  });
});
  it('splits DMS, decimal and mixed pairs without converting or normalizing their source text', () => {
    const cases = [
      ['N39°54′27″ E116°23′28.6800″', 'lon-lat', 'E116°23′28.6800″', 'N39°54′27″'],
      ['（东经１１６度２３分２８．６８秒，北纬３９度５４分２７秒）', 'lon-lat', '东经１１６度２３分２８．６８秒', '北纬３９度５４分２７秒'],
      [' +116.39130000 , 39.907500 ', 'lon-lat', '+116.39130000', '39.907500'],
      ['39°54′27″;116.391300', 'lat-lon', '116.391300', '39°54′27″'],
      ['-116:23:28.68\t-39.907500', 'lon-lat', '-116:23:28.68', '-39.907500'],
    ];
    for (const [input, order, lon, lat] of cases) expect(splitCoordinatePair(input, order)).toEqual({ lon, lat });
    for (const input of ['181,39', '116,90.01', 'E116°0′0″,W117°0′0″', '1,2,3']) expect(() => splitCoordinatePair(input)).toThrow();
  });

  it('uses original extracted angles as circle inputs while computed/legacy points retain full precision', async () => {
    const source = '坐标（１２１°２８′２５．２００″E，３１°１３′４９．８″N）';
    const point = extractCoordinates(source, geoDefaults).points[0];
    const fields = coordinateInput(point);
    expect(fields).toEqual({ lon: '１２１°２８′２５．２００″E', lat: '３１°１３′４９．８″N' });
    for (const algorithm of ['sphere', 'ellipsoid']) {
      const result = JSON.parse(await geographyTransform('', { ...geoDefaults, mode: 'circle', algorithm, centerLon: fields.lon, centerLat: fields.lat }));
      expect(result.points).toHaveLength(1);
      const calculated = coordinateInput(result.points[0]);
      expect(parseCoordinate(calculated.lon, 'lon')).toBe(result.points[0].lon);
    }
    expect(coordinateInput({ lon: 121.47366666666667, lat: 31.2, rawLon: '0' }).lon).toBe('121.47366666666667');
  });

  it('coord-convert round-trips WGS84 <-> GCJ02 <-> BD09 and WKT', async () => {
    const [gLng, gLat] = convertCoord(116.3912757, 39.906217, 'wgs84', 'gcj02');
    const [wLng, wLat] = convertCoord(gLng, gLat, 'gcj02', 'wgs84');
    expect(Math.abs(wLng - 116.3912757)).toBeLessThan(1e-6);
    expect(Math.abs(wLat - 39.906217)).toBeLessThan(1e-6);
    const wkt = JSON.parse(coordConvert('POINT (116.3912757 39.906217)', { from: 'wgs84', to: 'gcj02', format: 'wkt' }));
    expect(wkt.type).toBe('Point');
  });


it('checks GeoJSON geometry and the WGS84 inverse', async () => {
  expect(await geojson('{"type":"Polygon","coordinates":[[[0,0],[1,0],[1,1]]]}')).toContain('环未闭合');
  expect(await inverseDistance('0,0', {target:'1,0'})).toContain('111319.491,111.319491,90.000000');
  await expect(geographyTransform('116°0′0″E,39°0′0″N', geoDefaults)).rejects.toThrow('请输入');
});
it('rejects deeply nested collections and keeps complete issue diagnostics',async()=>{
 let node:any={type:'Point',coordinates:[0,0]};
 for(let i=0;i<66;i++) node={type:'GeometryCollection',geometries:[node]};
 await expect(geojson(JSON.stringify(node))).rejects.toThrow('64');
 const invalid=await geojson(JSON.stringify({type:'Polygon',coordinates:[[[181,0],[1,0],[1,1]]]}));
 expect(invalid).toContain('环未闭合');
 expect(invalid).toContain('越界');
});
it('preserves original coordinate line numbers and checks WKT bounds', async()=>{
 const {coordConvert}=await import('./coordinates');
 expect(()=>coordConvert('1,1\n\n181,0',{})).toThrow('第 3 行');
 expect(()=>coordConvert('POINT (0 91)',{})).toThrow('超出范围');
});
