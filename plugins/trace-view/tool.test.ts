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

it('separates descendants from a parent cycle and explains missing data', () => {
  const spans = ['leaf','first','second'].map((spanID,i)=>({
    spanID,startTime:i,duration:3,references:[{refType:'CHILD_OF',spanID:i===1?'second':'first'}],
  }));
  const timeline=traces(JSON.stringify({data:[{traceID:'t',spans}]})).timelines[0];
  expect(timeline.spans[0].issues).toContain('父链含循环');
  expect(timeline.spans[1].issues).toContain('循环引用');
  expect(timeline.spans[0].issues).toContain('时钟异常');
  expect(() => traces('')).toThrow('有效内容');
  expect(() => traces('not-json')).toThrow('JSON 格式');
});

it('does not report self time for later descendants of an already visited cycle', () => {
  for (const order of [['a', 'b', 'd', 'e'], ['e', 'd', 'a', 'b']]) {
    const spans = order.map(spanID => ({
      spanID, startTime: 0, duration: 6,
      references: [{ refType: 'CHILD_OF', spanID: spanID === 'a' ? 'b' : spanID === 'e' ? 'd' : 'a' }],
    }));
    const timeline = traces(JSON.stringify({ data: [{ traceID: 't', spans }] })).timelines[0];
    for (const span of timeline.spans) {
      expect(span.issues).toContain(['d', 'e'].includes(span.id) ? '父链含循环' : '循环引用');
      expect(span.self).toBeNull();
    }
  }
});
