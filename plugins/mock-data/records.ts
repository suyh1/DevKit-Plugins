import { csv } from '../../sdk/tool';

// JSON.parse checks syntax. Scan the same tokens before duplicate keys can be
// hidden by the last value in an object, including keys with escaped characters.
export function readSample(text: string, length = 300_000, nodes = 8000): unknown {
  if (text.length > length) throw Error('输入最多 ' + length.toLocaleString('en-US') + ' 字符。');
  const parsed: unknown = JSON.parse(text);
  const tokens = text.matchAll(/"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|[{}\[\]:,]/g);
  const keys: (Set<string> | undefined)[] = [];
  for (const { 0: token, index } of tokens) {
    if (token === ':' || token === ',') continue;
    if (token === '}' || token === ']') { keys.pop(); continue; }
    if (token[0] === '"' && keys.at(-1)) {
      let next = index! + token.length;
      while (/\s/.test(text[next])) next++;
      if (text[next] === ':') {
        const key: string = JSON.parse(token);
        if (keys.at(-1)!.has(key)) throw Error('输入有重复字段。');
        keys.at(-1)!.add(key);
        continue;
      }
    }
    if (--nodes < 0 || keys.length > 100) throw Error('输入节点过多或超过 100 层。');
    if (token === '{' || token === '[') keys.push(token === '{' ? new Set() : undefined);
    if (/^-?\d/.test(token)) {
      const value = Number(token);
      if (!Number.isFinite(value) || Number.isInteger(value) && !Number.isSafeInteger(value))
        throw Error('Mock 输入含超出安全数值范围的数字，请改为字符串。');
    }
  }
  return parsed;
}

export function recordsCsv(data: unknown[]) {
  if (!data.every((row): row is Record<string, unknown> => row !== null && typeof row === 'object' && !Array.isArray(row)))
    throw Error('CSV 需要 JSON 对象数组，请调整示例或改用 JSON。');
  const columns = [...new Set(data.flatMap(row => Object.keys(row)))];
  const safe = (value: unknown) => {
    if (typeof value === 'string' && /^\s*[=+\-@]/.test(value)) return "'" + value;
    if (typeof value === 'number' && Number.isInteger(value) && !Number.isSafeInteger(value))
      throw Error('CSV 中存在超出安全精度的数字，请将大整数改为字符串。');
    return value !== null && typeof value === 'object' ? JSON.stringify(value) : value;
  };
  return csv([columns.map(safe), ...data.map(row => columns.map(key => Object.hasOwn(row, key) ? safe(row[key]) : null))]);
}
