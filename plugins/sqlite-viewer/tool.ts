import initSqlJs from 'sql.js/dist/sql-asm-memory-growth.js';
import type { SqlValue } from 'sql.js';
import { csv, register, type Opt, type FileReport } from '../../sdk/tool';

// This worker is a single, offline JS module. The host does not allow WASM
// compilation in tool workers, and the input can exceed asm.js's fixed heap.
const SQL = await initSqlJs({ useOldExtensionFunctions: false });
const scanLimit = 50_000;
const outputLimit = 4_000_000;

function formatSqliteValue(value: SqlValue | bigint): string {
  if (value === null) return '';
  if (value instanceof Uint8Array) {
    const preview = Array.from(value.subarray(0, 24), (b) => b.toString(16).padStart(2, '0')).join('');
    return `BLOB(${value.length}B: 0x${preview}${value.length > 24 ? '…' : ''})`;
  }
  return String(value);
}

export type SqliteBatch = {
  table: string;
  offset: number;
  limit: number;
  scanned: number;
  limited: boolean;
  cap: number;
  matched: number;
  kinds: string[];
};
export type SqliteView = {
  truncated: boolean;
  version: string;
  encoding: string;
  batch?: SqliteBatch;
};

export function inspectSqlite(bytes: ArrayBuffer, o: Opt): FileReport {
  if (bytes.byteLength > 128 * 1024 * 1024) throw Error('单个文件上限 128 MiB');
  const raw = new Uint8Array(bytes);
  if (raw.length < 100) throw Error('文件过小，不是有效的 SQLite 3 数据库');
  if (new TextDecoder().decode(raw.subarray(0, 16)) !== 'SQLite format 3\0')
    throw Error('文件头不是 SQLite format 3');

  const db = new SQL.Database(raw);
  try {
    // Cap SQLite scratch space independently of the input file. In particular,
    // generated expressions must not be able to expand without bound.
    db.run('PRAGMA hard_heap_limit=67108864; PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;');
    const objects =
      db.exec(`
      SELECT type, name, tbl_name, rootpage,
             CASE WHEN type = 'table' AND rootpage > 0
                  THEN (SELECT count(*) FROM pragma_table_xinfo(s.name)) ELSE '' END,
             coalesce(sql, '')
      FROM main.sqlite_schema AS s ORDER BY rowid LIMIT 5001`)[0]?.values ?? [];
    const truncated = objects.length > 5000;
    if (truncated) objects.pop();
    const schema = csv([['类型', '名称', '所属表', '根页', '列数', 'DDL 定义'], ...objects]);
    if (schema.length > outputLimit) throw Error('数据库结构超过 4,000,000 字符，请缩小输入。');
    const tables = truncated
      ? (
          db.exec("SELECT name FROM main.sqlite_schema WHERE type='table' AND rootpage>0 ORDER BY rowid")[0]
            ?.values ?? []
        ).map((row) => String(row[0]))
      : objects.filter(([kind, , , root]) => kind === 'table' && Number(root) > 0).map((row) => String(row[1]));
    const name = o.sheet || tables[0];
    if (o.sheet && !tables.includes(o.sheet)) throw Error('未找到选择的数据表，请重新选择。');
    let data: string | undefined;
    let batch: SqliteBatch | undefined;
    let tableSummary = '';
    if (name !== undefined) {
      const offset = Math.max(0, Number.parseInt(o.offset, 10) || 0);
      const limit = Math.min(5000, Math.max(1, Number.parseInt(o.limit, 10) || 500));
      const filter = (o.query || '').trim().toLowerCase();
      // Always read logical rows, including generated values, defaults on
      // pre-ALTER records, rowid aliases and reordered WITHOUT ROWID keys.
      const scan = filter ? scanLimit : Math.min(scanLimit, offset + limit);
      const statement = db.prepare(`SELECT * FROM main."${name.replaceAll('"', '""')}" LIMIT ${scan + 1}`);
      const rows: string[][] = [];
      const kinds: string[] = [];
      let scanned = 0;
      let matched = 0;
      let limited = false;
      let chars = 0;
      try {
        const headers = statement.getColumnNames();
        // @types/sql.js does not yet declare sql.js's documented useBigInt option.
        const read = statement.get.bind(statement) as (
          params: null,
          options: { useBigInt: true },
        ) => (SqlValue | bigint)[];
        while (statement.step()) {
          if (scanned === scan) {
            limited = true;
            break;
          }
          scanned++;
          if (!filter && (scanned <= offset || rows.length === limit)) continue;
          const rawValues = read(null, { useBigInt: true });
          const cells = rawValues.map(formatSqliteValue);
          if (filter && !cells.some((cell) => cell.toLowerCase().includes(filter))) continue;
          if (filter && (matched++ < offset || rows.length === limit)) continue;
          chars += cells.reduce((size, cell) => size + cell.length + 1, 0);
          if (chars > outputLimit) throw Error('结果超过 4,000,000 字符，请减少每批行数或筛选记录。');
          // CSV keeps the original NULL / empty string and BLOB export conventions.
          // Only classify values already in this batch. Do not scan extra rows.
          kinds.push(rawValues.map((v) => (v === null ? 'n' : v instanceof Uint8Array ? 'b' : 'v')).join(''));
          rows.push(cells);
        }
        data = csv([headers, ...rows]);
        batch = {
          table: name,
          offset,
          limit,
          scanned,
          limited,
          cap: scanLimit,
          matched: filter ? matched : scanned,
          kinds,
        };
      } finally {
        statement.free();
      }
      tableSummary = `当前表 ${name}：${limited ? (scan === scanLimit ? '已达上限，仅扫描前 ' : '仍有数据，已读取前 ') : '共 '}${scanned} 行${filter ? `（筛选命中 ${matched} 行）` : ''}，${rows.length ? `导出第 ${offset + 1}–${offset + rows.length} 行` : '当前范围无数据'}`;
    }

    const header = new DataView(bytes);
    const version = header.getUint32(96);
    const fileVersion = `${Math.floor(version / 1_000_000)}.${Math.floor((version % 1_000_000) / 1000)}.${version % 1000}`;
    const pragma = (key: string) => db.exec('PRAGMA ' + key)[0].values[0][0];
    const count = (kind: string) => objects.filter(([type]) => type === kind).length;
    const encoding = String(pragma('encoding'));
    return {
      details: { truncated, version: fileVersion, encoding, batch } satisfies SqliteView,
      summary: [
        `SQLite ${fileVersion} · ${encoding} · 页大小 ${pragma('page_size')} B · 共 ${pragma('page_count')} 页（空闲页 ${pragma('freelist_count')}）`,
        truncated ? '结构及索引、视图、触发器统计仅含前 5000 个对象。表名列表仍含全部普通表。' : '',
        `表 ${tables.length} 张 · 索引 ${count('index')} 个 · 视图 ${count('view')} 个 · 触发器 ${count('trigger')} 个 · user_version=${pragma('user_version')} · app_id=${pragma('application_id')} · schema=${pragma('schema_version')}`,
        tableSummary,
      ]
        .filter(Boolean)
        .join('\n'),
      choices: tables,
      rows: schema,
      data,
      ext: 'csv',
    };
  } catch (error) {
    throw Error(`无法只读查看 SQLite 数据库：${(error as Error).message}`);
  } finally {
    db.close();
  }
}

register(['sqlite-inspect'], async ({ file, options }) => inspectSqlite(await file!.arrayBuffer(), options));
