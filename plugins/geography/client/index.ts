import { geoDefaults, validateGeoOptions } from '../geo-config';
import { mergeGeoOutput } from './results';
import GeoWorkbench from './GeoWorkbench';
import { CoordinateDocument } from './CoordinateDocument';
import { PointChanges } from './PointChanges';
import { MapDocument } from './MapDocument';
import MapPreview from './MapPreview';

export const tools = {
  'geo-coordinates': {
    directory: { section: 'coordinates', position: 10, purpose: '识别十进制度和度分秒' },
    Workbench: GeoWorkbench,
    inlineControls: true,
    defaults: geoDefaults,
    validate: validateGeoOptions,
    inputLimit: 300_000,
    mergeOutput: mergeGeoOutput,
  },
  'coord-convert': { directory: { section: 'coordinates', position: 20, purpose: '离线转换坐标系' }, Report: PointChanges, Document: CoordinateDocument },
  'geojson-map': { directory: { section: 'coordinates', position: 30, purpose: '在地图预览 GeoJSON 几何数据' }, Preview: MapPreview, Document: MapDocument },
};
