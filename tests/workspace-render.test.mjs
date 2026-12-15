import assert from 'node:assert/strict';
import test from 'node:test';
import { act } from 'react';
import { descriptors } from '../scripts/descriptors.mjs';
import { mountWorkspace } from './workspace-render.mjs';

const reads = {
  'git-remote-batch': [{ roots: [], rules: [], targets: [], history: [] }, undefined, '重试'],
  'project-todos': [{ documents: [] }, '新建清单', '刷新清单'],
  'project-archive': [{ roots: [], jobs: [], hosts: [], presets: [] }, '新建规则', '重新读取'],
  'audit-release': [{ releases: [], audit: [] }, '新建发布单'],
  containers: [{ runtime: null, projects: [], containers: [] }, '登记 Compose'],
  'cron-jobs': [{ jobs: [], history: [] }, '新建定时任务'],
  'db-workbench': [{ connections: [], savedQueries: [] }, '新增连接'],
  'env-vault': [{ sets: [] }, '新建配置集'],
  'fleet-radar': [{ profiles: [], scans: [], availableHosts: [] }, '新建方案'],
  'incident-blackbox': [{ items: [] }, '一键抓取现场快照'],
  'protocol-lab': [{ profiles: [], specs: [] }, '新建端点'],
  runbooks: [{ items: [] }, '新建手册模板'],
  'traffic-proxy': [{ proxyId: '', proxies: [], rules: [], captures: [], markedCaptures: [] }],
};

async function until(check) {
  const end = Date.now() + 3000;
  while (!check()) {
    assert.ok(Date.now() < end, 'Timed out waiting for the workspace to finish reading');
    await act(async () => new Promise(resolve => setTimeout(resolve, 10)));
  }
}

for (const spec of (await descriptors()).filter(p => p.kind === 'workspace')) {
  for (const name of spec.components || [spec.id]) test(name + ' mounts, activates, deactivates and remounts on revision change', async t => {
    const calls = [];
    const [snapshot, mutation, retry = '刷新'] = reads[spec.id] || [];
    async function request(module, action) {
      calls.push([module, action]);
      if (calls.length === 1) throw Error('Simulated read failure');
      return snapshot;
    }
    const { container, render, unmount } = await mountWorkspace(t, spec.id, {
      active: false, portal: true, edit: false, canEdit: false, canControl: false, canCapture: false,
      canRun: false, canScan: false, canConnect: false, canWrite: false, canQuery: false, canReveal: false,
      host: { name: 'Test host' }, key: 'first', recovery: {}, access: { create: false, download: false },
    }, {
      'devkit:v1/operations': { opsRequest: request },
      // Allow VNC to mount its viewport, but never connect to a real endpoint.
      'devkit:v1/remote': { remoteRequest: request, remoteResponse: (_url, { signal }) => new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })) },
    }, name);

    const button = label => [...container.querySelectorAll('button')].find(b => (b.textContent.trim() || b.getAttribute('aria-label')) === label);
    assert.deepEqual(calls, []);
    await render({ active: true });
    assert.ok(container.firstElementChild, 'active panel renders into the document');
    if (snapshot) {
      await until(() => container.textContent.includes('Simulated read failure'));
      assert.deepEqual(calls, [[spec.id, 'get']]);
      await act(async () => button(retry).click());
      // A first archive snapshot may also refresh its job polling state.
      assert.ok(calls.length > 1);
      for (const call of calls) assert.deepEqual(call, [spec.id, 'get']);
      assert.doesNotMatch(container.textContent, /Simulated read failure/);
      if (mutation) assert.equal(button(mutation), undefined, 'viewers cannot mutate');
    }
    const count = calls.length;
    await render({ active: false });
    assert.equal(calls.length, count);
    const previous = container.firstElementChild;
    await render({ active: true, key: 'second', canEdit: true, canCapture: true, edit: true, access: { create: true, download: true } });
    assert.ok(container.firstElementChild);
    assert.notEqual(container.firstElementChild, previous);
    if (snapshot) {
      await until(() => calls.length > count);
      for (const call of calls.slice(count)) assert.deepEqual(call, [spec.id, 'get']);
      if (mutation) assert.ok(button(mutation), 'editors can access ' + mutation);
    }
    await unmount();
    assert.equal(container.childElementCount, 0);
  });
}

