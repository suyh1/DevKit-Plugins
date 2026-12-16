import Papa from 'papaparse';
import { register, type Opt } from '../../sdk/tool';
function key(s: string, o: Opt) {
  if (o.width !== 'no') s = s.replace(/[！-～　]/g, (c) => c.normalize('NFKC'));
  if (o.space !== 'no') s = s.trim().replace(/\s+/g, ' ');
  if (o.case !== 'no') s = s.toLowerCase();
  return s;
}
export function cluster(input: string, o: Opt) {
  if (input.length > 800000) throw Error('单表上限 80 万字符。');
  const table = Papa.parse<string[]>(input, { delimitersToGuess: [',', '\t'], skipEmptyLines: false });
  const { data, meta, errors } = table;
  if (![',', '\t'].includes(meta.delimiter) || errors.some((e) => e.code !== 'UndetectableDelimiter'))
    throw Error('请检查 CSV 引号、分隔符与表头。');
  const offset = o.header === 'no' ? 0 : 1;
  const name = o.column || '1';
  const col = /^\d+$/.test(name) ? Number(name) - 1 : offset ? data[0].indexOf(name) : -1;
  if (
    !data.length ||
    col < 0 ||
    col >= data[0].length ||
    (!/^\d+$/.test(name) && data[0].lastIndexOf(name) !== col)
  )
    throw Error('找不到唯一的目标列，请填写列号。');
  if (data.length > 40000 || data.length * data[0].length > 150000)
    throw Error('请缩小到 4 万行和 15 万单元格内。');
  const buckets = new Map<string, Map<string, number[]>>();
  for (let i = offset; i < data.length; i++) {
    const line = data[i];
    if (line.length === 1 && line[0] === '') continue;
    if (line.length !== data[0].length) throw Error('第 ' + (i + 1) + ' 条记录的列数与首行不同。');
    const raw = line[col],
      k = key(raw, o);
    if (!k || /^\d+$/.test(k.trim()) || /^0\d/.test(k.trim())) continue;
    const group = buckets.get(k) ?? new Map<string, number[]>();
    const list = group.get(raw) ?? [];
    list.push(i + 1);
    group.set(raw, list);
    buckets.set(k, group);
    if (buckets.size > 20000) throw Error('不同键超过 2 万，请先缩小候选范围。');
  }
  const groups = Array.from(buckets.values())
    .filter((g) => g.size > 1)
    .map((g) =>
      Array.from(g, ([value, rows]) => ({ value, rows })).sort((a, b) => b.rows.length - a.rows.length),
    );
  if (groups.length > 2000 || groups.some((g) => g.length > 300))
    throw Error('候选超过 2000 组或单组超过 300 项，请缩小范围。');
  const rules = ['width', 'space', 'case'].filter((k) => o[k] !== 'no');
  return {
    summary: data.length - offset + ' 条记录 · ' + groups.length + ' 组候选',
    message: '组内按次数排序，行号按记录计。导出时会转义表格公式。',
    noSave: true,
    data,
    delimiter: meta.delimiter,
    newline: meta.linebreak,
    col,
    groups,
    rules,
  };
}
register(['table-cluster'], ({ input, options }) => JSON.stringify(cluster(input, options)));
