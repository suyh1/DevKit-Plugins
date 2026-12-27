import { register, type Opt } from '../../sdk/tool';
import { geographyTransform, measurePair, distanceCsv } from './geography';
import { coordConvert } from './coordinates';
import { geojson } from './geojson';
export { shapes } from './geojson';
export { coordinateCells, coordinateInput, coordinatesText, decimalText, dmsText, splitCoordinatePair } from './geography';

export async function inverseDistance(input: string, o: Opt) {
  return distanceCsv(measurePair(input, o.target));
}
register(['geo-coordinates','coord-convert','geojson-map'], ({id,input,options,operation}) => {
  if (id === 'coord-convert') return coordConvert(input, options);
  if (id === 'geojson-map') return geojson(input);
  return operation === 'inverse' ? inverseDistance(input,options) : geographyTransform(input,options);
});
