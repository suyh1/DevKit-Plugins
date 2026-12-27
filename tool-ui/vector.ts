// Read literal tags for viewport, counts and comparison only. No HTML
// insertion, resource resolution, entity expansion or user code execution.
export type SvgTag = {
  name: string;
  attrs: Map<string, string>;
  locations: Map<string, { line: number; offset: number }>;
  offset: number;
  line: number;
};
export function* svgTags(text: string): Generator<SvgTag> {
  let start = 0,
    line = 1,
    counted = 0;
  function lineAt(pos: number) {
    for (; counted < pos; counted++) {
      if (text[counted] === '\n' || (text[counted] === '\r' && text[counted + 1] !== '\n')) line++;
    }
    return line;
  }
  while (start < text.length) {
    const offset = text.indexOf('<', start);
    if (offset < 0) break;
    let close = '>';
    if (text.startsWith('<!--', offset)) close = '-->';
    else if (text.startsWith('<![CDATA[', offset)) close = ']]>';
    else if (text.startsWith('<?', offset)) close = '?>';
    if (close !== '>') {
      const end = text.indexOf(close, offset + 2);
      if (end < 0) break;
      start = end + close.length;
      continue;
    }
    // A quoted attribute can contain a literal '>'.
    let end = offset + 1;
    for (; end < text.length && text[end] !== '>'; end++) {
      const c = text[end];
      if (c === '"' || c === "'") {
        const next = text.indexOf(c, end + 1);
        if (next < 0) return;
        end = next;
      }
    }
    start = end + 1;
    if (end >= text.length || /[!/]/.test(text[offset + 1])) continue;
    const raw = text.slice(offset + 1, end);
    const name = /^[^\s/<>]+/.exec(raw)?.[0];
    if (!name) continue;
    const firstLine = lineAt(offset);
    const locations = new Map<string, { line: number; offset: number }>();
    const attrs = new Map<string, string>();
    for (const m of raw.matchAll(/\s([^\s="'<>/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      attrs.set(m[1], m[2] ?? m[3]);
      const from = offset + 2 + m.index;
      locations.set(m[1], { line: lineAt(from), offset: from });
    }
    yield { name, attrs, line: firstLine, offset, locations };
  }
}

export type Box = { width: number; height: number };
export function svgBox(tag?: SvgTag): Box | undefined {
  if (tag?.name !== 'svg') return;
  const view = tag.attrs
    .get('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  if (view?.length === 4 && view.every(Number.isFinite) && view[2] > 0 && view[3] > 0)
    return { width: view[2], height: view[3] };
  const side = (name: string) => Number(tag.attrs.get(name)?.replace(/px$/i, ''));
  const width = side('width'),
    height = side('height');
  if (width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height)) return { width, height };
}
