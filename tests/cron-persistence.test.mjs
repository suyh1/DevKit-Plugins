import { serviceFixture } from './host-fixture/service.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
const { createCronManager, computeNextRuns } = await serviceFixture('cron-jobs');

const task = { name: '测试', schedule: '* * * * *', command: 'echo history', enabled: false };

test('impossible dates skip calendar scans while weekday alternatives, leap days and DST remain valid', t => {
  const start = Date.parse('2026-03-01T00:00:00+08:00');
  const parts = t.mock.method(Intl.DateTimeFormat.prototype, 'formatToParts');
  assert.throws(() => computeNextRuns('0 0 31 2 *', 'Asia/Shanghai', 6, start), /不存在/);
  assert.equal(parts.mock.callCount(), 0);
  parts.mock.restore();
  assert.deepEqual(computeNextRuns('0 0 31 2 1', 'Asia/Shanghai', 1, start), ['2027-01-31T16:00:00.000Z']);
  const leap = computeNextRuns('0 0 29 2 *', 'UTC', 6, Date.parse('2096-03-01T00:00:00Z'));
  assert.deepEqual(leap.map(iso => iso.slice(0, 10)),
    ['2104-02-29', '2108-02-29', '2112-02-29', '2116-02-29', '2120-02-29', '2124-02-29']);
  assert.deepEqual(computeNextRuns('30 2 * * *', 'America/New_York', 1, Date.parse('2026-03-08T05:00:00Z')),
    ['2026-03-09T06:30:00.000Z']);
  assert.deepEqual(computeNextRuns('30 1 * * *', 'America/New_York', 2, Date.parse('2026-11-01T04:00:00Z')),
    ['2026-11-01T05:30:00.000Z', '2026-11-01T06:30:00.000Z']);
});

test('invalid imported schedules remain visible, skip future ticks, and recover on edit', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.parse('2026-01-01T00:00:00Z') });
  const root = await mkdtemp(path.join(tmpdir(), 'cron-invalid-'));
  const dir = path.join(root, 'cron-jobs');
  await mkdir(dir);
  const bad = { ...task, enabled: true, schedule: '0 0 31 2 *', timezone: 'Asia/Shanghai' };
  await writeFile(path.join(dir, 'state.json'), JSON.stringify({ jobs: [
    { ...bad, id: 'a' }, { ...bad, id: 'b', nextRunAt: '2025-01-01T00:00:00Z' },
  ] }));
  const manager = await createCronManager(root, null);
  t.after(async () => { await manager.close(); await rm(root, { recursive: true, force: true }); });
  const before = await manager.request('get');
  assert.ok(before.jobs.every(job => job.scheduleError && !job.nextRunAt));
  const dates = t.mock.method(Intl, 'DateTimeFormat');
  t.mock.timers.tick(60_000);
  assert.equal(dates.mock.callCount(), 0);
  dates.mock.restore();
  assert.deepEqual(await manager.request('get'), before);
  const saved = await manager.request('upsert', { ...bad, id: 'a', schedule: '0 0 1 2 *' });
  assert.equal(saved.jobs[0].scheduleError, undefined);
  assert.equal(saved.jobs[0].nextRunAt, '2026-01-31T16:00:00.000Z');
  assert.ok(saved.jobs[1].scheduleError);
});

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'devkit-cron-save-'));
  const folder = path.join(root, 'cron-jobs'), file = path.join(folder, 'state.json');
  const manager = await createCronManager(root, null);
  t.after(async () => {
    await manager.close();
    await rm(root, { recursive: true, force: true });
  });
  return {
    manager, root, folder, file,
    read: async () => JSON.parse(await readFile(file, 'utf8')),
    async blockReplace() {
      await rename(file, file + '.saved');
      await mkdir(file);
      return async () => {
        await rm(file, { recursive: true });
        await rename(file + '.saved', file);
      };
    },
  };
}

