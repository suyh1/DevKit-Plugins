import { parseColumns } from './columns';
import { parquetMetadata, parquetSchema, parquetReadObjects } from 'hyparquet';
import { compressors } from './parquet-codecs';
import { csv, register, type Opt, type FileReport } from '../../sdk/tool';

export type ParquetView = {
  total: number;
  offset: number;
  read: number;
  fields: { name: string; type: string; missing?: number }[];
  columns: string[];
  preview: string[][];
  nulls: string[];
};

export async function inspect(file: File, o: Opt): Promise<FileReport> {
  const bytes = await file.arrayBuffer();
  const meta = parquetMetadata(bytes),
    fields = parquetSchema(meta).children.map((n) => n.element),
    names = fields.map((f) => f.name);
  const selected = parseColumns(o.columns, names),
    available = new Set(names);
  if (!selected.length || selected.some((k) => !available.has(k)) || new Set(selected).size !== selected.length)
    throw Error('可选列：' + names.join('、'));
  const count = Number(meta.num_rows),
    start = Number(o.offset || 0),
    limit = Number(o.limit || Math.max(1, Math.floor(1_000_000 / selected.length)));
  if (!Number.isInteger(start) || start < 0 || start > count || !Number.isInteger(limit) || limit < 1)
    throw Error('请检查起始行和读取行数');
  const end = Math.min(start + limit, count);
  if ((end - start) * selected.length > 1_000_000)
    throw Error('所选数据超过 1,000,000 个单元格，请减少行数或列数');
  const data =
    end > start
      ? await parquetReadObjects({
          file: bytes,
          columns: selected,
          compressors,
          rowStart: start,
          rowEnd: end,
        })
      : [];
  const format = (v: unknown) =>
    typeof v === 'object' && v !== null
      ? JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? String(x) : x))
      : String(v ?? '');
  const nulls = new Map(selected.map((k) => [k, 0]));
  const lines = [csv([selected])];
  // An empty CSV cell can mean either NULL or an empty string. The mask is
  // confined to visible records. Null counts below always cover the full read.
  const preview: string[][] = [];
  const mask: string[] = [];
  let chars = lines[0].length;
  for (const row of data) {
    const values = selected.map((k) => {
      if (row[k] == null) nulls.set(k, nulls.get(k)! + 1);
      return format(row[k]);
    });
    const line = csv([values]);
    if (preview.length < 500) {
      preview.push(values);
      mask.push(selected.map((k) => (row[k] == null ? '1' : '0')).join(''));
    }
    if ((chars += line.length + 2) > 16_000_000) throw Error('导出超过 1600 万字符，请减少读取行数或列数。');
    lines.push(line);
  }
  return {
    columnNames: names,
    details: {
      total: count,
      offset: start,
      read: data.length,
      columns: selected,
      preview,
      nulls: mask,
      fields: fields.map((f) => ({ name: f.name, type: f.type ?? '结构', missing: nulls.get(f.name) })),
    } satisfies ParquetView,
    summary:
      count +
      ' 行 · ' +
      names.length +
      ' 列 · 当前导出 ' +
      data.length +
      ' 行 × ' +
      selected.length +
      ' 列，起始偏移 ' +
      start,
    rows: csv([
      ['字段', '物理类型', '选中列空值数'],
      ...fields.map((f) => [f.name, f.type ?? '结构', nulls.get(f.name) ?? '']),
    ]),
    data: lines.join('\r\n'),
    ext: 'csv',
  };
}
register(['parquet-view'], ({ file, options }) => inspect(file!, options));
