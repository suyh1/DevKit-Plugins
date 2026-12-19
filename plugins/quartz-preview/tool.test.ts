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

it('matches the declared six- or seven-field form and explains the local weekday', () => {
  const args = { start:'2024-02-01', zone:'UTC', count:'1' };
  expect(() => preview('0 0 6 L * ? 2024', {...args,form:'six'})).toThrow('六段');
  expect(() => preview('0 0 6 L * ?', {...args,form:'seven'})).toThrow('年份');
  const result = preview('0 0 6 ? * MON#2 2024',{...args,form:'seven'});
  expect(result.rows[0][3]).toContain('第 2 个周一');
  expect(result.fields[6]).toEqual(['年','2024']);
});
it('skips excluded years without losing leap days at the eight-year boundary',()=>{
 expect(run('0 0 0 29 FEB ? 2032','2024-03-01')).toBe('2032-02-29 00:00:00');
 expect(run('0 0 0 1 JAN ? 2199')).toBeUndefined();
});
