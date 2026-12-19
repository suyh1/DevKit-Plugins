import { expect, it, vi } from 'vitest';
import { inspect } from './tool';
import ExcelJS from 'exceljs';
it('只扫描一次列宽，并保留稀疏行和末列的空值', async () => {
  const book = new ExcelJS.Workbook(), sheet = book.addWorksheet('数据');
  sheet.getCell('A1').value = 1;
  sheet.getCell('H5000').value = { formula: 'A1+2', result: 3 };
  const file = new File([new Uint8Array(await book.xlsx.writeBuffer())], 'sparse.xlsx');
  const width = vi.spyOn(Object.getPrototypeOf(sheet), 'columnCount', 'get');
  try {
    const result = await inspect(file, {});
    expect(width).toHaveBeenCalledTimes(1);
    expect(result.data).toBe('1,,,,,,,\r\n' + ',,,,,,,\r\n'.repeat(4998) + ',,,,,,,3');
    expect(result.rows).toContain('H5000,A1+2,3');
  } finally {
    width.mockRestore();
  }
});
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
