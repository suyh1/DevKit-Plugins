import ExcelJS from 'exceljs';
import { csv, register, type Opt, type FileReport } from '../../sdk/tool';
export type ArchiveEntry = { name: string; size: number; packed: number; crc: number };
export function archiveEntries(bytes: ArrayBuffer) {
  const v = new DataView(bytes),
    data = new Uint8Array(bytes),
    entries: ArchiveEntry[] = [];
  let e = bytes.byteLength - 22;
  for (; e >= Math.max(0, bytes.byteLength - 65557); e--)
    if (v.getUint32(e, true) === 0x06054b50 && e + 22 + v.getUint16(e + 20, true) === bytes.byteLength) break;
  if (e < 0 || e < bytes.byteLength - 65557 || v.getUint32(e, true) !== 0x06054b50)
    throw Error('没有有效的 ZIP 中央目录');
  const count = v.getUint16(e + 10, true);
  if (count === 65535 || v.getUint16(e + 4, true) !== 0) throw Error('暂不支持 ZIP64 或分卷归档');
  let at = v.getUint32(e + 16, true);
  for (let i = 0; i < count; i++) {
    if (at + 46 > e || v.getUint32(at, true) !== 0x02014b50) throw Error('中央目录损坏');
    const len = v.getUint16(at + 28, true),
      extra = v.getUint16(at + 30, true),
      comment = v.getUint16(at + 32, true),
      end = at + 46 + len;
    if (end + extra + comment > e) throw Error('目录项超出文件范围');
    const name = new TextDecoder().decode(data.subarray(at + 46, end));
    if (!name.endsWith('/'))
      entries.push({
        name,
        crc: v.getUint32(at + 16, true),
        packed: v.getUint32(at + 20, true),
        size: v.getUint32(at + 24, true),
      });
    at = end + extra + comment;
  }
  return entries;
}

export async function inspect(file: File, o: Opt): Promise<FileReport> {
  const bytes = await file.arrayBuffer();
  const entries = archiveEntries(bytes);
  if (entries.reduce((n, e) => n + e.size, 0) > 160_000_000) throw Error('工作簿展开后过大');
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes);
  const sheet = book.getWorksheet(o.sheet) || book.worksheets[0];
  if (!sheet) throw Error('工作簿中没有工作表');
  const data: unknown[][] = [],
    rows: unknown[][] = [['单元格', '公式', '缓存结果']],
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
  if (sheet.rowCount * Math.max(sheet.columnCount, 1) > 1_000_000)
    throw Error('工作表超过 1,000,000 个单元格');
  for (let i = 1; i <= sheet.rowCount; i++) {
    const row = sheet.getRow(i),
      cells: unknown[] = [];
    for (let j = 1; j <= sheet.columnCount; j++) {
      const cell = row.getCell(j);
      cells.push(value(cell.formula ? cell.result : cell.value));
      if (cell.formula) rows.push([cell.address, cell.formula, value(cell.result)]);
    }
    data.push(cells);
  }
  return {
    summary:
      book.worksheets.map((s) => s.name + ' (' + s.state + ')').join('、') +
      '\n合并区域：' +
      (sheet.model.merges.join(', ') || '无'),
    choices: book.worksheets.map((s) => s.name),
    rows: csv(rows),
    data: csv(data),
    ext: 'csv',
  };
}
register(['excel-inspect'], ({ file, options }) => inspect(file!, options));
