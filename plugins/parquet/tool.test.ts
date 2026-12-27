import { encodeColumns } from './columns';
import { expect, it } from 'vitest';
import { inspect } from './tool';
import { parquetWriteBuffer } from 'hyparquet-writer';
it('读取 Parquet 选列、类型和空值数', async () => {
  const file = new File(
    [
      parquetWriteBuffer({
        columnData: [
          { name: 'id', data: ['001', '002'] },
          { name: 'amount', type: 'INT32', data: [null, 4] },
        ],
      }),
    ],
    'a.parquet',
  );
  const r = await inspect(file, { columns: 'amount' });
  expect(r.data).toBe('amount\r\n\r\n4');
  expect(r.rows).toContain('amount,INT32,1');
});
it('round trips a column containing a comma', async () => {
  const file = new File(
    [
      parquetWriteBuffer({
        columnData: [
          { name: 'a,b', data: ['x', 'y'] },
          { name: 'other', data: ['z', 'q'] },
        ],
      }),
    ],
    'input.parquet',
  );
  const r = await inspect(file, { columns: encodeColumns(['a,b']) });
  expect(r.data).toBe('"a,b"\r\nx\r\ny');
});

it('distinguishes the read count, preview limit, null cells and empty strings', async () => {
  const all = Array.from({ length: 550 }, (_, i) => i);
  const file = new File(
    [
      parquetWriteBuffer({
        columnData: [
          { name: 'id', type: 'INT32', data: all },
          { name: 'city', data: all.map((i) => (i ? '杭州' : '')) },
          { name: 'amount', type: 'INT32', data: all.map((i) => (i % 4 === 0 ? null : i)) },
        ],
      }),
    ],
    'rates.parquet',
  );
  const short = await inspect(file, { limit: '4' });
  expect(short.details).toMatchObject({ read: 4, total: 550, nulls: ['001', '000', '000', '000'] });
  expect(short.rows).toContain('amount,INT32,1');
  const long = await inspect(file, { limit: '550' });
  expect(long.rows).toContain('amount,INT32,138');
  expect(long.data?.split('\r\n')).toHaveLength(551);
  expect(long.details).toMatchObject({ read: 550, preview: expect.any(Array) });
  expect((long.details as { preview: string[][] }).preview).toHaveLength(500);
  const some = await inspect(file, { limit: '7', offset: '548', columns: 'id,amount' });
  expect(some.details).toMatchObject({
    read: 2,
    offset: 548,
    preview: [
      ['548', ''],
      ['549', '549'],
    ],
  });
  expect(some.data).toBe('id,amount\r\n548,\r\n549,549');
  await expect(inspect(file, { offset: '551' })).rejects.toThrow('起始行');
});
