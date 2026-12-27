import { splitStatements, parseOldColumns } from './ddl';

// Retain offsets when removing comments, while preserving quoted delimiters.
// The worker owns the assessment and generated SQL. This index only links
// result rows to the corresponding source statements.
function positions(sql: string) {
  const text = sql
    .replace(/\r\n?/g, '\n')
    .replace(
      /'(?:''|\\.|[^'\\])*'|"(?:""|\\.|[^"\\])*"|\x60(?:\x60\x60|\\.|[^\x60\\])*\x60|--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g,
      (value) => (value.startsWith('--') || value.startsWith('/*') ? value.replace(/[^\n]/g, ' ') : value),
    );
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  function line(at: number) {
    let low = 0,
      high = starts.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (starts[mid] <= at) low = mid + 1;
      else high = mid;
    }
    return low;
  }
  let next = 0;
  const scripts = splitStatements(text).map((stmt, i) => {
    const at = text.indexOf(stmt, next);
    next = at + stmt.length;
    return { number: i + 1, stmt, at };
  });
  return { scripts, line };
}

export function changeOrigins(input: string) {
  const { scripts, line } = positions(input);
  return scripts.flatMap(({ stmt, at, number }) => {
    const alter = /^ALTER\s+TABLE\s+[\x60"[]?[\w.]+[\x60"\]]?\s+([\s\S]+)$/i.exec(stmt);
    const parts = alter ? splitStatements(alter[1], ',') : [stmt];
    let pos = alter ? alter[0].length - alter[1].length : 0;
    return parts.map((clause, i) => {
      const index = stmt.indexOf(clause, pos);
      pos = index + clause.length;
      const from = at + index;
      return {
        number,
        from,
        line: line(from),
        clause,
        id: parts.length === 1 ? String(number) : number + '.' + (i + 1),
      };
    });
  });
}

function oldDefinitions(previous: string) {
  const lookup = parseOldColumns(previous);
  const { scripts, line } = positions(previous);
  const lines = new Map<NonNullable<ReturnType<typeof lookup>>, Map<string, number>>();
  for (const { stmt, at } of scripts) {
    const head = /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[\x60"[]?([\w.]+)[\x60"\]]?\s*\(/i.exec(stmt);
    if (!head) continue;
    const columns = lookup(head[1]);
    if (!columns) continue;
    const fields = new Map<string, number>();
    lines.set(columns, fields);
    const [body] = splitStatements(stmt.slice(head[0].length), ')');
    let pos = head[0].length;
    if (!body) continue;
    for (const field of splitStatements(body, ',')) {
      const index = stmt.indexOf(field, pos);
      pos = index + field.length;
      const name = /^[\x60"[]?(\w+)/.exec(field)?.[1].toLowerCase();
      if (name && columns.has(name)) fields.set(name, line(at + index));
    }
  }
  return (table: string, column: string) => {
    const columns = lookup(table);
    const key = column.toLowerCase();
    return {
      old: columns?.get(key),
      oldLine: columns ? lines.get(columns)?.get(key) : undefined,
      ambiguous: columns === null,
    };
  };
}

export function riskRows(input: string, previous: string, rows: string[][]) {
  const origins = changeOrigins(input);
  const columns = oldDefinitions(previous);
  return rows.map(([number, object, action, risk, reason, suggestion], index) => {
    const origin = origins[index]?.number === +number ? origins[index] : undefined;
    const level = risk.startsWith('高危')
      ? '高危'
      : risk.startsWith('中至高')
        ? '中至高'
        : risk.startsWith('中')
          ? '中风险'
          : risk === '低'
            ? '低风险'
            : risk;
    const field = /COLUMN|INDEX/.test(action);
    const end = object.lastIndexOf('.');
    const table = field && end >= 0 ? object.slice(0, end) : object;
    const name = field && end >= 0 ? object.slice(end + 1) : object;
    const info = columns(table, name);
    const changed =
      origin &&
      /^(?:MODIFY|ALTER|ADD)\s+(?:COLUMN\s+)?[\x60"[]?\w+[\x60"\]]?\s+(?:TYPE\s+)?([\s\S]+)$/i.exec(origin.clause);
    const next = action.endsWith('COLUMN') && changed ? changed[1] : undefined;
    const needsOld = action === 'MODIFY COLUMN' || action === 'DROP COLUMN';
    return {
      origin,
      name,
      table,
      object,
      action,
      index,
      risk,
      level,
      reason,
      suggestion,
      next,
      ...info,
      needsOld,
    };
  });
}

export function rollbackLines(input: string, output: string) {
  const changes = changeOrigins(input).reverse();
  const lines = output.split(/\r?\n/);
  const commands = lines.flatMap((sql, index) =>
    index && /^(?:-- |DROP INDEX |ALTER TABLE )/.test(sql) ? [index + 1] : [],
  );
  return changes.map((origin, index) => ({
    origin,
    index,
    line: commands.length === changes.length ? commands[index] : undefined,
  }));
}