test('vault waits for the latest masked rows on reactivation and clears revealed values on revoke', async t => {
  let refresh;
  const reads = [];
  const data = reveal => ({ sets: [{ id: 's', version: '1', name: 'Testing', project: '', env: 'dev', updatedAt: '',
    entries: [{ id: 'k', key: 'EXAMPLE', value: reveal ? 'sample-test' : '', note: '', secret: true, masked: !reveal }] }] });
  const { container, render } = await mountWorkspace(t, 'env-vault', { active: true, canReveal: true, canEdit: false }, {
    'devkit:v1/operations': { opsRequest: async (_, action, input) => {
      reads.push(input?.reveal === true);
      if (reads.length === 2) return new Promise(resolve => { refresh = resolve; });
      return data(input?.reveal);
    } },
  });
  const button = () => container.querySelector('[aria-label="显示或隐藏 EXAMPLE"]');
  const field = () => container.querySelector('input[aria-label="EXAMPLE 的值"]');
  await until(button);
  await render({ active: false });
  await render({ active: true });
  assert.equal(button().disabled, true);
  await act(async () => button().click());
  assert.deepEqual(reads, [false, false]);
  await act(async () => refresh(data(false)));
  assert.equal(button().disabled, false);
  await act(async () => button().click());
  assert.equal(field().value, 'sample-test');
  await render({ canReveal: false });
  assert.equal(button(), null);
  assert.equal(field().value, '');
});

test('batch Git editor keeps remote-specific overrides and selections across pages and filters', async t => {
  const info = { roots: [{ id: 'root', name: '项目/'.repeat(45) }], rules: [], targets: [], history: [] };
  const rows = Array.from({ length: 500 }, (_, i) => ({
    relative: i < 2 ? 'local-copy' : 'project-' + i,
    remote: i === 0 ? '研发/main' : i === 1 ? 'team.mirror' : 'backup-' + i,
    old: 'https://old.example/team/' + i + '.git',
  }));
  const calls = [];
  const { container, render } = await mountWorkspace(t, 'git-remote-batch', {}, {
    'devkit:v1/operations': { opsRequest: async (_, action, input) => {
      calls.push({ action, input });
      if (action === 'get') return info;
      if (action === 'scan') return { rows, remotes: rows.map(r => r.remote) };
      if (action === 'preview') return { id: 'plan', root: 'root', rows: rows.map((r, i) => ({
        ...r, next: input.overrides.find(o => o.remote === r.remote)?.next ?? input.to + i + '.git',
      })) };
      if (action === 'apply') return { time: 1, rows: [] };
      throw Error(action);
    } },
    'devkit:v1/Confirmation': { useConfirmation: () => async () => true },
  });
  const find = selector => container.querySelector(selector);
  const button = label => [...container.querySelectorAll('button')].find(el => el.textContent.trim() === label);
  const click = el => act(async () => el.click());
  const fill = (input, value) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await until(() => button('扫描项目'));
  assert.equal(find('[list="grb-remotes"]').value, '');
  await click(button('扫描项目'));
  assert.equal(calls.at(-1).input.remote, '');
  assert.equal(find('datalist option').textContent, '研发/main');
  assert.equal(container.querySelectorAll('article').length, 30);
  await click(button('使用此前缀'));
  await fill(find('.grb-pair label:last-child input'), 'https://new.example/');
  await fill(find('[aria-label="目标地址 local-copy · team.mirror"]'), 'https://new.example/custom.git');
  await click(button('生成预览'));
  assert.deepEqual(calls.at(-1).input.overrides, [
    { relative: 'local-copy', remote: 'team.mirror', next: 'https://new.example/custom.git' },
  ]);
  await click(button('清空选择'));
  await click(find('article input[type="checkbox"]'));
  await click(button('下一页'));
  await click(find('article input[type="checkbox"]'));
  await fill(find('input[type="search"]'), 'team.mirror');
  assert.equal(container.querySelectorAll('article').length, 1);
  assert.equal(find('article input[type="checkbox"]').checked, false);
  assert.equal(find('.grb-remote').textContent, '远端 team.mirror');
  await click(button('确认修改 2 个远端'));
  assert.deepEqual(calls.find(call => call.action === 'apply').input, { id: 'plan', selected: [0, 30] });
  await render({ portal: true, canModify: false, canUndo: false });
  assert.equal(find('article'), null);
  assert.equal(button('选择目录'), undefined);
});
