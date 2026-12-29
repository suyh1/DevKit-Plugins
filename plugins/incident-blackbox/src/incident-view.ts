export type SnapshotMeta = {
  id: string;
  title: string;
  severity: 'P1' | 'P2' | 'P3' | 'info';
  project: string;
  capturedAt: string;
  capturedBy: string;
  eventCount?: number;
  serviceCount: number;
  monitorCount: number;
  portCount: number;
};
export type TimelineEvent = {
  timeBasis?: string;
  id: string;
  at: string;
  alignedAt: string;
  shiftMs: number;
  source: string;
  level: string;
  message: string;
};
export type SnapshotDetail = {
  reviewedAt?: string;
  id: string;
  title: string;
  severity: 'P1' | 'P2' | 'P3' | 'info';
  project: string;
  rootCause: string;
  capturedAt: string;
  capturedBy: string;
  host: { hostname: string; platform: string; arch: string; node: string };
  clockOffsets: Record<string, number>;
  timeline: TimelineEvent[];
  annotations: { id: string; at: string; author: string; tag: string; text: string }[];
  coverage?: { ports?: number; incidents?: number; events?: number };
  sections: {
    services: { id: string; name: string; kind: string; running: boolean; pid: number }[];
    nginx: { id: string; name: string; running: boolean; mainConfig: string }[];
    monitors: { id: string; name: string; target: string; status: string; latencyMs: number | null; samples?: Point[] }[];
    containers: { id: string; name: string; image: string; state: string; status: string }[];
    ports: { protocol: string; address: string; port: number; pid: number; process: string }[];
    envSets: { name: string; env: string; project: string; keys: { key: string; secret: boolean }[] }[];
    logSnippets: { source: string; text: string }[];
  };
};

export type Review = { id: string; basedOn?: string; rootCause?: string; note: string; tag: string; eventId?: string };

export type Point = { at: string; elapsed: number; ok: boolean };
export const dateText = (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false });
export const timeText = (value: string | number) => new Date(value).toLocaleTimeString('zh-CN', { hour12: false });
export const filename = (title: string, suggested: string, bundle: boolean) => {
  const part = title
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '-')
    .trim()
    .slice(0, 48);
  const tail = suggested.replace(/^(故障快照|故障复盘)-/, '');
  return [bundle ? '故障离线包' : '故障复盘', part, tail].filter(Boolean).join('-');
};
export function latencySeries(points: Point[], offset: number, selected?: TimelineEvent) {
  // Only render evidence already present in the selected snapshot. The
  // standard capture contains just the last observation, never a series.
  if (!Array.isArray(points) || points.length < 3 || points.some((p) => !p || typeof p.ok !== 'boolean' || typeof p.at !== 'string')) return;
  const times = points.map((point) => Date.parse(point.at) + offset);
  if (
    times.some(
      (ms, i) => !Number.isFinite(ms) || (i > 0 && ms <= times[i - 1]) || !Number.isFinite(points[i].elapsed) || points[i].elapsed < 0,
    )
  )
    return;
  const gaps = times.slice(1).map((at, i) => at - times[i]).sort((a, b) => a - b);
  const cadence = gaps[Math.floor((gaps.length - 1) / 2)];
  if (gaps[gaps.length - 1] > 2 * cadence) return;
  const start = times[0],
    end = times[times.length - 1];
  const peak = Math.max(...points.map((p) => p.elapsed));
  const x = (t: number) => (1000 * (t - start)) / (end - start);
  const data = points.map(({ elapsed, ok }, i) => ({
    at: times[i],
    x: x(times[i]),
    y: 92 - (84 * elapsed) / Math.max(peak, 1),
    elapsed,
    ok,
  }));
  const recovery = data.filter((point, i) => i > 0 && !data[i - 1].ok && point.ok).at(-1);
  const eventTime = Date.parse(selected?.alignedAt ?? '');
  const marker = eventTime >= start && eventTime <= end ? x(eventTime) : null;
  return { data, peak, marker, recovery, start, end };
}
