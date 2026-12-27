import { expect, it } from 'vitest';
import { duration, mergeKeys, csvRows } from './db-display';
it('distinguishes expired keys from persistent keys and shows useful units', () => {
  expect([60, 7199, 7200, 93600, -1, -2].map(duration)).toEqual([
    '1 分',
    '1 小时 59 分',
    '2 小时',
    '1 天 2 小时',
    '永不过期',
    '已失效',
  ]);
});
it('updating an earlier key during continuation preserves its position', () => {
  const key = (name: string, ttl = 30) => ({ key: name, ttl, type: 'string' });
  const before = [key('one'), key('two')];
  expect(mergeKeys(before, [key('one', 15), key('three')])).toEqual([key('one', 15), key('two'), key('three')]);
  expect(before[0].ttl).toBe(30);
});
it('exports all complete returned rows and retains the existing formula guard', () => {
  expect(
    csvRows(
      ['@title', 'profit'],
      [
        [' =value', '-1.15'],
        ['+a', '+5'],
      ],
    ),
  ).toEqual([
    ["'@title", 'profit'],
    ["' =value", '-1.15'],
    ["'+a", '+5'],
  ]);
});
