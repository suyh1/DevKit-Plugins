import { parseCsv } from 'devkit:practical';

export type RecordRange = { line: number; last: number; from: number };
type Row = Record<string, unknown>;
export function fields(value: unknown): Row {
  return value && typeof value === 'object' ? (value as Row) : { 值: value };
}

export function samples(text: string, format: string) {
  const ranges: RecordRange[] = [];
  let records: unknown[];
  if (format === 'csv') {
    // A quoted field can span physical lines. Use the same CSV reader as the host.
    const lines: [number, number][] = [];
    const [headers, ...rows] = parseCsv(
      text,
      ',',
      true,
      Number.MAX_SAFE_INTEGER,
      (line: number, last: number) => lines.push([line, last]),
    ) as string[][];
    records = rows.map((row) => Object.fromEntries(headers.map((name, i) => [name, row[i] ?? ''])));
    const offsets = [0];
    for (const m of text.replace(/\r\n?/g, '\n').matchAll(/\n/g)) offsets.push(m.index! + 1);
    for (let i = 0; i < records.length; i++) {
      const [line, last] = lines[i + 1] ?? [i + 2, i + 2];
      ranges.push({ line, last, from: offsets[line - 1] ?? 0 });
    }
  } else {
    const value = JSON.parse(text);
    records = Array.isArray(value) ? value : [value];
    // Scan only top-level array boundaries. Quoted commas and nested records stay together.
    const source = text.replace(/\r\n?/g, '\n');
    let line = 1,
      depth = 0,
      quoted = false,
      start: RecordRange | undefined;
    for (let i = 0; i < source.length; i++) {
      const char = source[i];
      if (quoted) {
        if (char === '\\') i++;
        else if (char === '"') quoted = false;
        continue;
      }
      if (char === '\n') {
        line++;
        continue;
      }
      if (depth === 1 && (char === ',' || char === ']') && start) {
        ranges.push(start);
        start = undefined;
      } else if (depth === 1 && char !== ' ' && char !== '\t' && char !== ']') {
        start ??= { line, last: line, from: i };
        start.last = line;
      }
      if (start && depth > 1) start.last = line;
      if (char === '"') quoted = true;
      else if (char === '[' || char === '{') depth++;
      else if (char === ']' || char === '}') depth--;
    }
  }
  const keys = records.map((record) => JSON.stringify(record).toLocaleLowerCase());
  return { records, ranges, keys };
}

export function sampleColumns(records: unknown[]) {
  const names = new Set<string>();
  for (const record of records) {
    for (const field of Object.keys(fields(record))) names.add(field);
  }
  const all = [...names];
  const id = all.find((k) => k.toLowerCase() === 'id');
  const titles = id ? [id, ...all.filter((k) => k !== id)] : all;
  const columns = titles.slice(0, 12).map((name) => {
    const values = records
      .slice(0, 25)
      .map((record) => {
        const row = fields(record);
        return Object.hasOwn(row, name) ? row[name] : undefined;
      })
      .filter((v) => v != null);
    const boolean =
      values.length > 0 && values.every((v) => typeof v === 'boolean' || v === 'true' || v === 'false');
    const long = /mail|邮箱/i.test(name) || values.some((v) => typeof v === 'string' && v.length > 18);
    return { name, width: long ? 260 : boolean ? 82 : name === id ? 84 : 122 };
  });
  return { columns, count: all.length };
}

export function valueText(value: unknown) {
  return typeof value === 'string' ? value : (JSON.stringify(value) ?? '');
}
