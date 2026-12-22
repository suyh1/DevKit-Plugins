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
  const options = { ...geoDefaults, lon:'116', lat:'39' };
  const point = { lon:116, lat:39 };
  const converted = JSON.stringify({mode:'convert',signature:geoSignature('', options),points:[point],issues:[],removed:0});
  const circle = JSON.stringify({mode:'circle',signature:'circle',points:[point],issues:[],removed:0});
  const merged = mergeGeoOutput(mergeGeoOutput('',converted),circle);
  expect(readGeoCache(merged).circle?.points).toEqual([point]);
  expect(geoSignature('', { ...options, lon: '115' })).not.toBe(readGeoCache(merged).convert!.signature);
  expect(() => validateGeoOptions({ ...options, mode: 'script' })).toThrow();
  expect(readGeoCache('{"convert":{"mode":"convert","signature":"x","points":[null],"issues":[]}}')).toEqual({});
});
