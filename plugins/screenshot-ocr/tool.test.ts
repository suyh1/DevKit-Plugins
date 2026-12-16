import { expect, it } from 'vitest';
import { crop } from './tool';
it('limits the recognition rectangle and does not silently clip invalid coordinates', () => {
  expect(crop(300, 200, '5,6,10,20')).toEqual({ x: 5, y: 6, w: 10, h: 20 });
  for (const v of ['-1,0,10,10', '0,0,0,1', '0,0,301,1', '0,,1,1']) expect(() => crop(300, 200, v)).toThrow();
  expect(() => crop(3000, 2000)).toThrow();
});
