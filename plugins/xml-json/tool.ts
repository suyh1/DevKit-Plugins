import { SaxesParser } from 'saxes';
import { register } from '../../sdk/tool';
type Element = { kind: 'element'; name: string; attributes: Record<string, string>; children: Xml[] };
type Xml =
  | Element
  | { kind: 'comment' | 'text' | 'cdata'; value: string }
  | { kind: 'instruction'; target: string; value: string };
const escape = (v: string) =>
  v
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\r', '&#13;');
function parse(input: string) {
  const stack: Element[] = [],
    doc: Xml[] = [];
  let count = 0;
  const parser = new SaxesParser({ xmlns: true });
  function push(n: Xml) {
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
function simple(node: Element): unknown {
  const grouped: Record<string, unknown> = Object.create(null);
  if (Object.keys(node.attributes).length) grouped['@'] = node.attributes;
  let text = '';
  for (const x of node.children) {
    if (x.kind === 'text' || x.kind === 'cdata') text += x.value;
    if (x.kind === 'element') {
      const list = (grouped[x.name] ??= []) as unknown[];
      list.push(simple(x));
    }
  }
  if (!Object.keys(grouped).length) return text;
  if (text) grouped['#text'] = text;
  return grouped;
}
function object(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}
function expand(name: string, value: unknown, depth = 0, budget={left:30000}): Element {
  if(--budget.left<0)throw Error('结构超过 3 万节点。');
  if (depth > 64) throw Error('嵌套过深。');
  const el: Element = { kind: 'element', name, attributes: {}, children: [] };
  if (typeof value === 'string') {
    if(value && --budget.left<0)throw Error('结构超过 3 万节点。');
    el.children.push({ kind: 'text', value });
    return el;
  }
  if (!object(value)) throw Error('简化模式要求文本使用字符串，子元素使用数组。');
  for (const [k, v] of Object.entries(value)) {
    if (k === '@' && object(v)) el.attributes = v as Record<string, string>;
    else if (k === '#text' && typeof v === 'string') el.children.push({ kind: 'text', value: v });
    else if (Array.isArray(v) && !['@', '#text'].includes(k))
      for (const child of v) el.children.push(expand(k, child, depth + 1,budget));
    else throw Error('简化模式下子元素使用数组，属性放在 @ 对象，文本放在 #text。');
  }
  return el;
}
function name(v: string) {
  if (typeof v !== 'string' || !v || v.length > 256 || /[\s<>"'/?=]/.test(v)) throw Error('XML 名称无效。');
  return v;
}
function render(x: Xml, depth = 0): string {
  if (depth > 64) throw Error('嵌套过深。');
  if (x.kind === 'element' && object(x.attributes) && Array.isArray(x.children)) {
    const attrs = Object.entries(x.attributes)
      .map(
        ([k, v]) => ' ' + name(k) + '="' + escape(v).replaceAll('\t', '&#9;').replaceAll('\n', '&#10;') + '"',
      )
      .join('');
    return (
      '<' +
      name(x.name) +
      attrs +
      '>' +
      x.children.map((n) => render(n, depth + 1)).join('') +
      '</' +
      x.name +
      '>'
    );
  }
  if ('value' in x && typeof x.value === 'string') {
    if (x.kind === 'text') return escape(x.value);
    if (x.kind === 'comment' && !x.value.includes('--')) return '<!--' + x.value + '-->';
    if (x.kind === 'cdata' && !x.value.includes(']]>')) return '<![CDATA[' + x.value + ']]>';
    if (x.kind === 'instruction' && !x.value.includes('?>') && x.target.toLowerCase() !== 'xml')
      return '<?' + name(x.target) + ' ' + x.value + '?>';
  }
  throw Error('节点种类或内容无效。');
}
export function convert(input: string, direction = 'xml', mode = 'tree') {
  if (input.length > 600000) throw Error('请缩小到 60 万字符内。');
  const compact = mode === 'simple';
  if (direction === 'xml') {
    const doc = parse(input),
      root = doc.find((x): x is Element => x.kind === 'element')!;
    const result=compact ? { [root.name]: simple(root) } : doc;
    const formatted=JSON.stringify(result,null,2);
    return formatted.length>3_000_000 ? JSON.stringify(result) : formatted;
  }
  const data: unknown = JSON.parse(input);
  const nodes =
    compact && object(data) && Object.keys(data).length === 1
      ? [expand(Object.keys(data)[0], Object.values(data)[0])]
      : data;
  if (!Array.isArray(nodes)) throw Error('简化模式要求唯一根节点，结构模式要求节点数组。');
  const out = nodes.map((n) => render(n)).join('');
  parse(out);
  return out;
}
register(['xml-json'], ({ input, options: o }) => {
  const output = convert(input, o.direction, o.mode);
  return JSON.stringify({
    summary: '转换完成 · ' + output.length + ' 字符',
    preview: output.slice(0, 8000),
    message: (o.mode==='simple'?'简化模式按元素名分组，混排顺序、注释和 CDATA 类型不会保留。':'')+'预览最多 8000 字符。保留节点语义，不保留字节级空白、引号与 XML 声明。',
    export: output,
    extension: o.direction === 'json' ? 'xml' : 'json',
  });
});
