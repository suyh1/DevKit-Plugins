import geo from 'geographiclib-geodesic';
import { register, csv, type Opt } from '../../sdk/tool';
import { geographyTransform, parseCoordinatePair } from './geography';
import { coordConvert } from './coordinates';
import { geojson } from './geojson';
export { shapes } from './geojson';
export { coordinateCells, coordinateInput, coordinatesText, decimalText, dmsText, splitCoordinatePair } from './geography';

export async function inverseDistance(input: string, o: Opt) {
  const a = parseCoordinatePair(input),
    b = parseCoordinatePair(o.target);
  const inverse = geo.Geodesic.WGS84.Inverse(+a.lat, +a.lon, +b.lat, +b.lon);
  if (!Number.isFinite(inverse.s12)) throw Error('无效经纬度');
  return csv([
    ['距离（米）', '距离（公里）', '初始方位（度）'],
    [
      inverse.s12!.toFixed(3),
      (inverse.s12! / 1000).toFixed(6),
      inverse.s12 ? ((inverse.azi1! + 360) % 360).toFixed(6) : '重合点，无方位',
    ],
  ]);
}
register(['geo-coordinates','coord-convert','geojson-map'], ({id,input,options,operation}) => {
  if (id === 'coord-convert') return coordConvert(input, options);
  if (id === 'geojson-map') return geojson(input);
  return operation === 'inverse' ? inverseDistance(input,options) : geographyTransform(input,options);
});
