import { expect, it } from 'vitest';
import { compare } from './tool';
it('folds across chunks while retaining distinct codes, redacts both summaries and keys', () => {
  const event = 'ERROR requestId=a OrderException 401 token=SAMPLE\n    at app.start(At:10)';
  const a = 'x\n'.repeat(8175) + event;
  const b = [event, event.replace('=a', '=b'), event.replace('401', '403')].join('\n');
  const v = compare(a, b, { request: 'yes' });
  expect(v.rows).toHaveLength(2);
  expect(v.rows.map((r) => r[2]).sort()).toEqual([1, 2]);
  expect(JSON.stringify(v)).not.toContain('SAMPLE');
  expect(compare(a, b, {}).rows).toHaveLength(3);
});

it('reports sample counts per change category without inferring performance',()=>{
  const report=compare('ERROR a\nERROR b\nERROR c\nERROR c\nERROR d','ERROR a\nERROR c\nERROR d\nERROR d\nERROR e',{});
  expect(report.counts).toEqual({'新增':1,'增加':1,'减少':1,'消失':1,'不变':1});
  expect(report.rows.find(row=>row[4]==='ERROR d')?.slice(1,4)).toEqual([1,2,1]);
  expect(report.message).toContain('无时间基准');
});
