import { parquetMetadata, parquetSchema, parquetReadObjects } from 'hyparquet';
import { compressors } from './parquet-codecs';
import { csv, register, type Opt, type FileReport } from '../../sdk/tool';

export async function inspect(file: File, o: Opt): Promise<FileReport> {
  const bytes = await file.arrayBuffer();
  const meta = parquetMetadata(bytes),
    fields = parquetSchema(meta).children.map((n) => n.element),
    names = fields.map((f) => f.name);
  const selected = o.columns?.trim() ? o.columns.split(',').map((k) => k.trim()) : names;
  if (!selected.length || selected.some((k) => !names.includes(k)))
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
  return {
    columnNames: names,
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
      ...fields.map((f) => [
        f.name,
        f.type ?? '结构',
        selected.includes(f.name) ? data.filter((r) => r[f.name] == null).length : '',
      ]),
    ]),
    data: csv([selected, ...data.map((r) => selected.map((k) => format(r[k])))]),
    ext: 'csv',
  };
}
register(['parquet-view'], ({ file, options }) => inspect(file!, options));
