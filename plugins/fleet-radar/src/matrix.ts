export type AvailableHost = { id: string; name: string; address: string; kind: 'local' | 'ssh' };
export type RadarProfile = {
  id: string;
  name: string;
  hostIds: string[];
  referenceHostId: string;
  envKeys: string[];
  watchDir: string;
  updatedAt: string;
};
export type DriftRow = {
  key: string;
  label: string;
  category: string;
  status: 'match' | 'drift' | 'missing' | 'warn';
  values: Record<string, string>;
  reasons?: Record<string, string>;
};
export type RadarScan = {
  id: string;
  profileId: string;
  profileName: string;
  scannedAt: string;
  hosts: { id: string; name: string; address: string; reachable: boolean; error: string }[];
  matrix: { referenceId: string; rows: DriftRow[]; driftCount: number };
};
export type ScanSummary = Pick<RadarScan, 'id' | 'profileId' | 'profileName' | 'scannedAt'> & {
  summary: true;
  matrix: { driftCount: number };
};
export type HistoryItem = RadarScan | ScanSummary;

export const statusLabel: Record<DriftRow['status'], { text: string; tone?: string }> = {
  match: { text: '一致', tone: 'ok' },
  drift: { text: '漂移', tone: 'warn' },
  missing: { text: '缺失', tone: 'danger' },
  warn: { text: '告警', tone: 'danger' },
};

export type Host = RadarScan['hosts'][number];
export function safeValue(row: DriftRow, id: string) {
  const value = row.values[id] ?? '';
  if (!row.key.startsWith('env:') || !value || value === '不可达' || value === 'MISSING') return value;
  return /^(?:SET#)?[a-f0-9]{8,64}$/i.test(value) ? value : '指纹格式异常';
}
export function evidence(row: DriftRow, h: Host, ref: string) {
  if (!h.reachable) return { status: 'warn', value: '不可达', reason: h.error || '主机不可达' };
  const raw = safeValue(row, h.id);
  const reason = row.reasons?.[h.id] || '';
  if (raw === 'MISSING' || !raw || /未找到|不存在|未测量|缺少/.test(reason))
    return { status: 'missing', value: raw === 'MISSING' || !raw ? '缺失' : raw, reason: reason || '缺少数据' };
  const inferred = !row.reasons && row.status !== 'match' && raw !== safeValue(row, ref);
  const status = raw === '指纹格式异常' ? 'warn' : inferred || reason === '与基准不同' ? 'drift' : reason ? 'warn' : 'match';
  return { status, value: raw, reason };
}
export function matrixHosts(scan: RadarScan) {
  const { referenceId } = scan.matrix;
  return [...scan.hosts.filter((h) => h.id === referenceId), ...scan.hosts.filter((h) => h.id !== referenceId)];
}
export function displayDigest(value: string) {
  return value.startsWith('SET#') ? value.slice(4) : value;
}
export function filterMatrix(rows: DriftRow[], onlyDrift: boolean, query: string) {
  const term = query.trim().toLowerCase();
  return rows.filter(
    (r) => (!onlyDrift || r.status !== 'match') && [r.label, r.category, r.key].join(' ').toLowerCase().includes(term),
  );
}
