import { it, expect } from 'vitest';
import { query } from './tool';
it('filters projects and sorts without losing identifiers', () => {
  const input = '[{"x":3,"id":"9007199254740993"},{"x":1,"id":"1"}]';
  expect(JSON.parse(query(input, 'sort_by(@,&x)[].id').export)).toEqual(['1', '9007199254740993']);
  expect(query(input, '[?x > `9`]').summary).toContain('0 条');
  expect(query(input, '[0].bad').summary).toContain('null');
  expect(() => query(input, '[?x')).toThrow(/列/);
  expect(() => query('[9007199254740993]', '@')).toThrow(/精度/);
  expect(() => query('[0.00000000000000000001,1e-800]', '@')).toThrow(/精度/);
  expect(() => query(input, 'sort_by(@,&bad)')).toThrow(/执行失败/);
});

it('rejects unsafe numeric conversions and sums inside query results', () => {
  expect(() => query('"9007199254740993"', 'to_number(@)')).toThrow('精度');
  expect(() => query('[9007199254740991,2]', '{total:sum(@)}')).toThrow('精度');
  expect(query('[9007199254740990,1]', 'sum(@)').export).toBe('9007199254740991');
});