test('failed create, overwrite, remove and enable never become visible or enter a subsequent commit', async t => {
  const { manager, folder, read, blockReplace } = await fixture(t);
  await rename(folder, folder + '.saved');
  await assert.rejects(manager.request('upsert', task), /未保存/);
  assert.deepEqual((await manager.request('get')).jobs, []);
  await rename(folder + '.saved', folder);
  const [job] = (await manager.request('upsert', task)).jobs;
  const restore = await blockReplace();
  await Promise.all([
    assert.rejects(manager.request('upsert', { ...job, name: 'failed' }), /未保存/),
    assert.rejects(manager.request('toggle', { id: job.id }), /未保存/),
    assert.rejects(manager.request('remove', job), /未保存/),
  ]);
  assert.deepEqual((await manager.request('get')).jobs, [job]);
  await restore();
  await Promise.all(['second', 'third'].map(name => manager.request('upsert', { ...task, name })));
  const { jobs } = await read();
  assert.deepEqual(jobs.map(row => row.name), ['third', 'second', '测试']);
  assert.equal(jobs.at(-1).enabled, false);
});

for (const action of ['toggle', 'upsert']) {
  test(action + ' keeps a failed pause effective in memory until an authorised retry is durable', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.parse('2026-01-01T00:00:00Z') });
    const { manager, root, read, blockReplace } = await fixture(t);
    const [job] = (await manager.request('upsert', { ...task, enabled: true })).jobs;
    const restore = await blockReplace();
    const pause = { ...job, targetEnabled: false, enabled: false };
    await assert.rejects(manager.request(action, pause, { edit: true, control: false }), { status: 403 });
    assert.equal((await manager.request('get')).jobs[0].pausePending, false);
    await assert.rejects(manager.request(action, pause), /临时停调.*未保存.*重启/);
    t.mock.timers.tick(120_000);
    const pending = await manager.request('get');
    assert.match(pending.pauseWarning, /重试暂停/);
    assert.equal(pending.jobs[0].pausePending, true);
    assert.equal(pending.jobs[0].enabled, true);
    assert.equal(pending.jobs[0].running, false);
    assert.deepEqual(pending.history, []);
    await restore();
    assert.equal((await read()).jobs[0].enabled, true);
    await manager.request('upsert', { ...task, name: 'other' });
    assert.equal((await read()).jobs[1].enabled, true);
    await assert.rejects(manager.request('upsert', job), /重试暂停/);
    const retry = await manager.request(action, pause);
    assert.equal(retry.pauseWarning, '');
    assert.equal(retry.jobs[1].enabled, false);
    // Another visitor retrying the same pause must not invert the state.
    await manager.request('toggle', pause);
    await manager.close();
    const reopened = await createCronManager(root, null);
    try {
      const result = await reopened.request('get');
      assert.equal(result.jobs[1].enabled, false);
      assert.equal(result.jobs[1].pausePending, false);
    } finally { await reopened.close(); }
  });
}

test('history retry writes the one completed result without rerunning the command', async t => {
  const { manager, root, read, blockReplace } = await fixture(t);
  const [job] = (await manager.request('upsert', task)).jobs;
  const restore = await blockReplace();
  const result = await manager.request('run-now', job);
  assert.equal(result.record.status, 'success', result.record.output);
  assert.match(result.historyWarning, /历史尚未保存/);
  assert.deepEqual(result.history, [result.record]);
  const metadata = await manager.request('get', { summary: true });
  assert.equal('output' in metadata.history[0], false);
  assert.deepEqual(await manager.request('get', { outputId: result.record.id }), { output: result.record.output });
  assert.deepEqual(await manager.request('get', { outputId: 'missing' }), { output: null });
  await assert.rejects(manager.request('retry-history', {}, { control: false }), { status: 403 });
  await assert.rejects(manager.request('retry-history'), /历史尚未保存/);
  await restore();
  assert.deepEqual((await read()).history, []);
  const retried = await manager.request('retry-history');
  assert.equal(retried.historyWarning, '');
  await manager.close();
  const reopened = await createCronManager(root, null);
  try {
    const saved = await reopened.request('get');
    assert.deepEqual(saved.history, [result.record]);
    assert.equal(saved.jobs[0].lastStatus, 'success');
  } finally { await reopened.close(); }
});

