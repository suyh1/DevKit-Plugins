// The original JSON has already been validated in the worker. Locate an
// object in the imported text without executing a JSON path or editing it.
export function objectPosition(source: string, path: string[]) {
  const input = source.replace(/\r\n?/g, '\n');
  const stack: { match: boolean; array: boolean; key?: string; index: number }[] = [];
  const tokens = /"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g;
  for (const token of input.matchAll(tokens)) {
    const part = token[0];
    if (part === '}' || part === ']') {
      stack.pop();
      continue;
    }
    if (part === ',' || part === ':') continue;
    const parent = stack.at(-1);
    if (parent && !parent.array && parent.key === undefined && part[0] === '"') {
      parent.key = parent.match ? JSON.parse(part) : '';
      continue;
    }
    const match =
      !parent || (parent.match && (parent.array ? String(parent.index) : parent.key) === path[stack.length - 1]);
    if (parent) {
      parent.index++;
      parent.key = undefined;
    }
    if (part === '{' || part === '[') {
      if (match && stack.length === path.length) return token.index;
      stack.push({ match: match && stack.length < path.length, array: part === '[', index: 0 });
    }
  }
}

export function pgNodes(rows: string[][]) {
  return rows.map(([path, title, table, ms, cost, expected, actual, ratio, condition, share, loops], index) => {
    const name = title.trim();
    const label = name + (table ? ' · ' + table : '');
    const parts = path.split('.');
    return {
      path,
      name,
      table,
      label,
      ms,
      cost,
      expected,
      actual,
      ratio,
      condition,
      share,
      loops,
      index,
      depth: parts.length - 1,
      parent: parts.slice(0, -1).join('.'),
    };
  });
}
export function pgSource(source: unknown, path: string) {
  const [root, ...branch] = path.split('.').map((x) => Number(x) - 1);
  const keys = Array.isArray(source) ? [String(root), 'Plan'] : ['Plan'];
  for (const part of branch) keys.push('Plans', String(part));
  let current = source;
  for (const key of keys) {
    if (!current || typeof current !== 'object' || !Object.hasOwn(current, key)) return;
    current = (current as Record<string, unknown>)[key];
  }
  if (!current || typeof current !== 'object') return;
  const attributes = Object.entries(current).filter(([key]) => key !== 'Plans');
  const conditions = attributes.filter(([key]) =>
    /(?:Cond|Filter|Key|Method|Strategy|Rows Removed|Cost)/.test(key),
  );
  let json = '';
  try {
    json = JSON.stringify(Object.fromEntries(attributes), null, 2);
  } catch {
    return;
  }
  return { keys, json, conditions };
}
