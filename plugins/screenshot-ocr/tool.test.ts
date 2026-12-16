import { originalBox, validateFile, validateSize } from './image';
import { expect, it } from 'vitest';
import { crop, fit, preparePixels } from './tool';
it('limits the recognition rectangle and does not silently clip invalid coordinates', () => {
  expect(crop(300, 200, '5,6,10,20')).toEqual({ x: 5, y: 6, w: 10, h: 20 });
  for (const v of ['-1,0,10,10', '0,0,0,1', '0,0,301,1', '0,,1,1']) expect(() => crop(300, 200, v)).toThrow();
  expect(() => crop(3000, 2000)).toThrow();
});

it('reduces large selections, distinguishes blanks and inverts only for dark backgrounds', () => {
  const area = crop(4000, 3000, '0,0,4000,3000', true);
  const { w, h } = fit(area.w, area.h);
  expect(w * h).toBeLessThanOrEqual(5000000);
  expect(w / h).toBeCloseTo(4 / 3, 2);
  expect(fit(22000, 1).w).toBe(8192);
  const pixels = new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255, 255]);
  expect(preparePixels(pixels, 'original')).toEqual({ blank: false, inverted: false });
  expect(preparePixels(pixels, 'auto')).toEqual({ blank: false, inverted: true });
  expect(pixels[0]).toBe(255);
  expect(preparePixels(pixels, 'auto').inverted).toBe(false);
  expect(preparePixels(new Uint8ClampedArray(32), 'auto').blank).toBe(true);
});

it('validates drop and clipboard images and maps uncertain words to the original crop', () => {
  for (const [size, type] of [
    [0, 'image/png'],
    [10_000_001, 'image/jpeg'],
    [1, 'text/plain'],
  ]) {
    expect(() => validateFile({ size, type } as File)).toThrow();
  }
  expect(() => validateSize({ width: 4000, height: 4001 })).toThrow();
  expect(
    originalBox(
      { x: 15, y: 10, w: 80, h: 20 },
      { x: 20, y: 40, w: 2000, h: 1000 },
      { x: 20, y: 40, w: 4000, h: 2000 },
    ),
  ).toEqual({ x: 50, y: 60, w: 160, h: 40 });
});
