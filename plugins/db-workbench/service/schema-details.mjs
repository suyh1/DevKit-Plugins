import { DatabaseSync } from 'node:sqlite';
import { parsePgCsv, parseMysqlRows } from './sql-rows.mjs';

export const detailBatch = 8;
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

function sqliteDetails(conn, tables) {
  const db = new DatabaseSync(conn.filePath, { readOnly: true });
  try {
    const columns = db.prepare('SELECT name, type, "notnull" AS required, dflt_value FROM pragma_table_xinfo(?)');
    const indexes = db.prepare('SELECT name, "unique" AS is_unique FROM pragma_index_list(?)');
    const parts = db.prepare('SELECT name FROM pragma_index_info(?)');
    return tables.map(({ table }) => {
      const fields = columns.all(table).map(row => [row.name, row.type, row.required ? '是' : '否', row.dflt_value ?? '']);
      if (!fields.length) throw fail('表已移除或当前不可见。', 404);
      return {
        columns: fields,
        indexes: indexes.all(table).map(row => [row.name, row.is_unique ? '是' : '否',
          parts.all(row.name).map(item => item.name ?? '表达式').join(', ')]),
      };
    });
  } finally { db.close(); }
}

function metadataSql(pg, { table, schema }, slot) {
  if (pg) {
    const literal = value => "E'" + value.replaceAll('\\', '\\\\').replaceAll("'", "''") + "'";
    const ns = literal(schema || 'public'), name = literal(table);
    return {
      columns: 'SELECT ' + slot + ', c.ordinal_position, c.column_name, pg_catalog.format_type(a.atttypid,a.atttypmod), ' +
        "CASE c.is_nullable WHEN 'YES' THEN '否' ELSE '是' END, c.column_default " +
        'FROM information_schema.columns c JOIN pg_catalog.pg_namespace n ON n.nspname=c.table_schema ' +
        'JOIN pg_catalog.pg_class r ON r.relnamespace=n.oid AND r.relname=c.table_name ' +
        'JOIN pg_catalog.pg_attribute a ON a.attrelid=r.oid AND a.attname=c.column_name AND a.attnum>0 AND NOT a.attisdropped ' +
        'WHERE c.table_schema=' + ns + ' AND c.table_name=' + name + ' ORDER BY c.ordinal_position LIMIT 501',
      indexes: 'SELECT ' + slot + ", indexname, CASE WHEN indexdef LIKE 'CREATE UNIQUE%' THEN '是' ELSE '否' END, indexdef " +
        'FROM pg_indexes WHERE schemaname=' + ns + ' AND tablename=' + name + ' ORDER BY indexname LIMIT 201',
    };
  }
  const name = 'CONVERT(0x' + Buffer.from(table).toString('hex') + ' USING utf8mb4)';
  const where = ' WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=' + name;
  return {
    columns: 'SELECT ' + slot + ", ORDINAL_POSITION, COLUMN_NAME, COLUMN_TYPE, IF(IS_NULLABLE='YES','否','是'), COLUMN_DEFAULT " +
      'FROM INFORMATION_SCHEMA.COLUMNS' + where + ' ORDER BY ORDINAL_POSITION LIMIT 501',
    indexes: 'SELECT ' + slot + ", INDEX_NAME, IF(MIN(NON_UNIQUE)=0,'是','否'), " +
      "GROUP_CONCAT(COALESCE(COLUMN_NAME,'表达式') ORDER BY SEQ_IN_INDEX) FROM INFORMATION_SCHEMA.STATISTICS" +
      where + ' GROUP BY INDEX_NAME ORDER BY INDEX_NAME LIMIT 201',
  };
}

// Each SELECT retains its own overflow sentinel. A numeric ordinal, independent
// of schema spelling and database collation, maps results back to user order.
export async function tableDetails(conn, payload, sqlCli, authorize) {
  const batch = Object.hasOwn(payload, 'tables');
  const items = batch ? payload.tables : [payload];
  if (!Array.isArray(items) || !items.length || items.length > detailBatch) throw fail('请选择 1 至 8 张表。');
  const tables = items.map(item => {
    const table = item?.table, schema = item?.schema ?? '';
    if (typeof table !== 'string' || !table || table.length > 256 || typeof schema !== 'string' || schema.length > 256
        || /[\0\r\n]/.test(table + schema)) throw fail('表或模式名称无效。');
    return { table, schema };
  });
  authorize?.();
  let details;
  if (conn.engine === 'sqlite') details = sqliteDetails(conn, tables);
  else {
    const pg = conn.engine === 'postgresql';
    if (!pg && conn.engine !== 'mysql') throw fail('当前连接类型没有表结构。');
    const queries = tables.map((table, slot) => metadataSql(pg, table, slot));
    details = tables.map(() => ({ columns: [], indexes: [] }));
    for (const kind of ['columns', 'indexes']) {
      const sql = queries.length === 1 ? queries[0][kind] :
        queries.map((q, i) => 'SELECT * FROM (' + q[kind] + ') AS t' + i).join(' UNION ALL ') + ' ORDER BY 1, 2';
      const { stdout } = await sqlCli(conn, pg ? ['-t', '-c', sql] : ['-N', '-e', sql]);
      authorize?.();
      for (const row of (pg ? parsePgCsv : parseMysqlRows)(stdout).rows) {
        const slot = Number(row[0]);
        if (!Number.isInteger(slot) || !details[slot] || row.length !== (kind === 'columns' ? 6 : 4))
          throw fail('数据库返回的表结构格式无效。', 502);
        details[slot][kind].push(row.slice(kind === 'columns' ? 2 : 1));
      }
    }
  }
  return batch ? { details } : details[0];
}
