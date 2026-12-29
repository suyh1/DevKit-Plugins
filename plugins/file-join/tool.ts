import { AsyncDuckDB, VoidLogger } from '@duckdb/duckdb-wasm';
import { register, csv, type Opt } from '../../sdk/tool';
import { parquetMetadata, parquetSchema, parquetReadObjects } from 'hyparquet';
import { decompress } from 'fzstd';
import { decompressBrotli } from 'hyparquet-compressors/src/brotli.js';
import { decompressLz4, decompressLz4Raw } from 'hyparquet-compressors/src/lz4.js';
import { gunzip } from 'hyparquet-compressors/src/gzip.js';

// DuckDB-Wasm would fetch its Parquet extension. Decode the selected buffer in
// the same worker, then give DuckDB only a CSV held in its virtual filesystem.
export async function parquetTable(buf: ArrayBuffer) {
  const md = parquetMetadata(buf),
    fields = parquetSchema(md).children.map((x) => x.element);
  if (
    !fields.length ||
    fields.length > 100 ||
    Number(md.num_rows) * fields.length > 250000 ||
    md.row_groups.reduce((sum, g) => sum + Number(g.total_byte_size), 0) > 20000000
  )
    throw Error('Parquet 输入超过 25 万单元格或解压预算。');
  const cols = fields.map((f) => f.name);
  if (
    new Set(cols).size !== cols.length ||
    fields.some((f) => !f.type || !f.name || f.name === '__proto__' || f.name.length > 120)
  )
    throw Error('仅支持列名唯一的普通标量 Parquet 表。');
  const data = await parquetReadObjects({
    file: buf,
    columns: cols,
    compressors: {
      GZIP: (v, size) => gunzip(v, new Uint8Array(size)),
      ZSTD: (v) => decompress(v),
      BROTLI: decompressBrotli,
      LZ4: decompressLz4,
      LZ4_RAW: decompressLz4Raw,
    },
  });
  let size = 0;
  const values = data.map((row) =>
    cols.map((k) => {
      const v = row[k];
      if (v != null && typeof v === 'object' && !(v instanceof Date)) throw Error('暂不支持二进制或嵌套列。');
      const value = v instanceof Date ? v.toISOString() : String(v ?? '');
      size += value.length;
      if (size > 8000000) throw Error('Parquet 文本表示超过 800 万字符。');
      return value;
    }),
  );
  return {
    bytes: new TextEncoder().encode(csv([cols, ...values])),
    types: fields.map((f) => f.name + ' (' + f.type + ')').join(', '),
  };
}

