import assert from 'node:assert/strict';
import test from 'node:test';
import { act, createElement, useLayoutEffect } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

const bindings = opsRequest => ({ 'devkit:v1/operations': { opsRequest } });
const find = (root, name) => Array.from(root.querySelectorAll('button')).find(button => button.textContent === name);
const click = target => act(async () => target.click());

test('cron run history scopes records, follows permission changes and restores both end rows', async t => {
  const jobs = Array.from({ length: 101 }, (_, i) => ({
    id: 'job' + i, name: '任务' + i, enabled: true, command: 'example', schedule: '0 1 * * *', running: i === 100,
    lastStatus: 'success', project: 'demo',
  }));
  const history = jobs.map(job => ({
    id: 'record' + job.id, jobId: job.id, jobName: job.name, output: job.id + ' output', status: 'success',
    startedAt: '2026-01-01T00:00:00Z', durationMs: 11,
  }));
  const reads = [];
  const { container, window, render } = await mountWorkspace(t, 'cron-jobs', {}, bindings(async (_, action, input) => {
    assert.equal(action, 'get');
    if (input?.outputId) {
      reads.push(input.outputId);
      return { output: history.find(record => record.id === input.outputId)?.output ?? null };
    }
    return { jobs, history: history.map(({ output, ...metadata }) => metadata) };
  }));
  for (const i of [0, 100]) {
    if (i) {
      const next=container.querySelector('button[aria-label="下一页"]');
      for (let page=0;page<Math.floor(101/6);page++) await click(next);
      assert.equal(next.disabled,true);
    }
    const row = container.querySelector(`[data-job="job${i}"] .cron-open`);
    await click(row);
    const back = find(container, '返回调度任务');
    assert.equal(window.document.activeElement === back, true);
    assert.equal(container.querySelectorAll('.ops-list-item pre').length, 0);
    const record = container.querySelector('.ops-list-item');
    assert.equal(reads.includes(history[i].id), false);
    await act(async () => {
      record.open = true;
      record.dispatchEvent(new window.Event('toggle'));
    });
    assert.equal(reads.at(-1), history[i].id);
    const details = container.querySelectorAll('.ops-list-item pre');
    assert.equal(details.length, 1);
    assert.equal(details[0].textContent, history[i].output);
    if (i === 100) {
      assert.ok(find(container, '停止执行'));
      await render({ canControl: false });
      assert.equal(find(container, '停止执行'), undefined);
    }
    await click(back);
    assert.equal(window.document.activeElement === row, true);
  }
});

test('runbooks expose the execute action only on review and preserve parameters when returning', async t => {
  const calls = [];
  const { container, render } = await mountWorkspace(t, 'runbooks', {}, bindings(async (_, action) => {
    calls.push(action);
    return { items: [{ id: 'sample', name: '示例', risk: 'low', category: 'test', template: 'sample {{user}}',
      params: [{ name: 'user', label: '名字', defaultValue: 'Ada', required: true }] }] };
  }));
  assert.equal(find(container,'在主机执行'), undefined);
  await click(find(container,'核对执行内容'));
  assert.equal(container.querySelector('.handbook-review dd').textContent, 'Ada');
  assert.ok(find(container,'在主机执行'));
  await render({ canRun: false });
  assert.equal(find(container,'在主机执行'), undefined);
  await click(find(container,'返回填写'));
  assert.equal(container.querySelector('input[required]').value, 'Ada');
  assert.deepEqual(calls, ['get']);
});

test('container log reader restores the initiating row without enabling container control', async t => {
  const containers = Array.from({ length: 50 }, (_, i) => ({ name: '示例' + i, id: 'index' + i, state: 'running' }));
  // Model the host dialog's top layer and focus return. Opening logs no longer
  // unmounts or hides the table that owns the active row.
  const { container, window } = await mountWorkspace(t, 'containers', { canControl: false }, {
    ...bindings(async (_, action, input) =>
      action === 'logs' ? { text: input.containerId } : { projects: [], containers, runtime: { available: true, binary: 'docker', version: 'demo' } }),
    'devkit:v1/forms': { Modal({ children, footer, title }) {
      useLayoutEffect(() => {
        const opener = window.document.activeElement;
        container.querySelector('dialog footer button').focus();
        return () => opener.focus();
      }, []);
      return createElement('dialog', { open:true, 'aria-label':title }, children, footer);
    } },
  });
  await click(find(container, '本机容器 (50)'));
  assert.equal(find(container,'重启'), undefined);
  for (const i of [0, 49]) {
    const row = container.querySelectorAll('tbody .ops-row-actions button')[i];
    row.focus();
    await click(row);
    assert.equal(container.querySelector('.compose-log').textContent, containers[i].id);
    assert.equal(container.querySelector('dialog[open]').getAttribute('aria-label'), containers[i].name+' 的日志');
    assert.equal(container.querySelector('dialog[open]').contains(window.document.activeElement), true);
    await click(find(container,'返回容器列表'));
    assert.equal(container.querySelector('dialog[open]'), null);
    assert.equal(row.isConnected, true);
    assert.equal(window.document.activeElement === row, true);
  }
});
