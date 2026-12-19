// The CLI already bounds stdout. Count every record but only construct cells
// for the requested prefix, including the query header when present.
export function parsePgCsv(text, limit = Infinity) {
  const rows = [];
  let total = 0, row = [], cell = '', quoted = false, start = 0;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        if (total < limit) cell += '"';
        index++;
      } else quoted = !quoted;
    } else if (!quoted && (char === '\n' || char === '\r' && text[index + 1] === '\n')) {
      if (total < limit) {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      }
      total++;
      if (char === '\r') index++;
      start = index + 1;
    } else if (total < limit) {
      if (!quoted && char === ',') { row.push(cell); cell = ''; }
      else cell += char;
    }
  }
  if (start < text.length) {
    if (total < limit) { row.push(cell); rows.push(row); }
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
