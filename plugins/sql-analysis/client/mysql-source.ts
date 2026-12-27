// Only follow components written by the plan reader. Never run JSON path as code.
export function mysqlKeys(path: string) {
  if (!path.startsWith('$') || path.length < 2) return;
  const keys: string[] = [];
  const token = /\.([a-zA-Z_]\w*)|\[(\d+|"(?:[^"\\]|\\.)*")\]/y;
  let i = 1;
  while (i < path.length) {
    token.lastIndex = i;
    const match = token.exec(path);
    if (!match) return;
    try {
      keys.push(match[1] ?? (match[2].startsWith('"') ? JSON.parse(match[2]) : match[2]));
    } catch {
      return;
    }
    i = token.lastIndex;
  }
  return keys;
}
export function mysqlSource(root: unknown, path: string) {
  const keys = mysqlKeys(path);
  if (!keys) return '';
  let value = root;
  for (const key of keys) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) return '';
    value = (value as Record<string, unknown>)[key];
  }
  const text = JSON.stringify(value, null, 2);
  return text.length > 8000 ? text.slice(0, 8000) + '…（已截取，请按路径查阅完整输入）' : text;
}

export function accessTree(rows: string[][]) {
  const levels: string[] = [];
  const nodes = rows.map(([path, title, table, access, key, count, percent, sort, raw], index) => {
    while (
      levels.length &&
      !path.startsWith(levels[levels.length - 1] + '.') &&
      !path.startsWith(levels[levels.length - 1] + '[')
    )
      levels.pop();
    const parents = levels.slice();
    levels.push(path);
    const subscript = path.match(/\[\d+\]/g)?.at(-1);
    const label = title.trim();
    const needle = [path, table, access, label, key].join(' ').toLowerCase();
    return { path, parents, subscript, label, table, access, key, count, percent, sort, raw, index, needle };
  });
  const byPath = new Map(nodes.map((n) => [n.path, n]));
  const parents = new Set(nodes.flatMap((n) => n.parents));
  const leaves = nodes.filter((n) => n.table || !parents.has(n.path));
  // The same list parent can occur once per array element in the CSV.
  // Collapse its repeated structural label only in the path navigator.
  const branches = new Set([...parents].map((key) => key.replace(/\[\d+\]$/, '')));
  return { nodes, byPath, leaves, count: branches.size + leaves.filter((n) => !parents.has(n.path)).length };
}
