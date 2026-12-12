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
