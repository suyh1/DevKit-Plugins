export type LineMatch = { row: number; column: number; length: number };

export function findLines(lines: string[], query: string) {
  if (!query) return [];
  const needle = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu');
  const found: LineMatch[] = [];
  lines.forEach((line, row) => {
    const match = needle.exec(line);
    if (match) found.push({ row, column: match.index, length: match[0].length });
  });
  return found;
}

export function stepLine(found: LineMatch[], row: number, step: -1 | 1) {
  if (!found.length) return -1;
  if (step > 0) {
    const next = found.findIndex(match => match.row > row);
    return next === -1 ? 0 : next;
  }
  for (let index = found.length - 1; index >= 0; index--)
    if (found[index].row < row) return index;
  return found.length - 1;
}
