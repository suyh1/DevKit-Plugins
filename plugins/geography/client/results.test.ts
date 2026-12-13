import { expect, it } from 'vitest';
import { geoDefaults, geoSignature, validateGeoOptions } from '../geo-config';
import { readGeoCache, mergeGeoOutput } from './results';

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
