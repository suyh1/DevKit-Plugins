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
      host: { name: 'Test host', address: '127.0.0.1', port: 5900, id: 'test-host' }, view: { text: () => '', hint: () => {} }, key: 'first', recovery: {}, access: { create: false, download: false },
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
  let finish, copied;
  const { container, render } = await mountWorkspace(t, 'git-remote-batch', {}, {
    'devkit:v1/clipboard': { copyText: async path => { copied = path; } },
    'devkit:v1/operations': { opsRequest: async (_, action, input) => {
      calls.push({ action, input });
      if (action === 'get') return info;
      if (action === 'scan') return { rows, remotes: rows.map(r => r.remote) };
      if (action === 'preview') return { id: 'plan', root: 'root', rows: rows.map((r, i) => ({
        ...r, next: input.overrides.find(o => o.remote === r.remote)?.next ?? input.to + i + '.git',
      })) };
      if (action === 'apply') return new Promise(resolve => { finish = resolve; });
      if (action === 'status') return { total: 2, finished: 1 };
      if (action === 'stop') return finish({ time: 1, rows: [] });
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
  assert.equal(find('.grb-path').open, false);
  assert.equal(find('.grb-presets'), null);
  await click(find('.grb-path summary'));
  await click(button('复制路径'));
  assert.equal(copied, info.roots[0].name);
  assert.equal(find('[list="grb-remotes"]').value, '');
  await click(button('扫描项目'));
  assert.equal(calls.at(-1).input.remote, '');
  assert.equal(find('datalist option').textContent, '研发/main');
  assert.equal(container.querySelectorAll('article').length, 30);
  assert.equal(find('.grb-pair input').value, 'https://old.example/team/');
  const toggle = () => find('[aria-label="单独设置目标 local-copy · team.mirror"]');
  await click(toggle());
  assert.equal(toggle().getAttribute('aria-expanded'), 'true');
  await click(button('使用此前缀'));
  await fill(find('.grb-pair label:last-child input'), 'https://new.example/');
  await click(toggle());
  await fill(find('[aria-label="目标地址 local-copy · team.mirror"]'), 'https://new.example/custom.git');
  await click(button('生成预览'));
  assert.deepEqual(calls.at(-1).input.overrides, [
    { relative: 'local-copy', remote: 'team.mirror', next: 'https://new.example/custom.git' },
  ]);
  assert.equal(toggle().getAttribute('aria-expanded'), 'false');
  await click(toggle());
  const target = find('[aria-label="目标地址 local-copy · team.mirror"]');
  const row = target.closest('article');
  await fill(target, 'https://new.example/changed.git');
  await click(toggle());
  assert.equal(toggle().getAttribute('aria-expanded'), 'false');
  assert.ok(!row.querySelector('.grb-next'));
  assert.match(row.textContent, /待重新预览/);
  assert.equal(row.querySelector('.grb-pending code').textContent, 'https://new.example/changed.git');
  assert.equal(find('.grb-submit button').textContent, '重新生成预览');
  await click(button('重新生成预览'));
  assert.match(row.querySelector('.grb-next').textContent, /changed.git/);
  await click(button('批量选择'));
  assert.equal(button('批量选择').getAttribute('aria-expanded'), 'true');
  assert.equal(document.activeElement.textContent, '全选本页');
  await click(button('清空选择'));
  assert.equal(button('批量选择').getAttribute('aria-expanded'), 'false');
  assert.ok(document.activeElement === button('批量选择'));
  await click(find('article input[type="checkbox"]'));
  await click(button('下一页'));
  await click(find('article input[type="checkbox"]'));
  await fill(find('input[type="search"]'), 'team.mirror');
  assert.equal(container.querySelectorAll('article').length, 1);
  assert.equal(find('article input[type="checkbox"]').checked, false);
  assert.equal(find('.grb-remote').textContent, '远端 team.mirror');
  await click(button('核对 2 个远端'));
  assert.deepEqual(calls.find(call => call.action === 'apply').input, { id: 'plan', selected: [0, 30] });
  assert.equal(find('.grb-footer [role=status] button').textContent, '停止剩余任务');
  await click(button('停止剩余任务'));
  assert.equal(button('停止剩余任务'), undefined);
  await render({ portal: true, canModify: false, canUndo: false });
  assert.ok(!find('article'));
  assert.equal(button('选择目录'), undefined);
  await click(button('生成预览'));
  assert.equal(find('.grb-select'), null);
  assert.equal(find('article input[type=checkbox]'), null);
  assert.equal(find('.grb-submit'), null);
  assert.match(find('.grb-summary').textContent, /只读/);
});

test('batch Git history returns to the same batch and restores focus after opening either end', async t => {
  const history = Array.from({ length: 30 }, (_, i) => ({
    id: 'batch-' + i, root: 'root', actor: '桌面端', time: i + 1, total: 2000, done: 2000, pending: 0,
  }));
  const info = { roots: [{ id: 'root', name: '项目' }], rules: [], targets: [], history };
  const { container } = await mountWorkspace(t, 'git-remote-batch', {}, {
    'devkit:v1/operations': { opsRequest: async (_, action, input) => {
      if (action === 'get') return info;
      if (action === 'history') return {
        ...history.find(item => item.id === input.id),
        rows: Array.from({ length: 2000 }, (_, index) => ({
          relative: input.id, remote: 'team-' + index, state: 'done',
        })),
      };
      throw Error(action);
    } },
  });
  const button = text => [...container.querySelectorAll('button')].find(b => b.textContent.trim() === text);
  const click = el => act(async () => el.click());
  await until(() => button('扫描项目'));
  await click(button('修改历史'));
  for (const i of [0, 29]) {
    const selector = '[data-batch="batch-' + i + '"]';
    const box = container.querySelector('.grb-history');
    box.scrollTop = i * 32;
    const scroll = box.scrollTop;
    await click(box.querySelector(selector));
    assert.equal(container.querySelectorAll('article').length, 30);
    assert.equal(container.querySelector('article b').textContent, 'batch-' + i);
    assert.equal(document.activeElement, container.querySelector('.grb-results'));
    await click(button('返回修改历史'));
    assert.equal(container.querySelector('.grb-history').scrollTop, scroll);
    assert.equal(document.activeElement, container.querySelector(selector));
  }
});

test('batch Git scan derives sources by mode and leaves ambiguous choices to the user', async t => {
  const info = { roots: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], rules: [], targets: [], history: [] };
  const urls = ['ops@one.example:team/a.git', 'ssh://dev@one.example/team/b.git', 'mirror@two.example:other/c.git'];
  let input;
  const { container } = await mountWorkspace(t, 'git-remote-batch', {}, {
    'devkit:v1/operations': { opsRequest: async (_, action, options) => {
      if (action === 'get') return info;
      input = options;
      const addresses = options.root === 'a' ? urls.slice(0, 2) : urls;
      return { rows: addresses.map((old, i) => ({ old, relative: 'project-' + i, remote: 'remote-' + i })) };
    } },
  });
  const find = selector => container.querySelector(selector);
  const button = label => [...container.querySelectorAll('button')].find(el => el.textContent.trim() === label);
  const click = el => act(async () => el.click());
  const change = (selector, value) => act(async () => {
    const field = find(selector);
    field.value = value;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const mode = value => change('.grb-mapping select', value);
  const source = () => find('.grb-pair label:first-child :is(input,select)').value;
  await until(() => button('扫描项目'));
  await click(button('扫描项目'));
  assert.equal(source(), '');
  assert.deepEqual([...container.querySelectorAll('#grb-sources option')].map(o => o.value),
    ['ops@one.example:team/', 'ssh://dev@one.example/team/']);
  await mode('group');
  assert.equal(source(), 'team');
  await mode('protocol');
  assert.equal(source(), 'ssh');
  assert.equal(find('.grb-pair label:last-child select').value, 'https');
  await mode('host');
  assert.equal(source(), 'one.example');
  await change('.grb-source select', 'b');
  assert.equal(input.root, 'b');
  assert.equal(source(), '');
  assert.deepEqual([...container.querySelectorAll('#grb-sources option')].map(o => [o.value, o.getAttribute('label')]),
    [['one.example', '2 个远端'], ['two.example', '1 个远端']]);
  await click(find('[aria-label="单独设置目标 project-0 · remote-0"]'));
  await click(button('使用此主机'));
  assert.equal(source(), 'one.example');
  await click(button('扫描项目'));
  assert.equal(source(), 'one.example');
});

test('git remote rename pre-fills both names without starting a scan or modification', async t => {
  let receive;
  const calls = [];
  const { container } = await mountWorkspace(t, 'git-remote-batch', {}, {
    'devkit:v1/useInputSeed': { useInputSeed(active, seed, apply) { if (active) receive = apply; } },
    'devkit:v1/operations': { opsRequest: async (_, action) => {
      calls.push(action);
      return { roots: [{ id: 'root', name: 'repos' }], rules: [], targets: [], history: [] };
    } },
  });
  await until(() => receive);
  await act(async () => receive('git remote rename gitea team/main'));
  assert.equal(container.querySelector('.grb-mapping select').value, 'rename');
  assert.equal(container.querySelector('[list="grb-remotes"]').value, 'gitea');
  assert.equal(container.querySelector('[aria-label="新远端名称"]').value, 'team/main');
  assert.deepEqual(calls, ['get']);
});

test('batch Git rename supports per-remote names and blocks selected conflicts within one repository', async t => {
  const info = { roots: [{ id: 'root', name: 'repos' }], rules: [], targets: [], history: [] };
  const rows = ['one', 'two'].map(remote => ({ relative: 'same', remote, old: 'team@source:group/repo.git' }));
  let input;
  const { container } = await mountWorkspace(t, 'git-remote-batch', {}, {
    'devkit:v1/operations': { opsRequest: async (_, action, options) => {
      if (action === 'get') return info;
      if (action === 'scan') return { rows };
      assert.equal(action, 'preview');
      input = options;
      return { id: 'plan', root: 'root', rows: rows.map(row => ({
        ...row, next: row.old, nextRemote: input.overrides.find(o => o.remote === row.remote)?.nextRemote || input.nextRemote,
      })) };
    } },
  });
  const find = selector => container.querySelector(selector);
  const button = label => [...container.querySelectorAll('button')].find(el => el.textContent.trim() === label);
  const click = el => act(async () => el.click());
  const fill = (selector, value) => act(async () => {
    const el = find(selector);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await until(() => button('扫描项目'));
  await click(button('扫描项目'));
  await fill('[aria-label="新远端名称"]', 'central');
  await click(button('仅修改远端名称'));
  assert.equal(find('.grb-pair'), null);
  await click(button('生成预览'));
  assert.equal(input.mode, 'rename');
  assert.equal(input.nextRemote, 'central');
  assert.match(find('.grb-remote').textContent, /one → central/);
  assert.match(find('[role=alert]').textContent, /名称冲突/);
  assert.equal(button('核对 2 个远端').disabled, true);
  await click(find('article input[type=checkbox]'));
  assert.equal(button('核对 1 个远端').disabled, false);
  await click(find('[aria-label="单独设置目标 same · one"]'));
  await fill('[aria-label="新远端名称 same · one"]', 'backup');
  assert.match(find('.grb-pending').textContent, /backup/);
  assert.equal(button('核对 1 个远端'), undefined);
  await click(button('重新生成预览'));
  assert.deepEqual(input.overrides, [{ relative: 'same', remote: 'one', nextRemote: 'backup' }]);
  // A regenerated preview keeps the explicit exclusion. Opt back in to check both remotes.
  assert.equal(find('article input[type=checkbox]').checked, false);
  assert.equal(button('核对 1 个远端').disabled, false);
  await click(find('article input[type=checkbox]'));
  assert.equal(button('核对 2 个远端').disabled, false);
  assert.ok(!find('.grb-next'));
  assert.match(find('.grb-target').textContent, /地址不变/);
  assert.match(find('.grb-remote').textContent, /one → backup/);
});
