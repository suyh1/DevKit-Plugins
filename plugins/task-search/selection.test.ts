import { expect, it } from 'vitest';
import { createSelector } from './selection';

it('requires a matching subject, minimum score and separation from the runner-up', () => {
  const select = createSelector([{ id: 'color-picker', authored: true }, { id: 'external', authored: false }],
    [['从图片里取颜色'], ['整理会议记录', '分组会议笔记']]);
  expect(select('这个像素有点特别', [0.86, 0.22])).toBe(0);
  expect(select('这个设备是什么型号', [0.86, 0.22])).toBe(-1);
  expect(select('这个像素有点特别', [0.86, 0.85])).toBe(-1);
  expect(select('按日期整理我的会议', [0.22, 0.8])).toBe(1);
  expect(select('按日期整理我的会议', [0.22, 0.71])).toBe(-1);
  expect(select('按日期整理我的会议', [0.22, NaN])).toBe(-1);
  expect(select('按日期整理我的会议', [0.22])).toBe(-1);
});
