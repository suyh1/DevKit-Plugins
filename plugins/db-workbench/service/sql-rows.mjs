// The CLI already bounds stdout. Count every record but only construct cells
// for the requested prefix, including the query header when present.
export function parsePgCsv(text, limit = Infinity) {
  const rows = [];
  let total = 0, row = [], quoted = false, start = 0, field = 0;
  function endField(end) {
    if (total >= limit) return;
    // psql encloses a field in quotes and doubles literal quotes. Slice
    // contiguous spans instead of constructing a chain of one-char strings.
    const cell = text[field] === '"'
      ? text.slice(field + 1, text[end - 1] === '"' ? end - 1 : end).replaceAll('""', '"')
      : text.slice(field, end);
    row.push(cell);
  }
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') index++;
      else quoted = !quoted;
    } else if (!quoted && (char === '\n' || char === '\r' && text[index + 1] === '\n')) {
      if (total < limit) {
        endField(index);
        rows.push(row);
        row = [];
      }
      total++;
      if (char === '\r') index++;
      start = field = index + 1;
    } else if (!quoted && char === ',' && total < limit) {
      endField(index);
      field = index + 1;
    }
  }
  if (start < text.length) {
    if (total < limit) { endField(text.length); rows.push(row); }
    total++;
  }
  return { rows, total };
}

export function parseMysqlRows(text, limit = Infinity) {
  const escaped = { n: '\n', t: '\t', r: '\r', '0': '\0', '\\': '\\' };
  const rows = [];
  let total = 0;
  for (let start = 0; start < text.length; total++) {
    const lf = text.indexOf('\n', start);
    const end = lf === -1 ? text.length : lf;
    if (total < limit) {
      const line = text.slice(start, lf !== -1 && text[end - 1] === '\r' ? end - 1 : end);
      rows.push(line.split('\t').map(value => value.replace(/\\([ntr0\\])/g, (_, char) => escaped[char])));
    }
    start = end + 1;
  }
  return { rows, total };
}

export function queryPreview(text, postgres) {
  const { rows: [columns = [], ...rows], total } = (postgres ? parsePgCsv : parseMysqlRows)(text, 501);
  return { columns, rows, total: Math.max(0, total - 1), truncated: total > 501 };
}
