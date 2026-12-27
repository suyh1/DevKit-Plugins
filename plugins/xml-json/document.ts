import { SaxesParser } from 'saxes';
export type Element = { kind: 'element'; name: string; attributes: Record<string, string>; children: Xml[] };
export type Xml =
  | Element
  | { kind: 'comment' | 'text' | 'cdata'; value: string }
  | { kind: 'instruction'; target: string; value: string };
export function parse(input: string, lines?: WeakMap<Xml, number>) {
  const stack: Element[] = [],
    doc: Xml[] = [];
  let count = 0;
  const parser = new SaxesParser({ xmlns: true });
  let openingLine = 1;
  if (lines)
    parser.on('opentagstart', () => {
      openingLine = parser.line - (input[parser.position - 1] === '\n' ? 1 : 0);
    });
  function push(n: Xml) {
    if (lines) {
      if (n.kind === 'element') lines.set(n, openingLine);
      else {
        const content = n.kind === 'text' ? n.value.trimStart() : n.value;
        lines.set(n, Math.max(1, parser.line - (content.match(/\n/g)?.length ?? 0)));
      }
    }
    if (++count > 30000 || stack.length >= 64) throw Error('结构超过 64 层或 3 万节点。');
    (stack.at(-1)?.children ?? doc).push(n);
  }
  parser.on('doctype', () => {
    throw Error('禁止 DTD 与实体声明。');
  });
  parser.on('opentag', (t) => {
    const el: Element = {
      kind: 'element',
      name: t.name,
      attributes: Object.fromEntries(Object.entries(t.attributes).map(([k, a]) => [k, a.value])),
      children: [],
    };
    push(el);
    stack.push(el);
  });
  parser.on('closetag', () => {
    stack.pop();
  });
  parser.on('comment', (value) => push({ kind: 'comment', value }));
  parser.on('text', (value) => push({ kind: 'text', value }));
  parser.on('cdata', (value) => push({ kind: 'cdata', value }));
  parser.on('processinginstruction', (e) => push({ kind: 'instruction', target: e.target, value: e.body }));
  parser.write(input).close();
  return doc;
}
