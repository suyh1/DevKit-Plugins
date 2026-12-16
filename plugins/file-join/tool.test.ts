import { it, expect } from 'vitest';
import { parquetWriteBuffer } from 'hyparquet-writer';
import { checkSize, key, parquetTable, aggregation, filterClause, keyExpression } from './tool';
it('only accepts schema fields and exact row bounds', () => {
  expect(() => key(['id'], 'file.csv')).toThrow();
  expect(key(['a"b'], 'a"b')).toBe('"a""b"');
  expect(() => checkSize(20001n, 1)).toThrow();
  expect(() => checkSize(20000n, 9)).toThrow();
});
it('decodes local Parquet data preserving key text and nulls without an extension', async () => {
  const sample = parquetWriteBuffer({
    columnData: [
      { name: 'id', data: ['001', '001', '1'] },
      { name: 'amount', type: 'INT32', data: [10, 20, null] },
    ],
  });
  const converted = await parquetTable(sample);
  expect(new TextDecoder().decode(converted.bytes)).toEqual('id,amount\r\n001,10\r\n001,20\r\n1,');
});

it('uses bound filters, quoted column references and allowlisted metrics', () => {
  const value = "' OR 1=1 --";
  const { sql, param } = filterClause(['id', 'x"x'], 'l."id"', {
    filterKey: 'x"x',
    filterMode: 'contains',
    value,
  });
  expect(sql).toBe(' WHERE contains(CAST(l."x""x" AS VARCHAR), ?)');
  expect(param).toBe(value);
  expect(() => filterClause(['id'], 'l."id"', { filterKey: 'id; other', value })).toThrow(/列名/);
  expect(() => keyExpression('x', 'ANY()')).toThrow();
  expect(keyExpression('x', 'integer')).toBe('CAST(x AS BIGINT)');
  expect(() => filterClause(['id'], 'l."id"', { keyType: 'integer', value: '1.1' })).toThrow(/整数/);
  expect(aggregation('sum', ['id', 'amount'], 'amount')).toContain('DECIMAL(38,12)');
  expect(() => aggregation('avg', ['amount'], 'amount')).toThrow();
  expect(() => aggregation('min', ['amount'], 'COUNT(*)')).toThrow();
});
