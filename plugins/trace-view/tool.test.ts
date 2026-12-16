import { expect, it } from 'vitest';
import { traces } from './tool';
it('uses the union of child intervals and isolates invalid references and duplicates', () => {
  const span = (spanID, startTime, duration, p = '') => ({
    spanID,
    startTime,
    duration,
    references: p ? [{ refType: 'CHILD_OF', spanID: p }] : [],
    tags: [{ key: 'token', value: 'sensitive' }],
  });
  const t = traces(
    JSON.stringify({
      data: [
        {
          traceID: 'a',
          spans: [
            span('a', 0, 20),
            span('b', 1, 10, 'a'),
            span('c', 5, 10, 'a'),
            span('c', 5, 10),
            span('d', 8, 4, 'x'),
            span('z', 9, 1, 'z'),
          ],
        },
      ],
    }),
  );
  expect(t.timelines[0].spans[0].self).toBe(6);
  expect(t.timelines[0].spans[3].self).toBeNull();
  expect(JSON.stringify(t)).toContain('循环引用');
  expect(JSON.stringify(t)).not.toContain('sensitive');
  expect(() => traces('{"data":[]}')).toThrow();
});
