import { it, expect } from 'vitest';
import { preview } from './tool';
it('blocks reserved names, collisions and Unicode normalization equivalents', () => {
  expect(preview('x.txt', { find: 'x', replace: 'COM1' }).rows[0][2]).toContain('保留名');
  expect(preview('é\ne\u0301', { start: '1' }).rows[0][2]).toContain('原名冲突');
  expect(preview('X.png\nY.png', { find: 'X', replace: 'y' }).rows[0][2]).toBe('目标重名');
  expect(preview('a.b.c', { start: '0' }).rows[0][1]).toBe('a.b-000.c');
});
