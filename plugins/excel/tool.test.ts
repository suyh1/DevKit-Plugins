import { expect, it } from 'vitest';
import { inspect } from './tool';
import ExcelJS from 'exceljs';
  it('导入隐藏工作表、公式缓存及合并区域', async () => {
    const book = new ExcelJS.Workbook(),
      s = book.addWorksheet('金额');
    s.getCell('A1').value = { formula: '1+2', result: 3 };
    s.mergeCells('A2:B2');
    book.addWorksheet('隐藏').state = 'hidden';
    const file = new File([new Uint8Array(await book.xlsx.writeBuffer())], 'a.xlsx'),
      r = await inspect(file, {});
    expect(r.summary).toMatch(/hidden[\s\S]*A2:B2/);
    expect(r.rows).toContain('A1,1+2,3');
    expect(r.data).toMatch(/^3,/);
  });
