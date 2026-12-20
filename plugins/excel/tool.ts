import ExcelJS from 'exceljs';
import { csv, register, type Opt, type FileReport } from '../../sdk/tool';
import {archiveEntries} from './archive';
import {compareExcel} from './compare';
export {archiveEntries} from './archive';
export async function inspect(file: File, o: Opt): Promise<FileReport> {
  const bytes = await file.arrayBuffer();
  const entries = archiveEntries(bytes);
  if (entries.reduce((n, e) => n + e.size, 0) > 160_000_000) throw Error('工作簿展开后过大');
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes);
  const sheet = book.getWorksheet(o.sheet) || book.worksheets[0];
  if (!sheet) throw Error('工作簿中没有工作表');
  const data: string[] = [],
    rows = [csv([['单元格', '公式', '缓存结果']])],
    value = (v: unknown): unknown =>
      v instanceof Date
        ? v.toISOString()
        : v && typeof v === 'object'
          ? 'richText' in v
            ? (v.richText as { text: string }[]).map((t) => t.text).join('')
            : 'text' in v
              ? v.text
              : 'error' in v
                ? v.error
                : JSON.stringify(v)
          : v;
  // ExcelJS scans the rows on every columnCount access.
  const height = sheet.rowCount, width = sheet.columnCount;
  if (height * Math.max(width, 1) > 1_000_000)
    throw Error('工作表超过 1,000,000 个单元格');
  const blank = ','.repeat(Math.max(0,width-1));
  for (let i = 1; i <= height; i++) {
    const row = sheet.findRow(i);
    if (!row) { data.push(blank); continue; }
    const cells: unknown[] = [];
    for (let j = 1; j <= width; j++) {
      const cell = row?.findCell(j);
      if (!cell) { cells.push(''); continue; }
      const formula = cell.formula;
      const result = formula ? cell.result : cell.value;
      const formatted = value(result);
      cells.push(formatted);
      if (formula) rows.push(csv([[cell.address, formula, result == null ? '未保存结果' : formatted]]));
    }
    data.push(csv([cells]));
  }
  return {
    summary:
      book.worksheets.map((s) => s.name + ' (' + s.state + ')').join('、') +
      '\n合并区域：' +
      // ExcelJS builds a second model of every cell when reading sheet.model.
      (sheet.hasMerges ? sheet.model.merges.join(', ') : '无'),
    choices: book.worksheets.map((s) => s.name),
    rows: rows.join('\r\n'),
    data: data.join('\r\n'),
    ext: 'csv',
  };
}
register(['excel-inspect','excel-compare'], ({ id, file, right, options }) => id==='excel-compare'?compareExcel(file!,right,options):inspect(file!,options));
