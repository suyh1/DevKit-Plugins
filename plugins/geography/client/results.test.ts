import { expect, it } from 'vitest';
import { geoDefaults, geoSignature, validateGeoOptions } from '../geo-config';
import { issueSelection, readGeoCache, mergeGeoOutput } from './results';

it('selects the original suspect on the reported line, including wrapped and imported records', () => {
  const issue = { line: 3, source: '116 23 28.68，\r\n39 54 27', reason: '待核对' };
  const text = '116 23 28.68，\n39 54 27\n📍点位三：116 23 28.68，\n39 54 27。';
  const span = issueSelection(text, issue)!;
  expect(span[0]).toBe(text.lastIndexOf('116'));
  expect(text.slice(...span)).toBe('116 23 28.68，\n39 54 27');
  expect(text.slice(...issueSelection(text, { ...issue, source: '截断…' })!)).toBe('📍点位三：116 23 28.68，');
  expect(issueSelection(text, { ...issue, line: 10 })).toBeUndefined();
});

it('preserves results for each mode and rejects invalid options', () => {
  const options = { ...geoDefaults, lon: '116', lat: '39' };
  const point = { lon: 116, lat: 39 };
  const converted = JSON.stringify({
    mode: 'convert',
    signature: geoSignature('', options),
    points: [point],
    issues: [],
    removed: 0,
  });
  const circle = JSON.stringify({ mode: 'circle', signature: 'circle', points: [point], issues: [], removed: 0 });
  const merged = mergeGeoOutput(mergeGeoOutput('', converted), circle);
  expect(readGeoCache(merged).circle?.points).toEqual([point]);
  expect(geoSignature('', { ...options, lon: '115' })).not.toBe(readGeoCache(merged).convert!.signature);
  expect(() => validateGeoOptions({ ...options, mode: 'script' })).toThrow();
  expect(readGeoCache('{"convert":{"mode":"convert","signature":"x","points":[null],"issues":[]}}')).toEqual({});
});

it('uses the same WGS84 result in the fourth mode and the legacy worker operation', async () => {
  const { geographyTransform, distanceCsv } = await import('../geography');
  const { inverseDistance } = await import('../tool');
  const o = { mode: 'inverse', sourcePair: '0,0', targetPair: '1,0' };
  const result = await geographyTransform('', o);
  const merged = readGeoCache(mergeGeoOutput('', result)).inverse!;
  expect(distanceCsv(merged.distance!)).toBe(await inverseDistance(o.sourcePair, { target: o.targetPair }));
  expect(distanceCsv(merged.distance!)).toContain('111319.491,111.319491,90.000000');
  expect(geoSignature('', { ...o, sourcePair: '-1,0' })).not.toBe(merged.signature);
  expect(geoSignature('', { ...o, targetPair: '0,0' })).not.toBe(merged.signature);
  expect(readGeoCache(JSON.stringify({ inverse: { ...merged, distance: { meters: -1, bearing: 300 } } }))).toEqual(
    {},
  );
  expect(readGeoCache(JSON.stringify({ inverse: { ...merged, distance: { meters: 1, bearing: '90' } } }))).toEqual(
    {},
  );
  const same = JSON.parse(await geographyTransform('', { ...o, targetPair: '0,0' }));
  expect(distanceCsv(same.distance)).toContain('重合点，无方位');
});

it('keeps export choices out of the computational key and exports a single column across pages', async () => {
  const { geographyTransform, coordinatesText } = await import('../geography');
  const lines = Array.from({ length: 105 }, (_, i) => '测点 ' + i + ' 东经' + i + '度0分0秒，北纬39度0分0秒').join(
    '\n',
  );
  const base = { ...geoDefaults, mode: 'extract' };
  const options = {
    ...base,
    columns: 'lon',
    delimiter: 'tab',
    headers: 'on',
    representation: 'dms',
    order: 'lat-lon',
  };
  const result = readGeoCache(mergeGeoOutput('', await geographyTransform(lines, base))).extract!;
  expect(geoSignature(lines, options)).toBe(result.signature);
  expect(() => validateGeoOptions({ ...base, columns: 'other' })).toThrow();
  const text = coordinatesText(result.points, options, 'lon');
  expect(text.split('\n')).toHaveLength(106);
  expect(text).not.toContain('\t');
  expect(text.startsWith('经度\n')).toBe(true);
  expect(text.endsWith('104°00′00.00″E')).toBe(true);
  expect(coordinatesText(result.points, options)).toMatch(/^纬度\t经度\n39°00′00\.00″N\t/);
});
