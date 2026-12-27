import { validField, type Rule } from '../mock-request.mjs';

export const sources = { query: '查询参数', path: '路径参数', header: '请求头', body: 'JSON 正文' };

export function exampleRequest(method: string, pattern: string, rules: Rule[]) {
  const query = new URLSearchParams();
  const path = new Map<string, string>();
  const headers = [];
  const body: Record<string, unknown> = Object.create(null);
  // Untrusted draft values are data. Never interpolate CRLF into a request head.
  for (const { source, key, value } of rules) {
    if (!validField(source, key)) continue;
    if (source === 'path') path.set(key, value);
    if (source === 'query') query.append(key, value);
    if (source === 'header') headers.push(key + ': ' + value.replace(/[\r\n]/g, ' '));
    if (source === 'body') {
      const parts = key.split('.');
      let parent = body;
      for (const segment of parts.slice(0, -1)) {
        const child = parent[segment];
        if (!child || typeof child !== 'object') parent[segment] = Object.create(null);
        parent = parent[segment] as Record<string, unknown>;
      }
      parent[parts.at(-1)!] = value;
    }
  }
  const route = pattern.replace(
    /\/(?:\{(\w+)\}|:(\w+))(?=\/|$)/g,
    (_, a, b) => '/' + encodeURIComponent((path.get(a || b) ?? '1').replace(/[\uD800-\uDFFF]/gu, '\uFFFD')),
  );
  const lines = [method + ' ' + route.replace(/[\r\n]/g, '') + (query.size ? '?' + query : ''), ...headers];
  if (Object.keys(body).length) {
    if (!headers.some((value) => /^content-type:/i.test(value))) lines.push('Content-Type: application/json');
    lines.push('', JSON.stringify(body, null, 2));
  }
  return lines.join('\n');
}
