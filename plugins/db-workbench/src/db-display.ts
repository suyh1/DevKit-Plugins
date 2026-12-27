export type KeyInfo = { key: string; type: string; ttl: number };
export function duration(ttl: number) {
  if (ttl === -1) return '永不过期';
  if (ttl === -2) return '已失效';
  if (!Number.isFinite(ttl) || ttl < 0) return '未知';
  if (ttl < 60) return ttl + ' 秒';
  const minutes = Math.floor(ttl / 60);
  if (minutes < 60) return minutes + ' 分' + (ttl % 60 ? ' ' + (ttl % 60) + ' 秒' : '');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + ' 小时' + (minutes % 60 ? ' ' + (minutes % 60) + ' 分' : '');
  return Math.floor(hours / 24) + ' 天' + (hours % 24 ? ' ' + (hours % 24) + ' 小时' : '');
}
export function mergeKeys(before: KeyInfo[] = [], items: KeyInfo[] = []) {
  // A Redis SCAN cursor may legitimately revisit an earlier key.
  const byKey = new Map(before.map((item) => [item.key, item]));
  for (const item of items) byKey.set(item.key, item);
  return [...byKey.values()];
}
export function csvRows(columns: string[], rows: string[][]) {
  const safe = (cell: string) => (/^\s*[=+\-@]/.test(cell) && !/^[+-]?\d+(?:\.\d+)?$/.test(cell) ? "'" + cell : cell);
  return [columns, ...rows].map((row) => row.map(safe));
}
