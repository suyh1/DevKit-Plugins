import { describe, expect, it } from 'vitest';
import { latencySeries, filename, type TimelineEvent } from './incident-view';

describe('incident time alignment', () => {
  const samples = [120, 2400, 150].map((elapsed, i) => ({ at: new Date(1000 * i).toISOString(), elapsed, ok: i !== 1 }));
  const event = (n: number) => ({ alignedAt: new Date(n).toISOString() }) as TimelineEvent;
  it('projects the peak, recovery and selected time in the same clock', () => {
    const curve = latencySeries(samples, 650, event(1650));
    expect(curve?.marker).toBe(500);
    expect(curve?.peak).toBe(2400);
    expect(curve?.recovery?.at).toBe(2650);
    expect(latencySeries(samples, 650, event(0))?.marker).toBeNull();
  });
  it('does not fabricate missing, unordered or invalid measurements', () => {
    expect(latencySeries(samples.slice(1), 0)).toBeUndefined();
    expect(latencySeries([...samples].reverse(), 0)).toBeUndefined();
    expect(latencySeries([...samples, { ...samples[2], at: new Date(24000).toISOString() }], 0)).toBeUndefined();
    expect(latencySeries([...samples, { ...samples[2], elapsed: NaN }], 0)).toBeUndefined();
  });
  it('keeps title and extension, distinguishing offline files from reports', () => {
    expect(filename('支付:/异常', '故障复盘-2026.md', false)).toBe('故障复盘-支付-异常-2026.md');
    expect(filename('支付:/异常', '故障快照-2026.json', true)).toBe('故障离线包-支付-异常-2026.json');
  });
});
