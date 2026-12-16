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
    await db.instantiate(asset('duckdb.wasm'));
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
        await db.registerFileBuffer(name, converted?.bytes ?? new Uint8Array(buf));
        const src =
          "read_csv('" +
          name +
          "', header=true,all_varchar=true,auto_detect=true,buffer_size=1048576,max_line_size=262144)";
        await c.query('CREATE TEMP VIEW ' + t + ' AS SELECT * FROM ' + src);
        const fields = (await c.query('DESCRIBE ' + t)).toArray();
        const cols = fields.map((x) => String(x.column_name));
        if (cols.length > 100 || cols.some((s) => s.length > 120))
          throw Error('表格过宽，请缩减至 100 列以内。');
        const k = key(cols, field);
        const stats = (
          await c.query('SELECT count(*) n,count(' + k + ')-count(distinct ' + k + ') d FROM ' + t)
        ).toArray()[0];
        if (Number(stats.n) > 200000) throw Error('单表超过 20 万行。');
        return {
          label: f.name + ' · ' + stats.n + ' 行 · 重复键行 ' + stats.d,
          key: k,
          fields:
            converted?.types ?? fields.map((x) => x.column_name + ' (' + x.column_type + ')').join(', '),
          cols,
        };
      }
      const left = await table(a, 'l', o.leftKey),
        right = await table(b, 'r', o.rightKey);
      const lk = 'CAST(l.' + left.key + ' AS VARCHAR)',
        rk = 'CAST(r.' + right.key + ' AS VARCHAR)';
      const leftJoin = o.kind === 'left';
      const filter = o.value ? ' WHERE ' + lk + ' = ?' : '';
      const run = async (sql: string) => {
        if (!o.value) return c.query(sql);
        const stmt = await c.prepare(sql);
        try {
          return await stmt.query(o.value);
        } finally {
          await stmt.close();
        }
      };
      // Compute exact pair counts from key histograms before materializing any join.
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
            ')),0)::BIGINT AS pairs, coalesce(max(y.n),0) AS fanout FROM x LEFT JOIN y ON x.k=y.k',
        )
      ).toArray()[0];
      checkSize(BigInt(estimate.pairs), left.cols.length + right.cols.length);
      const expansion = Number(estimate.fanout) > 1
        ? `注意，单条左表记录最多匹配 ${estimate.fanout} 条右表记录，联接可能增加行数。 ` : '';
      const rows = csv([
        ['文件', '使用键', '字段'],
        [left.label, left.key, left.fields],
        [right.label, right.key, right.fields],
      ]);
      if (o.confirm !== 'yes')
        return { summary: expansion + '联接预计 ' + estimate.pairs + ' 行（聚合前），请检查字段。', rows };
      const projected = (name: 'l' | 'r', cols: string[]) =>
        cols.map((col, i) => name + '.' + key(cols, col) + ' AS ' + name + i);
      const fields =
        o.aggregate === 'count'
          ? lk + ' AS key_value,count(' + rk + ') AS matches'
          : [...projected('l', left.cols), ...projected('r', right.cols)].join(',');
      const sql =
        'SELECT ' +
        fields +
        ' FROM l ' +
        (leftJoin ? 'LEFT' : 'INNER') +
        ' JOIN r ON ' +
        lk +
        '=' +
        rk +
        filter +
        (o.aggregate === 'count' ? ' GROUP BY 1' : '');
      const result = await run(sql);
      let bytes = 0;
      const data = result.toArray().map((r) =>
        r.toArray().map((x: unknown) => {
          const s = escape(x);
          bytes += s.length;
          if (bytes > 4000000) throw Error('结果超过 400 万字符，请缩小范围。');
          return s;
        }),
      );
      const headers =
        o.aggregate === 'count'
          ? ['左键', '匹配行数']
          : [...left.cols.map((s) => '左.' + s), ...right.cols.map((s) => '右.' + s)];
      const text = csv([headers, ...data]);
      return {
        summary: '生成 ' + data.length + ' 行 · 预览前 20 行',
        name: 'join.csv',
        blob: new Blob(['\uFEFF', text], { type: 'text/csv' }),
        rows: csv([headers, ...data.slice(0, 20)]).slice(0, 5000),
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
