import { expect, it } from 'vitest';
import { type CronJob, type RunRecord, arrange, byJob, scheduledTime, visibleJobs, samples } from './cron-view';
const job = {
  id: 'a',
  name: '检查数据',
  project: '手机端',
  schedule: '30 2 * * *',
  enabled: false,
  lastStatus: 'failed',
  running: true,
} as CronJob;
it('counts failures independently from paused schedules or active processes', () => {
  for (const filter of ['failed', 'paused', 'running']) expect(visibleJobs([job], '手机', filter)).toHaveLength(1);
  expect(visibleJobs([job], '', 'enabled')).toHaveLength(0);
  expect(scheduledTime(job)).toBe('已暂停');
  const pending = { ...job, enabled: true, pausePending: true };
  expect(scheduledTime(pending)).toBe('临时停调，未保存');
  expect(visibleJobs([pending], '', 'paused')).toHaveLength(0);
  expect(visibleJobs([pending], '', 'enabled')).toHaveLength(0);
  const invalid = { ...job, enabled: true, scheduleError: '时区未知' };
  expect(visibleJobs([invalid], '', 'paused')).toHaveLength(0);
  expect(visibleJobs([invalid], '', 'failed')).toHaveLength(1);
});
it('renders small and large lists with stable row widths', () => {
  expect(arrange(1620, 1080, 16)).toEqual({ columns: 4, size: 12 });
  expect(arrange(1620, 1080, 3).columns).toBe(3);
  expect(arrange(1150, 900, 16).size).toBe(6);
  expect(arrange(820, 720, 16).size).toBe(4);
});
it('maps the actual twelve newest completed records to their own project, oldest first', () => {
  const records = Array.from(
    { length: 16 },
    (_, i) =>
      ({
        jobId: i === 0 ? 'b' : 'a',
        id: String(i),
        jobName: job.name,
        status: i === 1 ? 'running' : 'success',
        durationMs: i,
      }) as RunRecord,
  );
  const groups = byJob(records);
  expect(samples(groups.get('b')!)).toHaveLength(1);
  const bars = samples(groups.get('a')!);
  expect(bars).toHaveLength(12);
  expect(bars[0].record.id).toBe('13');
  expect(bars[11].record.id).toBe('2');
  expect(bars[0].height).toBeGreaterThan(bars[11].height);
  expect(records[0].id).toBe('0');
});
