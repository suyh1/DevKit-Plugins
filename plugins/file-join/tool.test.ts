import { it, expect } from 'vitest';
import { parquetWriteBuffer } from 'hyparquet-writer';
import { checkSize, key, parquetTable } from './tool';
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
