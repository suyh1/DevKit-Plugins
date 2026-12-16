import { it, expect } from 'vitest';
import { preview } from './tool';
function run(expr: string, start = '2024-02-01', zone = 'UTC') {
  return preview(expr, { start, zone, count: '1' }).rows[0]?.[0];
}
it('covers weekday adjustments, February, weekday ordinals and year constraints', () => {
  expect(run('0 0 6 L * ?')).toBe('2024-02-29 06:00:00');
  expect(run('0 0 6 1W JUN ? 2024')).toBe('2024-06-03 06:00:00');
  expect(run('0 0 6 ? * FRIL')).toBe('2024-02-23 06:00:00');
  expect(run('0 0 6 ? * FRI#2')).toBe('2024-02-09 06:00:00');
  expect(run('0 0 0 31 FEB ?')).toBeUndefined();
  expect(() => run('0 0 0 * * *')).toThrow();
  expect(() => run('* * * * *')).toThrow();
});
it('skips a missing civil time and chooses the later offset for a repeated hour', () => {
  const zone = 'America/New_York';
  expect(run('0 30 2 * * ?', '2024-03-10', zone)).toBe('2024-03-11 02:30:00');
  expect(preview('0 30 1 * * ?', { start: '2024-11-03', zone, count: '1' }).rows[0][1]).toBe('-05:00');
});