test('a scheduled result survives a history write failure without replaying the failed interval', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.parse('2026-01-01T00:00:00Z') });
  const { manager, blockReplace, read } = await fixture(t);
  await manager.request('upsert', { ...task, enabled: true });
  const restore = await blockReplace();
  t.mock.timers.tick(60_000);
  await t.waitFor(async () => {
    const result = await manager.request('get');
    assert.equal(result.jobs[0].running, false);
    assert.equal(result.history[0]?.status, 'success');
    assert.equal(result.jobs[0].nextRunAt, '2026-01-01T00:02:00.000Z');
    assert.match(result.historyWarning, /未保存/);
  }, { timeout: 10000 });
  await restore();
  t.mock.timers.tick(59_000);
  assert.equal((await manager.request('get')).history.length, 1);
  t.mock.timers.tick(1_000);
  await t.waitFor(async () => {
    const result = await manager.request('get');
    assert.equal(result.jobs[0].running, false);
    assert.equal(result.historyWarning, '');
    assert.equal(result.jobs[0].nextRunAt, '2026-01-01T00:03:00.000Z');
  }, { timeout: 10000 });
  const { history, jobs } = await read();
  assert.deepEqual(history.map(record => record.startedAt), ['2026-01-01T00:02:00.000Z', '2026-01-01T00:01:00.000Z']);
  assert.equal(jobs[0].nextRunAt, '2026-01-01T00:03:00.000Z');
});

test('cron preview returns the effective host zone without creating jobs or starting commands', async t => {
  const { manager } = await fixture(t);
  const host = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  assert.equal((await manager.request('get')).hostTimezone, host);
  for (const timezone of ['', '  ', 'America/New_York', 'Asia/Shanghai', host]) {
    const preview = await manager.request('preview', { schedule: '0 2 * * *', timezone });
    assert.equal(preview.hostTimezone, host);
    assert.equal(preview.effectiveTimezone, timezone.trim() || host);
    assert.equal(preview.followsHost, !timezone.trim());
    assert.equal(preview.nextRuns.length, 6);
    const clock = new Intl.DateTimeFormat('en-GB', { timeZone: preview.effectiveTimezone, hour: '2-digit', minute: '2-digit' });
    assert.ok(preview.nextRuns.every(time => clock.format(new Date(time)) === '02:00'));
  }
  const result = await manager.request('get');
  assert.deepEqual(result.jobs, []);
  assert.deepEqual(result.history, []);
});

test('platform snippets keep absence reasons out of copyable configuration', async t => {
  const { manager } = await fixture(t);
  for (const [change, blocked] of [
    [{ schedule: '0 2 * * *' }, []],
    [{ schedule: '10 0 2 * * *' }, ['linuxCron', 'macosLaunchd', 'windowsSchtasks']],
    [{ schedule: '0 2 * * *', timezone: 'UTC' }, ['macosLaunchd', 'windowsSchtasks']],
    [{ schedule: '0 2 * * *', command: 'echo ' + 'x'.repeat(250) }, ['windowsSchtasks']],
  ]) {
    const { jobs: [job] } = await manager.request('upsert', { ...task, ...change });
    const values = await manager.request('snippet', { id: job.id });
    assert.deepEqual(Object.keys(values.unavailable).sort(), blocked);
    for (const key of blocked) {
      assert.equal(values[key], '');
      assert.ok(values.unavailable[key]);
    }
    assert.match(values.systemdTimer, /\[Timer\]/);
    assert.match(values.systemdService, /\[Service\]/);
  }
});
