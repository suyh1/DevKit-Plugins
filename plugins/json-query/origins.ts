import { search, type ExpressionNode } from '@jmespath-community/jmespath';

// A result of an arbitrary JMESPath expression need not exist in the input.
// Only link direct references and projections whose source can be proven.
// In particular, never search for the first occurrence of a returned ID.
type Path = (string | number)[];
type Ref = { value: unknown; path: Path };
function read(base: Ref, node: ExpressionNode): Ref | undefined {
  const { value, path } = base;
  switch (node.type) {
    case 'Identity':
    case 'Current':
      return base;
    case 'Field':
      if (value && typeof value === 'object' && Object.hasOwn(value, node.name)) {
        return { path: [...path, node.name], value: (value as Record<string, unknown>)[node.name] };
      }
      break;
    case 'Index':
      if (Array.isArray(value)) {
        const key = node.value < 0 ? value.length + node.value : node.value;
        if (key >= 0 && key < value.length) return { value: value[key], path: [...path, key] };
      }
      break;
    case 'Subexpression':
    case 'IndexExpression': {
      const next = read(base, node.left);
      if (next) return read(next, node.right);
    }
  }
}
function matches(root: Ref, ast: ExpressionNode): Ref[] {
  const direct = read(root, ast);
  if (direct) {
    return Array.isArray(direct.value)
      ? direct.value.slice(0, 20).map((value, i) => ({ value, path: [...direct.path, i] }))
      : [direct];
  }
  if (
    ast.type === 'Pipe' &&
    ast.right.type === 'IndexExpression' &&
    ast.right.left.type === 'Identity' &&
    ast.right.right.type === 'Index' &&
    ast.right.right.value >= 0
  ) {
    const target = matches(root, ast.left)[ast.right.right.value];
    return target ? [target] : [];
  }
  if (ast.type !== 'FilterProjection' && ast.type !== 'Projection' && ast.type !== 'Function') return [];
  const from = ast.type === 'Function' ? ast : ast.left.type === 'Flatten' ? ast.left.child : ast.left;
  const list = read(root, from.type === 'Function' && from.name === 'sort_by' ? from.children[0] : from);
  if (!list || !Array.isArray(list.value)) return [];
  // Sorting and filtering preserve object identities. Record the original
  // indexes before applying the projection, so duplicate strings stay distinct.
  const indices = new Map<unknown, number>();
  list.value.forEach((item, index) => indices.set(item, indices.has(item) ? -1 : index));
  const items = search(root.value, ast.type === 'Function' ? ast : { ...ast, right: { type: 'Identity' } });
  if (!Array.isArray(items)) return [];
  const refs: Ref[] = [];
  for (const item of items) {
    const index = indices.get(item);
    if (index === undefined || index < 0) return [];
    const base = { value: item, path: [...list.path, index] };
    const ref = ast.type === 'Function' ? base : read(base, ast.right);
    if (ref && ref.value != null) refs.push(ref);
    if (refs.length === 20) break;
  }
  return refs;
}

function format(path: Path) {
  return (
    path
      .map((part, i) =>
        typeof part === 'number'
          ? `[${part}]`
          : /^[A-Za-z_]\w*$/.test(part)
            ? (i ? '.' : '') + part
            : `[${JSON.stringify(part)}]`,
      )
      .join('') || '@'
  );
}

// The input passed the JSON parser and its nesting limit. Walk token starts
// once to resolve physical lines, including escaped keys and repeated values.
function lines(text: string, paths: Path[]) {
  const tokens = /"(?:[^"\\]|\\.)*"|[{}\[\]\n]|[^\s:,\[\]{}"]+/g;
  const result = paths.map(() => 0);
  let line = 1;
  function next() {
    let token;
    do {
      token = tokens.exec(text)?.[0];
      if (!token) throw Error('unexpected end');
      if (token === '\n') line++;
    } while (token === '\n');
    return token;
  }
  function visit(token: string, wanted: number[], depth: number) {
    for (const i of wanted) if (depth === paths[i].length) result[i] = line;
    if (token !== '{' && token !== '[') return;
    let index = 0;
    for (let item = next(); item !== '}' && item !== ']'; item = next()) {
      const key = token === '{' ? JSON.parse(item) : index++;
      visit(
        token === '{' ? next() : item,
        wanted.filter((i) => paths[i][depth] === key),
        depth + 1,
      );
    }
  }
  visit(
    next(),
    paths.map((_, i) => i),
    0,
  );
  return result;
}

export function origins(input: string, data: unknown, result: unknown, ast: ExpressionNode) {
  try {
    const values = Array.isArray(result) ? result.slice(0, 20) : [result];
    const refs = matches({ value: data, path: [] }, ast);
    if (!refs.length || refs.length !== values.length || refs.some((r, i) => r.value !== values[i])) return;
    const at = lines(
      input,
      refs.map((r) => r.path),
    );
    const predicate = ast.type === 'Pipe' ? ast.left : ast;
    const compare = predicate.type === 'FilterProjection' ? predicate.condition : null;
    const key = compare?.type === 'Comparator' && compare.left.type === 'Field' ? compare.left.name : null;
    return refs.map(({ path }, i) => {
      let index = path.length - 1;
      while (index >= 0 && typeof path[index] !== 'number') index--;
      const parent =
        index < 0
          ? undefined
          : path
              .slice(0, index + 1)
              .reduce<unknown>((value, part) => (value as Record<string | number, unknown>)[part], data);
      const field =
        key && parent && typeof parent === 'object' ? (parent as Record<string, unknown>)[key] : undefined;
      const detail =
        typeof field === 'number' || typeof field === 'boolean' || typeof field === 'string'
          ? key + ' = ' + JSON.stringify(field).slice(0, 80)
          : undefined;
      return { line: at[i], path: format(path).slice(0, 500), detail };
    });
  } catch {
    // Navigation metadata is optional. A computed result still exports verbatim.
    return;
  }
}
