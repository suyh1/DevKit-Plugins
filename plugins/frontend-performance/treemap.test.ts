import { expect, it } from 'vitest';
import { treemap } from './treemap';

it('uses current bytes for areas, even for a balanced net change and removed files', () => {
  const list = [240, 210, 180, 140, 120, 110, 95, 83, 64, 50, 40, 28, 0].map((after, i) => {
    const delta = i % 2 === 0 && i < 12 ? -10 : i < 12 ? 10 : 0;
    return { name: String(i), before: after - delta, after, delta };
  });
  const rects = treemap(list, 920, 540);
  const areas = rects.map((r) => r.w * r.h);
  expect(rects).toHaveLength(12);
  expect(areas[0] / areas[11]).toBeCloseTo(60 / 7, 10);
  expect(areas.reduce((a, b) => a + b, 0)).toBeCloseTo(920 * 540, 8);
  for (const a of rects)
    for (const b of rects)
      if (a !== b) {
        const overlap = (x: number, u: number, y: number, v: number) => Math.min(x + u, y + v) - Math.max(x, y);
        expect(Math.min(overlap(a.x, a.w, b.x, b.w), overlap(a.y, a.h, b.y, b.h))).toBeLessThan(1e-8);
      }
  expect(treemap([], 920, 540)).toEqual([]);
});
