type Location = { title: string; rows: Entry[] };
type Entry = {
  id: number;
  severity: string;
  rule: string;
  line: number;
  pointer: string;
  reason: string;
  hint: string;
};
const decode = (part: string) => part.replaceAll('~1', '/').replaceAll('~0', '~');
const methods = new Set(['get', 'put', 'post', 'delete', 'patch', 'options', 'head', 'trace']);
function heading(pointer: string) {
  const [, section, encoded, operation] = pointer.split('/');
  if (section === 'paths' && encoded) {
    const route = decode(encoded);
    return methods.has(operation) ? operation.toUpperCase() + ' ' + route : route;
  }
  if (section === 'components') return '组件' + (encoded ? ' / ' + decode(encoded) : '');
  return section ? decode(section) : '规范根节点';
}

// Group for reading only. Keep each location's original RFC 6901 spelling
// and preserve the independent export order supplied by the worker.
export function groupRules(rows: [string, string, number, string, string, string][]) {
  const routes = new Map<string, Location>();
  rows.forEach(([severity, rule, line, pointer, reason, hint], id) => {
    const title = heading(pointer);
    const group = routes.get(title) ?? { title, rows: [] as Entry[] };
    group.rows.push({ id, severity, rule, line, pointer, reason, hint });
    routes.set(title, group);
  });
  return Array.from(routes.values());
}
