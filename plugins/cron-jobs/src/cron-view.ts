export type CronJob = {
  id: string;
  name: string;
  schedule: string;
  timezone: string;
  command: string;
  cwd: string;
  project: string;
  timeoutSec: number;
  enabled: boolean;
  pausePending?: boolean;
  scheduleError?: string;
  running: boolean;
  nextRunAt: string;
  lastRunAt: string;
  lastStatus: string;
};
export type RunRecord = {
  id: string;
  jobId: string;
  jobName: string;
  trigger: string;
  startedAt: string;
  status: string;
  exitCode: number | null;
  durationMs: number;
  output?: string;
};

export type CronSnapshot = {
  hostTimezone?: string;
  jobs: CronJob[];
  history: RunRecord[];
  pauseWarning?: string;
  historyWarning?: string;
};

export const runStates: Record<string, string> = {
  idle: '尚未执行',
  running: '执行中',
  success: '成功',
  failed: '失败',
  timeout: '已超时',
  cancelled: '已停止',
};

export function activeJob(job: CronJob) {
  return job.enabled && !job.pausePending && !job.scheduleError;
}
export function failed(status: string) {
  return status === 'failed' || status === 'timeout';
}
export function visibleJobs(jobs: CronJob[], query: string, state: string) {
  const text = query.trim().toLowerCase();
  return jobs.filter((job) => {
    if (text && ![job.name, job.project, job.schedule, job.timezone].join(' ').toLowerCase().includes(text)) return false;
    if (state === 'failed') return failed(job.lastStatus) || !!job.scheduleError;
    if (state === 'running') return job.running;
    if (state === 'enabled') return activeJob(job);
    // A failed save stops this process only. It is not a persisted pause.
    if (state === 'paused') return !job.enabled && !job.pausePending;
    return true;
  });
}
export function byJob(records: RunRecord[]) {
  const groups = new Map<string, RunRecord[]>();
  for (const r of records) {
    const group = groups.get(r.jobId) ?? [];
    group.push(r);
    groups.set(r.jobId, group);
  }
  return groups;
}
export function arrange(width: number, height: number, count: number) {
  const columns = width >= 1280 ? (count === 3 ? 3 : 4) : width >= 960 ? 3 : width >= 590 ? 2 : 1;
  const rows = columns >= 3 && height >= 977 ? 3 : columns === 1 ? 4 : 2;
  return { columns, size: columns * rows };
}
export const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
export function planZone(timezone: string, hostTimezone?: string) {
  return timezone || '跟随主机 · ' + (hostTimezone || '时区未知');
}

export function scheduleTimes(times: string[], plan: string, local = zone) {
  function clock(timeZone: string) {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'shortOffset',
    });
  }
  const display = clock(local);
  let schedule: Intl.DateTimeFormat | undefined;
  try {
    if (plan) schedule = clock(plan);
  } catch {
    // The host can have a newer IANA database. Never substitute the viewer's zone.
  }
  return times.map((iso) => {
    const date = new Date(iso);
    const localTime = display.format(date);
    const planTime = schedule?.format(date);
    return { iso, localTime, planTime, differentDay: !!planTime && localTime.split(' ')[0] !== planTime.split(' ')[0] };
  });
}

const short = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export function scheduledTime(job: CronJob) {
  if (job.pausePending) return '临时停调，未保存';
  if (job.scheduleError) return '计划错误';
  if (!job.enabled) return '已暂停';
  return job.nextRunAt && Number.isFinite(Date.parse(job.nextRunAt)) ? short.format(new Date(job.nextRunAt)) : '等待调度';
}
export function localDate(str: string) {
  const d = new Date(str);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}
export function samples(records: RunRecord[]) {
  const recent = records
    .filter((r) => r.status !== 'running' && Number.isFinite(r.durationMs))
    .slice(0, 12)
    .reverse();
  const peak = Math.max(1, ...recent.map((r) => r.durationMs));
  return recent.map((record) => ({ record, height: Math.max(4, Math.round((26 * record.durationMs) / peak)) }));
}
