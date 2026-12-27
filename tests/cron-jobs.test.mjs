import assert from 'node:assert/strict';
import test from 'node:test';
import { act } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

test('a failed pause shows the host warning until a durable retry, and history retry never runs the job', async t => {
  const calls = [];
  const job = { id: 'daily', name: '日报', schedule: '0 9 * * *', command: 'echo test', enabled: true };
  const data = { jobs: [job], history: [], pauseWarning: '', historyWarning: '' };
  const { container, render } = await mountWorkspace(t, 'cron-jobs', {}, {
    'devkit:v1/operations': { async opsRequest(module, action, payload) {
      assert.equal(module, 'cron-jobs');
      if (action !== 'get') calls.push([action, payload]);
      if (action === 'toggle') {
        if (!job.pausePending) {
          job.pausePending = true;
          data.pauseWarning = '临时停调，重启后可能恢复调度。';
          throw new Error(data.pauseWarning);
        }
        job.pausePending = false;
        job.enabled = false;
        data.pauseWarning = '';
      }
      if (action === 'retry-history') data.historyWarning = '';
      return structuredClone(data);
    } },
  });
  const button = text => [...container.querySelectorAll('button')].find(entry => entry.textContent === text);
  const card = () => container.querySelector('[data-job="daily"]');
  const toggle = () => card().querySelector('[role="switch"]');
  const pausedCount = () => container.querySelector('[data-kind="paused"] b').textContent;
  const click = text => act(async () => button(text).click());
  await render({ canEdit: true, canControl: false });
  assert.equal(toggle(), null);
  assert.equal(button('编辑'), undefined);
  assert.equal(button('移除定时任务'), undefined);
  await render({ canEdit: true, canControl: true });
  assert.ok(button('编辑'));
  assert.equal(toggle().getAttribute('aria-label'), '暂停「日报」');
  assert.equal(toggle().getAttribute('aria-checked'), 'true');
  await act(async () => toggle().click());
  assert.match(container.querySelector('[role=alert]').textContent, /重启后可能恢复调度/);
  assert.match(card().textContent, /临时停调，未保存/);
  assert.doesNotMatch(card().textContent, /已暂停/);
  assert.equal(pausedCount(), '0');
  await render({ canControl: false });
  assert.equal(button('重试暂停'), undefined);
  assert.doesNotMatch(card().textContent, /已暂停/);
  await render({ canControl: true });
  await render({ active: false });
  await render({ active: true });
  assert.ok(button('重试暂停'));
  await click('重试暂停');
  assert.match(card().textContent, /已暂停/);
  assert.equal(pausedCount(), '1');
  assert.equal(toggle().getAttribute('aria-checked'), 'false');
  assert.equal(toggle().getAttribute('aria-label'), '启用「日报」');
  assert.ok(!container.querySelector('[role=alert]'));
  data.historyWarning = '执行历史尚未保存。';
  await click('刷新');
  assert.match(container.querySelector('[role=alert]').textContent, /执行历史尚未保存/);
  await render({ canControl: false });
  assert.ok(!button('重试保存历史') && !toggle());
  await render({ canControl: true });
  button('重试保存历史').focus();
  await click('重试保存历史');
  assert.equal(container.ownerDocument.activeElement, button('刷新'));
  assert.match(container.textContent, /执行历史已保存/);
  assert.ok(!container.querySelector('[role=alert]'));
  assert.deepEqual(calls, [
    ['toggle', { id: job.id, targetEnabled: false, summary: true }],
    ['toggle', { id: job.id, targetEnabled: false, summary: true }],
    ['retry-history', { summary: true }],
  ]);
});
