import { crop, screenshotName, originalBox, validateFile, validateSize } from './image';
import { expect, it } from 'vitest';
import { decode, readingOrder, textBoxes, lineBounds } from './layout';
import { fit, preparePixels } from './tool';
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

it('maps text regions back to the crop, clipping padding and ignoring detection noise', () => {
  const map = new Float32Array(32 * 16);
  for (let y = 0; y < 4; y++) map.fill(0.95, y * 32, y * 32 + 12);
  map[17] = 1;
  for (let y = 8; y < 12; y++) map.fill(0.4, y * 32, y * 32 + 12);
  expect(textBoxes(map, 32, 16, 2, { x: 0, y: 0, w: 7, h: 8 })).toEqual([{ x: 0, y: 0, w: 7, h: 4 }]);
});

it('keeps adjacent fields on the same row and prevents duplicate letters at overlapping edges', () => {
  const rows = readingOrder([
    { x: 8, y: 47, w: 156, h: 19 },
    { x: 75, y: 18, w: 54, h: 17 },
    { x: 8, y: 19, w: 74, h: 17 },
  ]);
  expect(rows).toEqual([
    [
      { x: 8, y: 19, w: 70, h: 17 },
      { x: 78, y: 18, w: 51, h: 17 },
    ],
    [{ x: 8, y: 47, w: 156, h: 19 }],
  ]);
});

it('decodes CTC blanks, repeated digits, spaces and Chinese without counting padding', () => {
  const dictionary = ['', '单', '0', ' '];
  const scores = new Float32Array(
    [1, 1, 3, 2, 0, 2, 0].flatMap((token) => dictionary.map((_, i) => (i === token ? 0.75 : 0))),
  );
  expect(decode(scores, 4, dictionary)).toEqual({ text: '单 00', sum: 3, count: 4 });
  expect(() => decode(scores, 5, dictionary)).toThrow(/字典/);
});

it('names screenshots using the local calendar and a filesystem-safe time', () => {
  expect(screenshotName(new Date(2026, 0, 2, 3, 4, 5))).toBe('截图-20260102-030405.png');
});

it('maps a multi-column line into the selected area of a scaled screenshot',()=>{
 const box=lineBounds([{x:14,y:32,w:55,h:20},{x:108,y:30,w:42,h:18}]);
 expect(box).toEqual({x:14,y:30,w:136,h:22});
 expect(originalBox(box,{x:300,y:100,w:180,h:90},{x:300,y:100,w:360,h:180})).toEqual({x:328,y:160,w:272,h:44});
});
