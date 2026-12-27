import { expect, it } from 'vitest';
import { coordConvert } from '../coordinates';
import { geojson } from '../geojson';
import { pointRows, pairMode, pairText } from './coordinate-view';
import { featureRows, markerPositions, projection, closedRing, validPosition, batchSize } from './map-view';
const rows = (text: string) => text.split(/\r?\n/).map((line) => line.split(','));

it('retains site labels, blank line numbers and the original CSV precision', () => {
  const source = '116.3912757,39.906217,北京\n\n121.473701,31.230416,上海';
  const points = pointRows(rows(coordConvert(source, {})), source);
  expect(points[0]).toMatchObject({
    line: 1,
    label: '北京',
    meters: '554.67',
    source: ['116.3912757', '39.9062170'],
  });
  expect(points[1]).toMatchObject({ line: 3, label: '上海', meters: '481.25' });
  expect(pairText(points[1].target, true)).toBe('31.2284737, 121.4782241');
  expect(pairMode('wkt', '{}')).toBe(false);
  expect(pairMode('auto', ' {"type":"Point"}')).toBe(false);
  expect(pairMode('polyline-decode', 'csv')).toBe(false);
  expect(pointRows([[], ['3', '1', '2', '3', '4', '5']], '0,0')).toEqual([]);
});
it('keeps worker identifiers and coordinates intact when adding display names', async () => {
  const source = JSON.stringify({
    type: 'Feature',
    properties: { name: '测点' },
    geometry: {
      type: 'MultiPoint',
      coordinates: [
        [0, 0],
        [120, 30],
      ],
    },
  });
  const report = await geojson(source);
  const points = featureRows(source, rows(report));
  expect(points.map((p) => p.name)).toEqual(['1.1', '1.2']);
  expect(points[1]).toMatchObject({ title: '测点', id: 1, number: '02', first: [120, 30], status: '通过' });
  expect(report).not.toContain('测点');
});
it('does not close broken rings or draw paths through invalid coordinates', async () => {
  const path = [
    [120, 30],
    [120.1, 30],
    [190, 30],
    [120.1, 30.1],
    [120, 30],
  ];
  const source = JSON.stringify({ type: 'Polygon', coordinates: [path] });
  const layer = featureRows(source, rows(await geojson(source)));
  expect(layer[0].status).toContain('经纬度越界');
  expect(validPosition(path[2])).toBe(false);
  expect(closedRing(path.slice(0, 3))).toBe(false);
  const result = projection(layer, 880, 450)!;
  expect(result.items[0].d).not.toMatch(/Z|NaN/);
  expect(result.items[0].d.match(/M/g)).toHaveLength(2);
});
it('keeps numbered markers off selected vertices and preserves a global view across batches', async () => {
  const source = JSON.stringify({
    type: 'GeometryCollection',
    geometries: [
      {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 0],
          ],
        ],
      },
      { type: 'MultiPoint', coordinates: Array.from({ length: batchSize }, (_, i) => [i / 100, i / 100]) },
    ],
  });
  const layer = featureRows(source, rows(await geojson(source)));
  const { items } = projection(layer, 1024, 520)!;
  expect(items[0].vertices).toHaveLength(3);
  expect(items[batchSize].id).toBe(batchSize);
  expect(layer[batchSize].number).toBe('51');
  const marker = markerPositions(items.slice(0, batchSize), 0, 1024, 520, 1).get(1)!;
  expect(marker).not.toEqual(items[0].vertices[0]);
  expect(items[1].anchor).toEqual(items[0].vertices[0]);
});
