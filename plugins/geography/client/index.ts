import { geoDefaults, validateGeoOptions } from '../geo-config';
import { mergeGeoOutput } from './results';
import GeoWorkbench from './GeoWorkbench';
import { PointChanges } from './PointChanges';
import MapPreview from './MapPreview';

export const tools = {
  'geo-coordinates': {
    Workbench: GeoWorkbench,
    defaults: geoDefaults,
    validate: validateGeoOptions,
    inputLimit: 300_000,
    mergeOutput: mergeGeoOutput,
    extra: {
      operation: 'inverse',
      sourceLabel: '起点（经度,纬度）',
      multiline: true,
      title: '两点测地线距离和初始方位',
      sample: '116.3913,39.9075',
      options: { target: '121.4737,31.2304' },
      labels: { target: '终点（经度,纬度）' },
      ext: 'csv',
    },
  },
  'coord-convert': { Report: PointChanges },
  'geojson-map': { Preview: MapPreview },
};
