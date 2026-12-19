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

// The extension contract gives us text, not xterm's cell array. Use a
// grapheme boundary for combining marks and full-width CJK characters.
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
export function cellRange(line: string, match: LineMatch) {
  let start = 0, end = 0;
  for (const {segment,index} of graphemes.segment(line)) {
    if (index >= match.column + match.length) break;
    const width = /^[\u1100-\u115f\u2329\u232a\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe6f\uff01-\uff60\uffe0-\uffe6\u{20000}-\u{3fffd}\p{Emoji_Presentation}]/u.test(segment) ? 2 : 1;
    end += width;
    if (index + segment.length <= match.column) start = end;
  }
  return {column:start,length:Math.max(1,end-start)};
}

export function cachedSearch() {
  let previous: string[] = [], keyword = '', hits: LineMatch[] = [];
  return (lines: string[], query: string) => {
    let prefix = 0;
    if (keyword === query)
      while (prefix < lines.length && lines[prefix] === previous[prefix]) prefix++;
    if (prefix !== lines.length || prefix !== previous.length) {
      const changed = findLines(lines.slice(prefix), query);
      hits = hits.filter(hit => hit.row < prefix).concat(changed.map(hit => ({...hit,row:hit.row + prefix})));
    }
    keyword = query;
    previous = lines;
    return hits;
  };
}

export function stepLine(found: LineMatch[], row: number, step: -1 | 1) {
  if (!found.length) return -1;
  let lo = 0, hi = found.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (step > 0 ? found[mid].row <= row : found[mid].row < row) lo = mid + 1;
    else hi = mid;
  }
  return step > 0 ? lo % found.length : (lo || found.length) - 1;
}
