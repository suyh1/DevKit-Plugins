import { expect, it } from 'vitest';
import { threadIndex, pauses, mavenVersions } from './inspection';

it('links only the holder of the named lock, preserving original lines', () => {
  const raw =
    '"one"\n java.lang.Thread.State: BLOCKED\n at app.wait()\n - waiting to lock <0x01>\n - waiting to lock <0x02>\n"two"\n java.lang.Thread.State: RUNNABLE\n at app.work()\n - locked <0x01>';
  const groups = threadIndex(raw, [
    ['BLOCKED', '1', 'one', '0x01 → two\n0x02 → 未知', 'at app.wait()'],
    ['RUNNABLE', '1', 'two', '', 'at app.work()'],
  ]);
  expect(groups[0].locks[0]).toMatchObject({ target: 1, owner: 'two', waiter: 'one' });
  expect(groups[0].locks[1].target).toBeUndefined();
  expect(groups[1].threads[0].line).toBe(6);
});
it('keeps GC percentiles separate from events and line positions', () => {
  const view = pauses([
    ['3', '0.1', 'Young', '4.321'],
    ['17', '2.1', 'Full', '17.2'],
    ['', '', 'P50', '4.321'],
    ['', '', 'P95', '17.2'],
  ]);
  expect(view.events).toHaveLength(2);
  expect(view.peak).toMatchObject({ line: 17, index: 1, ms: 17.2 });
  expect(view.summary[0]).toContain('4.321');
});
it('preserves original Maven line numbers when scope filters out earlier coordinates', () => {
  const raw =
    '[INFO] demo:app:jar:1.0\n[INFO] +- org.demo:api:jar:2:compile\n[INFO] |  \\- (org.demo:core:jar:1.2:compile - omitted for conflict with 1.0)';
  const [row] = mavenVersions(
    [['org.demo:core:jar:1.2:compile', '2', 'test', 'omitted for conflict with 1.0']],
    raw,
    'conflict',
  );
  expect(row).toMatchObject({ line: 3, version: '1.2', conflict: '1.0', status: '冲突省略' });
});
