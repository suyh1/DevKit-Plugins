import { parse, type Element, type Xml } from './document';

export function inspectXml(input: string) {
  if (!input.trim() || input.length > 600_000) return;
  const lines = new WeakMap<Xml, number>();
  let nodes: Xml[];
  try {
    nodes = parse(input, lines);
  } catch {
    return;
  }
  const counts = { comment: 0, instruction: 0, cdata: 0, mixed: 0 };
  function visit(node: Xml) {
    if (node.kind === 'element') {
      const children = node.children;
      if (
        children.some((c) => c.kind === 'element') &&
        children.some((c) => (c.kind === 'text' || c.kind === 'cdata') && c.value.trim())
      )
        counts.mixed++;
      children.forEach(visit);
    } else if (node.kind !== 'text') counts[node.kind]++;
  }
  nodes.forEach(visit);
  return { nodes, lines, counts };
}

type Source = NonNullable<ReturnType<typeof inspectXml>>;
type Json = string | Json[] | { [key: string]: Json };

// The worker already checked this JSON. Track token starts, never a substring
// search: sibling elements and text values may be identical.
function jsonLines(input: string, root: Json) {
  const positions = new WeakMap<object, number[]>();
  const tokens = /"(?:[^"\\]|\\.)*"|[{}\[\]\n]|[^\s:,\[\]{}"]+/g;
  let line = 1;
  function next() {
    let t;
    do {
      t = tokens.exec(input)?.[0];
      if (t === '\n') line++;
    } while (t === '\n');
    return t;
  }
  function visit(value: Json | undefined, op: string | undefined, depth: number) {
    if (op !== '[' && op !== '{') return;
    // The source may have extra metadata outside the converted nodes. Skip
    // deeply nested extras without recursing or shifting later node offsets.
    if (depth > 145) {
      let balance = 1;
      while (balance) {
        const item = next();
        if (!item) break;
        if (item === '[' || item === '{') balance++;
        if (item === ']' || item === '}') balance--;
      }
      return;
    }
    const lines = [line];
    if (value !== null && typeof value === 'object') positions.set(value, lines);
    if (op === '[') {
      let index = 0;
      for (let token = next(); token && token !== ']'; token = next()) {
        lines.push(line);
        visit(Array.isArray(value) ? value[index++] : undefined, token, depth + 1);
      }
    } else {
      for (let key = next(); key && key !== '}'; key = next()) {
        const field = JSON.parse(key);
        const child =
          value && typeof value === 'object' && !Array.isArray(value) && Object.hasOwn(value, field)
            ? value[field]
            : undefined;
        visit(child, next(), depth + 1);
      }
    }
  }
  visit(root, next(), 0);
  return positions;
}

// A grouped representation has no comment nodes or CDATA distinction. Build
// the preview from the actual grouped JSON and use the matching source sibling
// for navigation. Repeated names remain separate values in array order.
function grouped(value: Json, source?: Source, positions?: WeakMap<object, number[]>) {
  const lines = new WeakMap<Xml, number>();
  function element(name: string, value: Json, original: Element | undefined, line: number): Element {
    const node: Element = { kind: 'element', name, attributes: {}, children: [] };
    lines.set(node, line);
    function text(content: string) {
      const child: Xml = { kind: 'text', value: content };
      const origin = original?.children.find((c) => c.kind === 'text' || c.kind === 'cdata');
      lines.set(child, origin ? (source!.lines.get(origin) ?? line) : line);
      node.children.push(child);
    }
    if (typeof value === 'string') text(value);
    else {
      const siblings = new Map<string, Element[]>();
      for (const c of original?.children ?? [])
        if (c.kind === 'element') {
          const list = siblings.get(c.name) ?? [];
          list.push(c);
          siblings.set(c.name, list);
        }
      for (const [key, children] of Object.entries(value)) {
        if (key === '@') node.attributes = children as Record<string, string>;
        else if (key === '#text') text(children as string);
        else if (Array.isArray(children))
          children.forEach((v, i) => {
            const child = siblings.get(key)?.[i];
            const first = child ? source?.lines.get(child) : positions?.get(children)?.[i + 1];
            node.children.push(element(key, v, child, first ?? line));
          });
      }
    }
    return node;
  }
  const [name, child] = Object.entries(value)[0];
  const original = source?.nodes.find((n): n is Element => n.kind === 'element');
  const first = original
    ? source?.lines.get(original)
    : typeof child === 'object'
      ? positions?.get(child)?.[0]
      : 1;
  return { nodes: [element(name, child, original, first ?? 1)], lines };
}

export function previewTree(input: string, output: string, xml: boolean, simple: boolean, source?: Source) {
  if (xml) {
    if (!source) return;
    return simple ? grouped(JSON.parse(output), source) : source;
  }
  const data = JSON.parse(input);
  const origins = jsonLines(input, data);
  // The original converter accepts ordered arrays even when the simplified
  // option is selected. In that case the array itself is the rendered model.
  if (simple && !Array.isArray(data)) return grouped(data, undefined, origins);
  const nodes: Xml[] = data;
  const lines = new WeakMap<Xml, number>();
  function index(node: Xml) {
    lines.set(node, origins.get(node)?.[0] ?? 1);
    if (node.kind === 'element') node.children.forEach(index);
  }
  nodes.forEach(index);
  return { nodes, lines };
}
