import { csv, type Opt } from '../../sdk/tool';

type Dialect = 'mysql' | 'postgresql' | 'oracle' | 'dm8' | 'kingbase' | 'sqlite';

export function splitStatements(sql: string, separator = ';'): string[] {
  const out: string[] = [];
  let cur = '';
  let quote = '';
  let depth = 0;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (quote) {
      cur += ch;
      if (ch === quote && sql[i + 1] === quote) cur += sql[++i];
      else if (ch === quote && sql[i - 1] !== '\\') quote = '';
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === '-' && sql[i + 1] === '-') {
      const end = sql.indexOf('\n', i);
      if (end < 0) break;
      i = end;
      cur += ' ';
      continue;
    }
    if (ch === '/' && sql[i + 1] === '*') {
      const end = sql.indexOf('*/', i + 2);
      if (end < 0) break;
      i = end + 1; cur += ' '; continue;
    }
    // Reading a CREATE TABLE body starts just inside its opening parenthesis.
    // The first unmatched closing parenthesis ends the body, even when table
    // options or partition clauses after it contain further parentheses.
    if (separator === ')' && ch === ')' && depth === 0) return [cur.trim()];
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (separator !== ')' && ch === separator && !depth) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (separator === ')') return [];
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export function parseOldColumns(ddl: string) {
  type Columns = Map<string, string>;
  const tables = new Map<string, Columns | null>();
  const shortNames = new Map<string, Columns | null>();
  for (const stmt of splitStatements(ddl)) {
    const m = /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"[]?([\w.]+)[`"\]]?\s*\(/i.exec(stmt);
    if (!m) continue;
    const tbl = m[1].toLowerCase(), short = tbl.split('.').at(-1)!;
    const [body]=splitStatements(stmt.slice(m[0].length),')');
    if(!body)continue;
    const cols: Columns = new Map();
    for (const field of splitStatements(body, ',')) {
      if (/^(?:PRIMARY|UNIQUE|KEY|INDEX|CONSTRAINT|FOREIGN|CHECK)\b/i.test(field)) continue;
      const col = /^[`"[]?(\w+)[`"\]]?\s+([\s\S]+)$/.exec(field);
      if (col) cols.set(col[1].toLowerCase(), col[2].trim());
    }
    tables.set(tbl, tables.has(tbl) ? null : cols);
    shortNames.set(short, shortNames.has(short) ? null : cols);
  }
  return (name: string) => (name.includes('.') ? tables : shortNames).get(name.toLowerCase());
}

export function ddlImpact(input: string, o: Opt): string {
  if (!input.trim()) throw Error('请输入待评估的 DDL 变更 SQL（如 ALTER TABLE / CREATE INDEX）');
  const dialect = (o.dialect || 'mysql') as Dialect;
  const columnsFor = parseOldColumns(o.target ?? '');
  const stmts = splitStatements(input);
  if (!stmts.length) throw Error('未解析到有效 SQL 语句');

  const rows: unknown[][] = [['序号', '目标对象', '变更动作', '风险等级', '锁表 / 兼容评估', '建议与回滚草案']];
  const rollbacks: string[] = [];

  const alterHeader = /^(ALTER\s+TABLE\s+[\x60"[]?[\w.]+[\x60"\]]?)\s+([\s\S]+)$/i;
  const clauses = stmts.flatMap((stmt, idx) => {
    const command = alterHeader.exec(stmt);
    return command ? splitStatements(command[2], ',').map(clause => ({ idx, stmt: command[1] + ' ' + clause })) : [{ idx, stmt }];
  });
  clauses.forEach(({ stmt, idx }) => {
    const oneLine = stmt.replace(/\s+/g, ' ').trim();
    const dropTbl = /^DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?[`"[]?([\w.]+)[`"\]]?/i.exec(oneLine);
    if (dropTbl) {
      rows.push([idx + 1, dropTbl[1], 'DROP TABLE', '高危（不可逆）', '立即删除整表结构与全部数据，持有最高级排他元数据锁。', '建议先 RENAME 备份观察 7 天；回滚需从备份或旧 DDL 恢复。']);
      rollbacks.push(`-- [需人工恢复数据] 请使用旧表 DDL 重建 ${dropTbl[1]}`);
      return;
    }
    const truncTbl = /^TRUNCATE\s+(?:TABLE\s+)?[`"[]?([\w.]+)[`"\]]?/i.exec(oneLine);
    if (truncTbl) {
      rows.push([idx + 1, truncTbl[1], 'TRUNCATE', '高危（不可逆）', '不可通过事务安全回滚（MySQL/Oracle/DM8 隐式提交），会清空全表并阻塞并发访问。', '生产环境禁用；如需清理请分批 DELETE 并做好冷备。']);
      rollbacks.push(`-- [不可逆] TRUNCATE ${truncTbl[1]} 无法自动生成回滚 SQL`);
      return;
    }
    const idxStmt = /^CREATE\s+(UNIQUE\s+)?INDEX\s+(CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?[`"[]?([\w.]+)[`"\]]?\s+ON\s+[`"[]?([\w.]+)[`"\]]?/i.exec(oneLine);
    if (idxStmt) {
      const concurrent = Boolean(idxStmt[2]);
      const idxName = idxStmt[3];
      const tbl = idxStmt[4];
      const risk = dialect === 'postgresql' || dialect === 'kingbase'
        ? (concurrent ? '低' : '高危（写锁）')
        : dialect === 'mysql' ? '中（In-Place）' : '中';
      const detail = (dialect === 'postgresql' || dialect === 'kingbase') && !concurrent
        ? '未使用 CONCURRENTLY，建索引期间会加 SHARE 锁阻塞整表写入。'
        : dialect === 'mysql'
          ? 'MySQL InnoDB 支持 ALGORITHM=INPLACE, LOCK=NONE 在线建索引，但大表仍会消耗大量 IO。'
          : '建议在业务低峰期执行并关注临时表空间。';
      rows.push([idx + 1, `${tbl}.${idxName}`, 'CREATE INDEX', risk, detail, `回滚：DROP INDEX ${idxName}${dialect === 'mysql' ? ` ON ${tbl}` : ''};`]);
      rollbacks.push(`DROP INDEX ${idxName}${dialect === 'mysql' ? ` ON ${tbl}` : ''};`);
      return;
    }
    const alter = /^ALTER\s+TABLE\s+[`"[]?([\w.]+)[`"\]]?\s+([\s\S]+)$/i.exec(oneLine);
    if (alter) {
      const tbl = alter[1];
      const body = alter[2];
      const oldCols = columnsFor(tbl);
      const missing = (col: string) => '-- 第 ' + (idx+1) + ' 条，' + tbl + '.' + col +
        (oldCols === null ? ' 存在同名旧表，请确认完整表名' : ' 缺少旧定义，请人工补全');

      const addCol = /^ADD\s+(?!(?:INDEX|KEY|CONSTRAINT|UNIQUE|PRIMARY|FOREIGN|CHECK|FULLTEXT|SPATIAL)\b)(?:COLUMN\s+)?[`"[]?(\w+)[`"\]]?\s+(.+)$/i.exec(body);
      if (addCol) {
        const col = addCol[1];
        const def = addCol[2];
        const notNull = /\bNOT\s+NULL\b/i.test(def);
        const hasDefault = /\bDEFAULT\b/i.test(def);
        const hasAfter = /\b(?:AFTER|FIRST)\b/i.test(def);
        const risk = notNull && !hasDefault ? '高危（执行失败/锁表）' : hasAfter && dialect === 'mysql' ? '中（重建表）' : '低';
        const reason = notNull && !hasDefault
          ? '对存量非空表新增 NOT NULL 且无 DEFAULT 的列会直接报错或触发全表重写。'
          : hasAfter && dialect === 'mysql'
            ? '指定 AFTER/FIRST 调整列顺序无法走 MySQL 8.0 INSTANT，会退化为 INPLACE 重建表。'
            : dialect === 'dm8' || dialect === 'oracle'
              ? '达梦/Oracle 新增带常量默认值的列通常仅更新元数据，但仍需检查表级排他锁等待。'
              : '带默认值的末尾新增列在 MySQL 8.0 / PG 11+ 通常为瞬时元数据变更。';
        rows.push([idx + 1, `${tbl}.${col}`, 'ADD COLUMN', risk, reason, `回滚：ALTER TABLE ${tbl} DROP COLUMN ${col};`]);
        rollbacks.push(`ALTER TABLE ${tbl} DROP COLUMN ${col};`);
        return;
      }

      const dropCol = /^DROP\s+(?!(?:INDEX|KEY|CONSTRAINT|PRIMARY|FOREIGN|CHECK)\b)(?:COLUMN\s+)?[`"[]?(\w+)[`"\]]?/i.exec(body);
      if (dropCol) {
        const col = dropCol[1];
        const oldDef = oldCols?.get(col.toLowerCase());
        const rollback = oldDef ? `ALTER TABLE ${tbl} ADD COLUMN ${col} ${oldDef};` : missing(col);
        rows.push([idx + 1, `${tbl}.${col}`, 'DROP COLUMN', '高危（数据丢失）', '删除列会破坏仍在运行的旧版本应用代码，并永久丢失该列数据。', '请先下线相关读写。结构回滚草案 ' + rollback]);
        rollbacks.push(rollback);
        return;
      }

      const modCol = /^(?:MODIFY|ALTER)\s+(?:COLUMN\s+)?[`"[]?(\w+)[`"\]]?\s+(?:TYPE\s+)?(.+)$/i.exec(body);
      if (modCol) {
        const col = modCol[1];
        const newDef = modCol[2];
        const oldDef = oldCols?.get(col.toLowerCase());
        const shrinking = oldDef && /VARCHAR2?\((\d+)\)/i.test(oldDef) && /VARCHAR2?\((\d+)\)/i.test(newDef)
          && Number(/VARCHAR2?\((\d+)\)/i.exec(newDef)![1]) < Number(/VARCHAR2?\((\d+)\)/i.exec(oldDef)![1]);
        const risk = shrinking ? '高危（数据截断+锁表）' : '高危（全表重写锁表）';
        const detail = shrinking
          ? `字段长度从 ${oldDef} 缩窄为 ${newDef}，可能截断存量数据并触发全表 COPY 锁。`
          : dialect === 'mysql'
            ? 'MySQL 变更字段类型/字符集或跨 255 字节边界扩 VARCHAR 会触发 ALGORITHM=COPY 全表锁，建议使用 pt-osc / gh-ost。'
            : dialect === 'postgresql' || dialect === 'kingbase'
              ? 'PG/金仓更改列类型会加 ACCESS EXCLUSIVE 锁并重写整表与索引。'
              : '达梦/Oracle 修改已有数据的列类型往往要求列为空或需新建过渡列双写迁移。';
        const pg = dialect === 'postgresql' || dialect === 'kingbase';
        const type = oldDef?.split(/\s+(?:NOT\s+NULL|NULL|DEFAULT|PRIMARY|UNIQUE|CHECK|REFERENCES|CONSTRAINT|COLLATE)\b/i)[0];
        const rollback = !oldDef ? missing(col) : pg
          ? `ALTER TABLE ${tbl} ALTER COLUMN ${col} TYPE ${type};`
          : `ALTER TABLE ${tbl} MODIFY COLUMN ${col} ${oldDef};`;
        rows.push([idx + 1, `${tbl}.${col}`, 'MODIFY COLUMN', risk, detail, '回滚草案 ' + rollback]);
        rollbacks.push(rollback);
        return;
      }

      const addIdx = /^ADD\s+(?:(?:UNIQUE|FULLTEXT|SPATIAL)\s+)?(?:INDEX|KEY)\s+[`"[]?(\w+)[`"\]]?/i.exec(body);
      if (addIdx) {
        rows.push([idx + 1, `${tbl}.${addIdx[1]}`, 'ADD INDEX', '中（在线建索引）', '大表建索引会引起主从延迟与磁盘 IO 抖动，建议显式附加 ALGORITHM=INPLACE, LOCK=NONE。', `回滚：ALTER TABLE ${tbl} DROP INDEX ${addIdx[1]};`]);
        rollbacks.push(`ALTER TABLE ${tbl} DROP INDEX ${addIdx[1]};`);
        return;
      }

      if (/^ADD\s+(?:CONSTRAINT|PRIMARY\s+KEY|UNIQUE|FOREIGN\s+KEY|CHECK)\b/i.test(body)) {
        rows.push([idx + 1, tbl, 'ADD CONSTRAINT', '中至高', '添加约束可能扫描存量数据并持有表锁。请先在验证库检查数据和并发影响。', '请根据约束类型核对回滚语句。']);
        rollbacks.push(`-- 人工核对约束回滚：${oneLine}`);
        return;
      }
      rollbacks.push('-- 第 ' + (idx+1) + ' 条，请人工核对变更 ' + oneLine.slice(0,80));
      rows.push([idx + 1, tbl, 'ALTER TABLE', '未评估', `检测到表结构变更（${dialect.toUpperCase()}），请在影子库实测锁等待时间。`, `-- 请人工核对回滚：${oneLine.slice(0, 80)}`]);
      return;
    }

    const risk = /^(?:DROP|TRUNCATE)\b/i.test(oneLine) ? '高危（需人工复核）' : '未评估';
    rows.push([idx + 1, '-', '其他语句', risk, oneLine.slice(0, 90), '未覆盖此类语句，请人工确认影响与回滚方案']);
    rollbacks.push('-- 第 ' + (idx+1) + ' 条未自动生成，请人工核对 ' + oneLine.slice(0,90));
  });

  if (o.outputMode === 'rollback') {
    return `-- 自动生成的回滚 SQL 草案（目标方言：${dialect.toUpperCase()}，请人工复核后执行）\n` + rollbacks.reverse().join('\n');
  }
  return csv(rows);
}
