// Give immediate feedback before asking the host to contact any machines.
// The host independently verifies the complete schema for all API callers.
export function parseBaseline(text: string): unknown {
  if (new TextEncoder().encode(text).byteLength > 2 * 1024 * 1024) throw Error('基线文件不得超过 2 MiB。');
  let value;
  try { value = JSON.parse(text); }
  catch { throw Error('导入内容不是有效的基线 JSON 文件。'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('离线基线应为 JSON 对象。');
  for (const key of ['schemaVersion', 'version']) {
    if (Object.hasOwn(value, key) && value[key] !== 1) throw Error(`离线基线 ${key} 仅支持版本 1。`);
  }
  for (const field of ['metrics', 'envHashes', 'files']) {
    const entries = value[field];
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) throw Error(`离线基线 ${field} 必须是对象。`);
    for (const [name, item] of Object.entries(entries)) {
      if (typeof item !== 'string') throw Error(`离线基线 ${field}.${name.slice(0, 80)} 必须为文本。`);
    }
  }
  return value;
}
