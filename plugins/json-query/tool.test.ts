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

it('checks decimal round trips for exponents, expression literals and to_number without rejecting ordinary decimals', () => {
  for (const literal of [
    '99999999999999999e-2',
    '1.1e-323',
    '-1.0000000000000001',
    '0.10000000000000001',
    '1e-331',
  ]) {
    expect(() => query(literal, '@')).toThrow('精度');
    expect(() => query('[]', '\x60' + literal + '\x60')).toThrow('精度');
    expect(() => query(JSON.stringify(literal), 'to_number(@)')).toThrow('精度');
    expect(query(JSON.stringify(literal), '@').export).toBe(JSON.stringify(literal));
  }
  for (const value of [
    '-0.125',
    '1.23000e-2',
    '1.00e+4',
    '0.000001',
    '5e-324',
    '0.1234567890123456',
    '0.1',
    '0.000e+33',
  ]) {
    expect(query(value, '@').export).toBe(JSON.stringify(Number(value)));
    expect(query(JSON.stringify(value), 'to_number(@)').export).toBe(JSON.stringify(Number(value)));
  }
  const list = '[{"id":"99999999999999999e-2","price":"2.03"},{"price":"001"}]';
  expect(JSON.parse(query(list, '[*].[to_number(price),id]').export)).toEqual([
    [2.03, '99999999999999999e-2'],
    [null, null],
  ]);
  expect(() => query('{"label":"do-not-echo","price":1.1e-323}', 'price')).toThrow(/^数字精度[^a-z]+$/);
});

it('links the original object, not a coincidentally equal string, after projection and sorting', () => {
  const input =
    '{\n "items": [\n  {"id":"001","price":7},\n  {"id":"001","price":168},\n  {"id":"002","price":117}\n ]\n}';
  const match = query(input, 'items[?price > `100`].id');
  expect(match.origins).toEqual([
    { path: 'items[1].id', line: 4, detail: 'price = 168' },
    { path: 'items[2].id', line: 5, detail: 'price = 117' },
  ]);
  expect(query(input, 'sort_by(items,&price)[].id').origins?.map((x) => x.line)).toEqual([3, 5, 4]);
  expect(query(input, 'items[?price > `100`].id | [0]').origins?.[0].line).toBe(4);
  expect(query(input, 'items[2].id').origins?.[0].path).toBe('items[2].id');
  expect(query(input, 'length(items)').origins).toBeUndefined();
  expect(query('{\n "i\\u0064":"001"\n}', 'id').origins?.[0].line).toBe(2);
  expect(query('{"id":"001",\n "id":"002"}', 'id').origins?.[0].line).toBe(2);
});