export function key(cols: string[], v: string) {
  const selected = v || cols[0];
  if (!selected || !cols.includes(selected)) throw Error('联接键必须是当前表的列名。');
  return '"' + selected.replaceAll('"', '""') + '"';
}
export function checkSize(count: bigint, width: number) {
  if (count > 20000n || count * BigInt(width) > 160000n)
    throw Error('预计超过 2 万行或 16 万单元格，缩小范围或更换键。');
}
function escape(cell: unknown) {
  const s = String(cell ?? '');
  return /^(?:[\t\r\n]|\s*[=+\-@])/.test(s) ? "'" + s : s;
}
export function keyExpression(field: string, mode: string) {
  if (mode === 'integer') return 'CAST(' + field + ' AS BIGINT)';
  if (!mode || mode === 'text') return field;
  throw Error('请选择文本或整数键。');
}
export function aggregation(mode: string, cols: string[], field: string) {
  const fn = mode === 'sum' ? 'sum' : mode === 'min' ? 'min' : mode === 'max' ? 'max' : undefined;
  if (!fn || !field) throw Error('请指定右表数值列。');
  const source = 'r.' + key(cols, field);
  // Never round non-decimal values, excessive precision, or non-empty invalid cells.
  const number =
    'CASE WHEN ' +
    source +
    ' IS NULL THEN NULL WHEN regexp_full_match(trim(' +
    source +
    "), '[+-]?[0-9]{1,26}([.][0-9]{1,12})?') THEN CAST(" +
    source +
    " AS DECIMAL(38,12)) ELSE error('汇总列含非十进制数或超出 26 位整数、12 位小数') END";
  return 'CAST(' + fn + '(' + number + ') AS VARCHAR)';
}
export function filterClause(cols: string[], left: string, o: Opt) {
  const column = o.filterKey ? 'l.' + key(cols, o.filterKey) : left;
  if (o.filterMode === 'empty') return { sql: ' WHERE ' + column + ' IS NULL' };
  if (o.filterMode === 'filled') return { sql: ' WHERE ' + column + ' IS NOT NULL' };
  if (!o.value) return { sql: '' };
  if (o.value.length > 2000) throw Error('筛选值最多 2000 字符。');
  if (o.filterMode === 'contains')
    return { sql: ' WHERE contains(CAST(' + column + ' AS VARCHAR), ?)', param: o.value };
  if (o.filterMode && o.filterMode !== 'eq') throw Error('未知的筛选条件。');
  if (column === left && o.keyType === 'integer' && !/^[+-]?\d+$/.test(o.value))
    throw Error('请用整数筛选联接键。');
  return {
    sql:
      ' WHERE ' + column + ' = ' + (column === left && o.keyType === 'integer' ? 'CAST(? AS BIGINT)' : '?'),
    param: o.value,
  };
}
export async function join(a: File, b: File, o: Opt) {
  if (a.size > 8388608 || b.size > 8388608) throw Error('每份文件最大 8 MiB。');
  function asset(file: string) {
    const u = new URL(file, import.meta.url);
    u.search = new URL(import.meta.url).search;
    return u.href;
  }
  const worker = new Worker(asset('worker.js'));
  const db = new AsyncDuckDB(new VoidLogger(), worker);
  try {
    try {
      await db.instantiate(asset('duckdb.wasm'));
    } catch {
      throw Error('无法加载离线查询引擎。请检查插件资源后重试。');
    }
    await db.open({ maximumThreads: 1, query: { castBigIntToDouble: false } });
    const c = await db.connect();
    try {
      for (const setting of [
        'SET autoinstall_known_extensions=false',
        'SET autoload_known_extensions=false',
        "SET memory_limit='128MB'",
        "SET temp_directory=''",
      ])
        await c.query(setting);
      async function table(f: File, t: 'l' | 'r', field: string) {
        const parquet = /\.parquet$/i.test(f.name);
        if (!parquet && !/\.csv$/i.test(f.name)) throw Error('仅支持 CSV 与 Parquet 文件。');
        const name = t + '.csv',
          buf = await f.arrayBuffer(),
          converted = parquet ? await parquetTable(buf) : undefined;
        const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf)), (n) =>
          n.toString(16).padStart(2, '0'),
        ).join('');
        await db.registerFileBuffer(name, converted?.bytes ?? new Uint8Array(buf));
        const src =
          "read_csv('" +
          name +
          "', header=true,all_varchar=true,auto_detect=true,buffer_size=1048576,max_line_size=262144)";
        // The same source is used for validation, statistics, the estimate and the final query.
        // Materialize only one row beyond the accepted maximum rather than reparsing the file.
        await c.query('CREATE TEMP TABLE ' + t + ' AS SELECT * FROM ' + src + ' LIMIT 200001');
        const fields = (await c.query('DESCRIBE ' + t)).toArray();
        const cols = fields.map((x) => String(x.column_name));
        if (cols.length > 100 || cols.some((s) => s.length > 120))
          throw Error('表格过宽，请缩减至 100 列以内。');
        const k = key(cols, field);
        if (o.keyType === 'integer') {
          const invalid = await c.query(
            'SELECT 1 FROM ' +
              t +
              ' WHERE ' +
              k +
              ' IS NOT NULL AND (NOT regexp_full_match(' +
              k +
              ", '[+-]?[0-9]+') OR try_cast(" +
              k +
              ' AS BIGINT) IS NULL) LIMIT 1',
          );
          if (invalid.numRows)
            throw Error((t === 'l' ? '左表' : '右表') + '的联接键并非全部为 64 位整数，请改用文本键。');
        }
        const typed = keyExpression(k, o.keyType);
        const stats = (
          await c.query(
            'SELECT count(*) n,count(' +
              typed +
              ')-count(distinct ' +
              typed +
              ') d,count(*)-count(' +
              typed +
              ') z FROM ' +
              t,
          )
        ).toArray()[0];
        if (Number(stats.n) > 200000) throw Error('单表超过 20 万行。');
        // Keep key examples as their original strings even in integer mode.
        const sample = (await c.query('SELECT ' + k + ' AS raw_key FROM ' + t + ' LIMIT 2')).toArray();
        const info = {
          key:field || cols[0], rows:Number(stats.n),duplicates:Number(stats.d),empty:Number(stats.z),
          values:sample.map(row=>row.raw_key == null ? null : String(row.raw_key).slice(0,200)),
        };
        return {
          info,
          label: f.name + ' · ' + stats.n + ' 行 · 重复键行 ' + stats.d + ' · 空键 ' + stats.z,
          key: k,
          digest,
          fields:
            converted?.types ?? fields.map((x) => x.column_name + ' (' + x.column_type + ')').join(', '),
          cols,
        };
      }
      const left = await table(a, 'l', o.leftKey),
        right = await table(b, 'r', o.rightKey);
      const columns = { leftKey: left.cols, rightKey: right.cols, filterKey: left.cols, metric: right.cols };
      const plan = left.digest + '-' + right.digest;
      const lk = keyExpression('l.' + left.key, o.keyType),
        rk = keyExpression('r.' + right.key, o.keyType);
      const leftJoin = o.kind === 'left';
      const match = o.nulls === 'match' ? ' IS NOT DISTINCT FROM ' : ' = ';
      const { sql: filter, param } = filterClause(left.cols, lk, o);
      const run = async (sql: string) => {
        if (param === undefined) return c.query(sql);
        const stmt = await c.prepare(sql);
        try {
          return await stmt.query(param);
        } finally {
          await stmt.close();
        }
      };
      // Both the estimate and the final query use the same typed keys and predicate.
      const groups =
        'WITH x AS (SELECT ' +
        lk +
        ' k,count(*) n FROM l' +
        filter +
        ' GROUP BY 1), y AS (SELECT ' +
        rk +
        ' k,count(*) n FROM r GROUP BY 1) ';
      const estimate = (
        await run(
          groups +
            'SELECT coalesce(sum(x.n * coalesce(y.n,' +
            (leftJoin ? 1 : 0) +
            ')),0)::BIGINT AS pairs,' +
            (leftJoin ? ' count(*)' : ' count(y.n)') + ' AS keys_matched,' +
            ' coalesce(sum(case when y.n is null then x.n else 0 end),0)::BIGINT AS unmatched,' +
            ' coalesce(sum(x.n * greatest(coalesce(y.n,1)-1,0)),0)::BIGINT AS additional,' +
            ' coalesce(max(y.n),0) AS fanout FROM x LEFT JOIN y ON x.k' +
            match +
            'y.k',
        )
      ).toArray()[0];
      const details = {
        left:left.info,right:right.info, pairs:Number(estimate.pairs),groups:Number(estimate.keys_matched),
        unmatched:Number(estimate.unmatched),additional:Number(estimate.additional), fanout:Number(estimate.fanout),
      };
      const expansion =
        Number(estimate.fanout) > 1
          ? '注意，单条左表记录最多匹配 ' + estimate.fanout + ' 条右表记录，联接可能增加行数。 '
          : '';
      const rows = csv([
        ['文件', '使用键', '字段'],
        [left.label, left.key, left.fields],
        [right.label, right.key, right.fields],
      ]);
      const overview = expansion + '联接预计 ' + estimate.pairs + ' 行（聚合前），请检查字段。';
      const aggregating = ['sum', 'min', 'max'].includes(o.aggregate);
      const countOnly = o.aggregate === 'count';
      try {
        if(countOnly)checkSize(BigInt(estimate.keys_matched),2);
        else checkSize(BigInt(estimate.pairs), left.cols.length + right.cols.length);
      } catch (e) {
        return { summary: overview + String(e), rows, columns, details, blocked: true };
      }
      if (aggregating && !o.metric)
        return { summary: overview + '请在右表数值列中选择字段。', rows, columns, details, blocked: true };
      const metric = aggregating ? aggregation(o.aggregate, right.cols, o.metric) : '';
      if (o.confirm !== 'yes') return { summary: overview, rows, columns, plan, details };
      if (o.proof !== plan) throw Error('文件内容已更改，请重新核对联接计划。');
      const projected = (name: 'l' | 'r', cols: string[]) =>
        cols.map((col, i) => name + '.' + key(cols, col) + ' AS ' + name + i);
      const grouped = aggregating || o.aggregate === 'count';
      let marker = '__devkit_match';
      const used = new Set(right.cols.map((v) => v.toLowerCase()));
      while (used.has(marker)) marker += '_';
      const fields = grouped
        ? lk +
          ' AS key_value,count(r.' +
          marker +
          ') AS matches' +
          (metric ? ', ' + metric + ' AS amount' : '')
        : [...projected('l', left.cols), ...projected('r', right.cols)].join(',');
      const sql =
        'SELECT ' +
        fields +
        ' FROM l ' +
        (leftJoin ? 'LEFT' : 'INNER') +
        ' JOIN (SELECT *, 1 AS ' +
        marker +
        ' FROM r) r ON ' +
        lk +
        match +
        rk +
        filter +
        (grouped ? ' GROUP BY 1 ORDER BY 1' : '');
      // Counting per key needs no physical join of duplicate rows.
      const result = await run(countOnly ? groups +
        'SELECT x.k AS key_value, (x.n * coalesce(y.n,0))::BIGINT AS matches FROM x ' +
        (leftJoin?'LEFT':'INNER')+' JOIN y ON x.k'+match+'y.k ORDER BY 1' : sql);
      const formatRow = (row: unknown[]) =>
        row.map((x: unknown, i: number) => {
          const value =
            metric && i === 2 && x != null
              ? String(x)
                  .replace(/(\.\d*?)0+$/, '$1')
                  .replace(/\.$/, '')
              : String(x ?? '');
          const s = metric && i === 2 ? value : escape(value);
          return s;
        });
      const headers = grouped
        ? [
            '左键',
            '匹配行数',
            ...(metric
              ? [
                  (o.aggregate === 'sum' ? '合计' : o.aggregate === 'min' ? '最小值' : '最大值') +
                    ' · ' +
                    o.metric,
                ]
              : []),
          ]
        : [...left.cols.map((s) => '左.' + s), ...right.cols.map((s) => '右.' + s)];
      const lines=[csv([headers])], preview:string[][]=[];
      let bytes=lines[0].length;
      for(const item of result){
        const row=formatRow(item.toArray());
        const line=csv([row]);
        if((bytes+=line.length+2)>4_000_000)throw Error('结果超过 400 万字符，请缩小范围。');
        if(preview.length<20)preview.push(row);
        lines.push(line);
      }
      const text = lines.join('\r\n');
      if (new TextEncoder().encode(text).length > 16000000) throw Error('导出超过 16 MB，请缩小范围。');
      return {
        summary:
          '生成 ' + result.numRows + ' 行 · 预览前 ' + preview.length + ' 行 · 另存包含全部结果',
        name: 'join.csv',
        details:{...details,actual:result.numRows,grouped},
        columns,
        blob: new Blob(['\uFEFF', text], { type: 'text/csv' }),
        headers,
        preview,
        rows: csv([headers, ...preview]).slice(0, 5000),
      };
    } finally {
      await c.close();
    }
  } finally {
    worker.terminate();
  }
}
register(['file-join'], async ({ file, right, options }) => {
  if (options.sample === 'yes') {
    file = new File(['id,name\n001,A\n1,B'], 'left.csv');
    right = new File(['id,amount\n001,2\n001,3'], 'right.csv');
  }
  if (!file || !right) throw Error('请提供左表与右表。');
  return join(file, right, options);
});
