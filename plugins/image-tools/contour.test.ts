import { expect, it } from 'vitest';
import { traceDifference } from './contour';

it.each([1, 2, 4, 10])('extracts only changed edges across %i-row strips', (strip) => {
  const pixels = ['RRRRRRR', 'RRRRRRR', 'RRRRRRR', 'RRR.RRR', '..Y....'];
  const expected = ['RRRRRRR', 'R.....R', 'R..R..R', 'RRR.RRR', '.......'];
  const width = pixels[0].length;
  const source = new Uint8ClampedArray(pixels.length * width * 4);
  for (const [i, mark] of [...pixels.join('')].entries()) {
    source.set(mark === 'R' ? [255, 0, 0, 255] : mark === 'Y' ? [255, 255, 0, 255] : [201, 201, 201, 255], 4 * i);
  }
  const context = {
    getImageData(_x: number, y: number, w: number, h: number) {
      return { data: source.slice(y * w * 4, (y + h) * w * 4) } as ImageData;
    },
    putImageData({ data }: ImageData, _x: number, y: number, _left = 0, _top = 0, w = width, h = 1) {
      source.set(data.subarray(0, h * w * 4), y * w * 4);
    },
  };
  traceDifference(context, width, pixels.length, strip);
  expect([...source.filter((_, i) => i % 4 === 3)].map((alpha) => (alpha ? 'R' : '.')).join('')).toBe(
    expected.join(''),
  );
});
