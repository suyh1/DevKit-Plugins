import { threadKey } from './pairs';

type LogLine = { line: number; offset: number; end: number; body: string; thread: string };
type Pair = { prepare?: LogLine; parameters?: LogLine };
export function queryPairs(source: string, output: string) {
  const pending = new Map<string, LogLine>();
  const pairs: Pair[] = [];
  let offset = 0;
  source.split(/\r?\n/).forEach((text, i) => {
    const pos = offset;
    offset += text.length + 1;
    const m = /^(.*?)(?:==>\s*)?(Preparing|Parameters):\s*(.*)$/.exec(text);
    if (!m) return;
    const key = threadKey(m[1]);
    const line = {
      line: i + 1,
      offset: pos,
      end: pos + text.length,
      body: m[3],
      thread: JSON.parse(key).join(' · ') || '主线程',
    };
    const prepare = pending.get(key);
    if (m[2] === 'Preparing') {
      if (prepare) pairs.push({ prepare });
      pending.set(key, line);
    } else {
      pairs.push({ prepare, parameters: line });
      pending.delete(key);
    }
  });
  for (const prepare of pending.values()) pairs.push({ prepare });
  const statements = output.split('\n\n');
  return statements.map((sql, index) => {
    const { prepare, parameters } = pairs.length === statements.length ? pairs[index] : {};
    const text = prepare?.body ?? sql;
    const operation = /^\s*(\w+)/.exec(text)?.[1]?.toUpperCase() ?? '核对';
    const table = /\b(?:FROM|INTO|UPDATE|JOIN)\s+([\w$.\x60"\[\]\u4e00-\u9fa5]+)/i.exec(text)?.[1] ?? '';
    const line = prepare?.line ?? parameters?.line;
    const range = line ? line + (prepare && parameters ? '–' + parameters.line : '') + ' 行' : '';
    return { sql, index, prepare, parameters, operation, table, range };
  });
}

export type Query = ReturnType<typeof queryPairs>[number];

// Trace the worker's actual output, preserving quoted question marks and
// comments. Formatting here only changes the read-only preview.
export function queryDetails(record: Query) {
  const { prepare, parameters, sql } = record;
  const original = prepare?.body ?? '';
  const args = parameters?.body.trimEnd();
  const parts = args ? args.split(/(?<=\((?:[a-z][\w$]*\.)*[A-Z][\w$]*\)|\bnull),\s*/) : [];
  const slots: { from: number; to: number; line: number; field: string }[] = [];
  const tokens =
    /'(?:''|\\.|[^'])*'|"(?:""|[^"])*"|\x60(?:\x60\x60|[^\x60])*\x60|\/\*[\s\S]*?\*\/|--[^\n]*|\?|\b(?:FROM|WHERE|AND|OR|GROUP\s+BY|ORDER\s+BY|HAVING|LIMIT|OFFSET|VALUES|SET|(?:LEFT\s+|RIGHT\s+|INNER\s+|OUTER\s+)?JOIN)\b/gi;
  const bound = /'(?:''|[^'])*'|NULL|TRUE|FALSE|[+-]?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?/y;
  let text = '',
    last = 0,
    pos = 0,
    line = 1;
  let paired = !!(prepare && parameters);
  if (paired)
    for (const token of original.matchAll(tokens)) {
      const at = token.index,
        literal = token[0];
      const prefix = original.slice(last, at);
      if (!sql.startsWith(prefix, pos)) {
        paired = false;
        break;
      }
      last = at + literal.length;
      pos += prefix.length;
      if (literal === '?') {
        bound.lastIndex = pos;
        const value = bound.exec(sql)?.[0];
        if (!value) {
          paired = false;
          break;
        }
        const field =
          /([\w$.\x60"\[\]\u4e00-\u9fa5]+)\s*(?:[<>=!]+|LIKE|IN\s*\()\s*$/i.exec(prefix.slice(-128))?.[1] ?? '';
        text += prefix;
        slots.push({ from: text.length, to: text.length + value.length, line, field });
        text += value;
        pos += value.length;
      } else {
        if (!sql.startsWith(literal, pos)) {
          paired = false;
          break;
        }
        if (at && /^[a-z]/i.test(literal)) {
          text += prefix.trimEnd() + '\n' + (/^(AND|OR)$/i.test(literal) ? '  ' : '');
          line++;
        } else text += prefix;
        text += literal;
        pos += literal.length;
      }
    }
  const end = original.slice(last);
  paired = paired && end === sql.slice(pos) && slots.length === parts.length;
  const values = parts.map((raw, i) => {
    const parsed = /^([\s\S]*)\(([\w.$]+)\)$/.exec(raw);
    return {
      raw,
      value: parsed?.[1] ?? raw,
      type: parsed?.[2] ?? (raw === 'null' ? 'NULL' : '未识别'),
      slot: paired ? slots[i] : undefined,
    };
  });
  return { paired, text: paired ? text + end : sql, values };
}
