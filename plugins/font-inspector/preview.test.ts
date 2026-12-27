import { expect, it } from 'vitest';
import { sampleRuns, scale } from './preview';

it('marks only probable fallback characters outside known Unicode ranges', () => {
  expect(sampleRuns('DevKit 中文 123', [[32, 127]]).runs).toEqual([
    { text: 'DevKit ', fallback: false },
    { text: '中文', fallback: true },
    { text: ' 123', fallback: false },
  ]);
  expect(
    sampleRuns('A\u0301 \u200d😀', [
      [65, 65],
      [0x1f600, 0x1f600],
    ]).runs,
  ).toHaveLength(1);
  expect(sampleRuns('中').runs[0].fallback).toBe(false);
});

it('limits only the preview to 256 Unicode code points', () => {
  const text = '开'.repeat(255) + '😀';
  expect(sampleRuns(text)).toMatchObject({ count: 256, limited: false });
  const long = sampleRuns(text + '尾');
  expect(long.count).toBe(256);
  expect(long.limited).toBe(true);
  expect(long.runs[0].text).toBe(text);
  expect(sampleRuns('😀'.repeat(257)).runs[0].text).toBe('😀'.repeat(256));
});

it('retains both ends of the size ladder even on compact displays', () => {
  for (const [size, values] of Object.entries(scale)) {
    expect(values).toHaveLength(+size);
    expect([values[0], values.at(-1)]).toEqual([14, 62]);
  }
});
