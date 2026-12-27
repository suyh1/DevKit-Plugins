import test from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

async function git(t, portal) {
  const host = {
    writes: [],
    fail: false,
    approve: true,
    repos: ['a', 'b'].map((id) => ({ id, name: 'repo-' + id, access: { worktree: true, edit: true } })),
    state: {
      revision: 'v1',
      branch: 'main',
      head: 'abc12345',
      worktree: true,
      files: [{ index: 'A', work: '.', path: 'example.md' }],
      commits: [],
      references: [],
      remotes: [],
    },
  };
  function request(isPortal) {
    return async (section, action, input) => {
      assert.equal(section, 'git');
      assert.equal(isPortal, portal);
      const responses = {
        list: host.repos,
        summary: { branch: 'main', checked: Date.now(), head: host.state.head },
        state: host.state,
        review: undefined,
        'head-commit': { id: host.state.head, message: 'previous' },
      };
      if (Object.hasOwn(responses, action)) return responses[action];
      host.writes.push({ isPortal, action, input });
      if (host.fail) throw Error('save failed');
      if (action === 'remove') host.repos = host.repos.filter((repo) => repo.id !== input.id);
      return {};
    };
  }
  const view = await mountWorkspace(
    t,
    'git',
    { edit: true, portal, canSync: false },
    {
      'devkit:v1/FileMeta': { default: () => null },
      'devkit:v1/Confirmation': { useConfirmation: () => async () => host.approve },
      'devkit:v1/operations': { opsRequest: request(false) },
      'devkit:v1/remote': { remoteRequest: request(true) },
    },
  );
  const find = (selector) => view.container.querySelector(selector);
  const click = (selector) => act(async () => find(selector).click());
  assert.equal(view.container.querySelectorAll('.git-directory-open').length, 2);
  await click('.git-directory-open');
  const show = () => click('.git-open-commit');
  const review = () => click('.git-review-staged');
  const amend = () => click('.git-amend-choice input');
  const value = () => find('#git-message')?.value;
  const write = (message) =>
    act(async () => {
      const input = find('#git-message');
      Object.getOwnPropertyDescriptor(view.window.HTMLTextAreaElement.prototype, 'value').set.call(
        input,
        message,
      );
      input.dispatchEvent(new view.window.Event('input', { bubbles: true }));
    });
  const select = (repo) =>
    act(async () => {
      const select = find('[aria-label="当前仓库"]');
      select.value = repo;
      select.dispatchEvent(new view.window.Event('change', { bubbles: true }));
    });
  async function revisit() {
    await view.render({ active: false });
    await view.render({ active: true });
    await show();
  }
  return { host, show, review, amend, write, select, revisit, value, click, ...view };
}

for (const portal of [false, true]) {
  test(
    (portal ? 'portal' : 'desktop') + ' commits keep drafts scoped by repo, branch, mode and amend target',
    async (t) => {
      const { host, show, review, amend, write, select, revisit, value } = await git(t, portal);
      await show();
      await write('normal');
      await review();
      await show();
      assert.equal(value(), 'normal');
      await review();
      await revisit();
      assert.equal(value(), 'normal');
      await amend();
      await write('amended');
      await review();
      await revisit();
      assert.equal(value(), 'amended');
      await amend();
      assert.equal(value(), 'normal');
      await amend();
      assert.equal(value(), 'amended');
      await review();
      await select('b');
      await show();
      assert.equal(value(), '');
      await write('other repo');
      await review();
      await select('a');
      host.state.branch = 'other';
      await revisit();
      assert.equal(value(), '');
      await write('other branch');
      host.state.branch = 'main';
      await revisit();
      assert.equal(value(), 'amended');
      host.state.head = 'a-different-commit';
      await revisit();
      assert.equal(value(), 'normal');
      await amend();
      assert.equal(value(), 'previous');
      assert.deepEqual(host.writes, []);
    },
  );
}

test('a failed commit retains text, successful commit clears only its own draft, and explicit discard requires confirmation', async (t) => {
  const { host, show, write, click, value, amend, review, revisit } = await git(t, true);
  await show();
  await write('normal');
  await amend();
  await write('amended');
  host.fail = true;
  await click('button[type="submit"]');
  assert.equal(value(), 'amended');
  await review();
  await revisit();
  assert.equal(value(), 'amended');
  host.fail = false;
  await click('button[type="submit"]');
  await show();
  assert.equal(value(), 'normal');
  await amend();
  assert.equal(value(), 'previous');
  await amend();
  host.approve = false;
  await click('.git-commit-desk .git-actions button');
  assert.equal(value(), 'normal');
  host.approve = true;
  await click('.git-commit-desk .git-actions button');
  assert.equal(value(), '');
  await write('final');
  await click('button[type="submit"]');
  await show();
  assert.equal(value(), '');
  assert.deepEqual(
    host.writes.map(({ action, input }) => [action, input.message, input.amendHead]),
    [
      ['commit', 'amended', host.state.head],
      ['commit', 'amended', host.state.head],
      ['commit', 'final', undefined],
    ],
  );
});

test('edit revocation clears pending descriptions and a consumed compose request cannot reopen itself', async (t) => {
  const { show, render, value, review, write } = await git(t, true);
  let received = 0;
  const request = () => ({ mode: 'changes', compose: true, consume: () => received++ });
  await render({ seed: request() });
  await render({ seed: undefined });
  assert.equal(received, 1);
  await write('private');
  await review();
  await render({ active: false });
  await render({ active: true });
  assert.equal(value(), undefined);
  await show();
  assert.equal(value(), 'private');
  await render({ edit: false });
  assert.equal(value(), undefined);
  await render({ edit: true, seed: request() });
  assert.equal(received, 2);
  assert.equal(value(), '');
});

test('large directory limits in-flight reads and preserves the last page and focus', async (t) => {
  const repos = Array.from({ length: 200 }, (_, i) => ({ id: String(i), name: 'app', root: 'D:/app/' + i }));
  const calls = [];
  let inflight = 0,
    peak = 0;
  const { container, window } = await mountWorkspace(
    t,
    'git',
    { portal: false, edit: true },
    {
      'devkit:v1/FileMeta': { default: () => null },
      'devkit:v1/operations': {
        opsRequest: async (_, action, v) => {
          if (action === 'list') return repos;
          if (action === 'state')
            return {
              files: [],
              worktree: true,
              branch: 'main',
              head: 'abc',
              references: [],
              commits: [],
              remotes: [],
            };
          assert.equal(action, 'summary');
          calls.push(v.id);
          inflight++;
          peak = Math.max(peak, inflight);
          await Promise.resolve();
          inflight--;
          return { branch: 'main', head: 'abc', checked: Date.now(), changed: 1, conflicts: 0 };
        },
      },
    },
  );
  const click = (label) =>
    act(async () => {
      const button = [...container.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.textContent) === label);
      assert.ok(button, label);
      button.click();
    });
  assert.equal(calls.length, 25);
  assert.equal(peak, 3);
  for (let i = 0; i < 7; i++) await click('下一页');
  assert.equal(calls.length, 200);
  const last = [...container.querySelectorAll('.git-directory-open')].at(-1);
  await act(async () => last.click());
  assert.equal(container.querySelector('[aria-label="当前仓库"]').value, '199');
  await click('返回仓库一览');
  assert.equal(window.document.activeElement, last);
  assert.match(container.textContent, /第 8 \/ 8 页/);
});

test('history-only visitors can open the last file, trace a line and restore focus', async (t) => {
  const calls = [];
  const files = Array.from({ length: 51 }, (_, i) => ({
    path: '中文/' + i + '.js',
    status: 'M',
    before: 'abc',
    after: 'def',
    added: 1,
    removed: 1,
  }));
  const { container, window } = await mountWorkspace(
    t,
    'git',
    { portal: true, edit: false },
    {
      'devkit:v1/FileMeta': { default: () => null },
      'devkit:v1/remote': {
        remoteRequest: async (_, action, v) => {
          calls.push(action);
          if (action === 'list')
            return [
              {
                name: 'app',
                id: '1',
                published: true,
                access: { worktree: false, edit: false, sync: false },
              },
            ];
          if (action === 'state')
            return {
              worktree: false,
              head: 'abc',
              branch: 'topic',
              files: [],
              remotes: [],
              references: [],
              snapshot: 's',
              commits: [{ id: 'abc', parents: [], date: '2026-01-01', author: 'dev', subject: 'fix' }],
            };
          if (action === 'compare-files' && v.path === 'old.js') {
            assert.equal(v.target, 'original');
            assert.equal(v.mode, 'commit');
            return { text: '@@ -0,0 +1 @@\n+old version\n' };
          }
          if (action === 'compare-files')
            return v.path
              ? { from: 'old', target: 'abc', text: '@@ -1 +1 @@\n-before\n+after\n' }
              : { files, from: 'old' };
          if (action === 'trace-line') {
            assert.equal(v.line, 1);
            assert.equal(v.commit, 'abc');
            return { id: 'original', line: 1, time: 1, author: 'dev', subject: 'fix', path: 'old.js' };
          }
          assert.fail('unexpected action ' + action);
        },
      },
    },
  );
  const button = (root, label) => [...root.querySelectorAll('button')].find((b) => b.textContent === label);
  const click = (b) => act(async () => b.click());
  const commit = container.querySelector('.git-commit-row');
  await click(commit);
  assert.equal(container.querySelectorAll('.git-delta-row').length, 50);
  await click(button(container.querySelector('.git-inspector'), '下一页'));
  const file = container.querySelector('.git-delta-row');
  await click(file);
  await click([...container.querySelectorAll('.git-line-button')].at(-1));
  assert.match(container.textContent, /old\.js/);
  const trace = [...container.querySelectorAll('.git-line-button')].at(-1);
  await click(trace);
  await click(trace);
  assert.match(container.textContent, /old\.js/);
  await click(button(container, '查看来源提交'));
  assert.equal(window.document.activeElement, button(container, '返回原行'));
  assert.match(container.querySelector('[aria-label="来源提交"]').textContent, /old version/);
  await click(button(container, '返回原行'));
  assert.equal(window.document.activeElement, trace);
  assert.equal(trace.getAttribute('aria-expanded'), 'true');
  await click(button(container, '标为已看'));
  await click(button(container, '返回文件'));
  assert.equal(window.document.activeElement, file);
  assert.match(container.textContent, /已看 1/);
  await click(button(container, '返回提交'));
  assert.equal(window.document.activeElement, commit);
  assert.ok(!container.textContent.includes('本机恢复'));
  assert.deepEqual(calls, ['list', 'state', 'compare-files', 'compare-files', 'trace-line', 'compare-files']);
});

test('two conflict blocks can be merged independently and undone without losing intervening text', async (t) => {
  const source =
    'first\n<<<<<<< HEAD\nA\n=======\nB\n>>>>>>> topic\nkeep me\n<<<<<<< HEAD\nC\n=======\nD\n>>>>>>> topic\n';
  const { container } = await mountWorkspace(
    t,
    'git',
    { portal: false, edit: true },
    {
      'devkit:v1/FileMeta': { default: () => null },
      'devkit:v1/operations': {
        opsRequest: async (_, action) => {
          if (action === 'list') return [{ id: '1', name: 'app', published: false }];
          if (action === 'state')
            return {
              worktree: true,
              head: 'abc',
              mergeHead: 'def',
              branch: 'main',
              commits: [],
              references: [],
              remotes: [],
              files: [{ path: 'one', index: 'U', work: 'U', conflict: true }],
            };
          if (action === 'conflict')
            return {
              token: 'token',
              base: { exists: false },
              ours: { exists: true, text: 'A' },
              theirs: { exists: true, text: 'B' },
              merged: source,
            };
          assert.fail(action);
        },
      },
    },
  );
  const click = (label) =>
    act(async () => [...container.querySelectorAll('button')].find((b) => b.textContent === label).click());
  await act(async () => container.querySelector('.git-path').click());
  await click('采用当前块');
  await click('采用传入块');
  const draft = () => container.querySelector('.git-conflict-editor textarea').value;
  assert.equal(draft(), 'first\nA\nkeep me\nD\n');
  await click('撤销上次选择');
  assert.match(draft(), /<<<<<<< HEAD\nC/);
  await click('先传入后当前');
  assert.equal(draft(), 'first\nA\nkeep me\nD\nC\n');
});

test('slow local checks stay bounded across cancelled pages, stop, retry and a full 200-repository pass', async (t) => {
  const repos = Array.from({ length: 200 }, (_, i) => ({ id: String(i), name: 'repo-' + i }));
  const starts = [],
    releases = [];
  let peak = 0,
    stall = true;
  const { container } = await mountWorkspace(
    t,
    'git',
    { portal: false, edit: true },
    {
      'devkit:v1/FileMeta': { default: () => null },
      'devkit:v1/operations': {
        opsRequest: async (_, action, v) => {
          if (action === 'list') return repos;
          assert.equal(action, 'summary');
          starts.push(v.id);
          if (stall)
            await new Promise((resolve) => {
              releases.push(resolve);
              peak = Math.max(peak, releases.length);
            });
          if (v.id === '50' && stall) throw new Error('暂时不可读');
          return { branch: 'main', head: 'abc', checked: Date.now(), changed: 0, conflicts: 0 };
        },
      },
    },
  );
  const click = (label) =>
    act(async () => [...container.querySelectorAll('button')].find((b) => b.textContent === label).click());
  const release = () => act(async () => releases.splice(0).forEach((resolve) => resolve()));
  assert.deepEqual(starts, ['0', '1', '2']);
  await click('下一页');
  await click('下一页');
  assert.equal(peak, 3);
  await release();
  assert.deepEqual(starts.slice(3), ['50', '51', '52']);
  await release();
  await click('停止检查');
  await release();
  assert.equal(starts.length, 9);
  assert.match(container.textContent, /已检查 2 个/);
  assert.match(container.textContent, /暂时不可读/);
  stall = false;
  await click('重试');
  assert.doesNotMatch(container.textContent, /暂时不可读/);
  assert.deepEqual(starts.slice(9), ['50']);
  stall = true;
  await click('检查所有可见仓库');
  const total = starts.length;
  await click('停止检查');
  await release();
  assert.equal(starts.length, total);
  stall = false;
  await click('检查所有可见仓库');
  assert.equal(starts.length, total + 200);
  assert.deepEqual(
    starts.slice(total),
    repos.map((r) => r.id),
  );
  assert.match(container.textContent, /已检查 200 个/);
});

test('history page 201 keeps the snapshot, separates binary counts and waits for complete diffs', async (t) => {
  const commits = Array.from({ length: 201 }, (_, i) => ({
    id: 'commit-' + i,
    date: '2026-01-01',
    parents: [],
    subject: 'fix ' + i,
    author: 'tester',
  }));
  let finish;
  const { container, window } = await mountWorkspace(
    t,
    'git',
    { portal: true, edit: false },
    {
      'devkit:v1/FileMeta': { default: () => null },
      'devkit:v1/remote': {
        remoteRequest: async (_, action, v) => {
          if (action === 'list')
            return [
              {
                id: 'one',
                name: 'app',
                published: true,
                access: { worktree: false, edit: false, sync: false },
              },
            ];
          if (action === 'state')
            return {
              branch: 'main',
              worktree: false,
              head: commits[0].id,
              files: [],
              references: [],
              remotes: [],
              commits: commits.slice(0, 200),
              snapshot: 'first',
              more: true,
            };
          if (action === 'history') {
            assert.equal(v.offset, 200);
            assert.equal(v.snapshot, 'first');
            return { commits: commits.slice(200), more: false, snapshot: 'first' };
          }
          if (action === 'compare-files') {
            assert.equal(v.target, 'commit-200');
            if (v.path)
              return new Promise((resolve) => {
                finish = resolve;
              });
            return {
              from: 'previous',
              files: [
                { path: 'large.txt', status: 'M', before: 'a', after: 'b', added: 1, removed: 2 },
                { path: 'huge.txt', oversized: true, status: 'A', added: 2, removed: 0 },
                { path: 'binary.bin', binary: true, status: 'A' },
              ],
            };
          }
          assert.fail(action);
        },
      },
    },
  );
  const button = (label) => [...container.querySelectorAll('button')].find((b) => b.textContent === label);
  const click = (b) => act(async () => b.click());
  assert.equal(container.querySelectorAll('.git-commit-row').length, 200);
  await click(button('下一页'));
  const commit = container.querySelector('.git-commit-row');
  assert.match(commit.textContent, /fix 200/);
  await click(commit);
  assert.match(container.textContent, /未读 3 · 二进制 1 · 超限文件 1 · 已截断预览 0/);
  await click(container.querySelector('.git-delta-row'));
  assert.equal(button('标为已看').disabled, true);
  await act(async () =>
    finish({
      text: '@@ -1 +1 @@\n-before\n+after\n… 差异较大，仅显示前段。',
      truncated: true,
      from: 'previous',
    }),
  );
  assert.equal(button('标为已看').disabled, true);
  assert.equal(container.querySelectorAll('.git-line-button').length, 2);
  assert.match(container.textContent, /未读 3 · 二进制 1 · 超限文件 1 · 已截断预览 1/);
  await click(button('返回文件'));
  await click(button('返回提交'));
  assert.equal(window.document.activeElement, commit);
  await click(button('上一页'));
  assert.equal(container.querySelectorAll('.git-commit-row').length, 200);
});

test('read-only rebase keyboard preview can reorder and fold without dispatching writes', async (t) => {
  const actions = [];
  const { container, window } = await mountWorkspace(
    t,
    'git',
    { portal: false, edit: true, seed: { mode: 'history' } },
    {
      'devkit:v1/FileMeta': { default: () => null },
      'devkit:v1/operations': {
        opsRequest: async (_, action, v) => {
          actions.push(action);
          if (action === 'list') return [{ id: 'one', name: 'app', published: false }];
          if (action === 'state')
            return {
              head: 'abc',
              branch: 'topic',
              worktree: true,
              commits: [],
              files: [],
              references: [],
              remotes: [],
            };
          if (action === 'rebase-plan') {
            assert.equal(v.count, 3);
            return {
              branch: 'topic',
              base: 'base',
              rows: ['first', 'second', 'third'].map((id) => ({ id, subject: id })),
            };
          }
          assert.fail(action);
        },
      },
    },
  );
  const click = (element) => act(async () => element.click());
  const button = (label) => [...container.querySelectorAll('button')].find((b) => b.textContent === label);
  if (!button('变基预演')) await click(container.querySelector('button[value="history"]'));
  await click(button('变基预演'));
  const rows = () => [...container.querySelectorAll('.git-reorder')];
  const second = rows()[1];
  await click(second.querySelector('input'));
  assert.match(container.textContent, /预计 2 次提交/);
  second.focus();
  await act(async () =>
    second.dispatchEvent(
      new window.KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }),
    ),
  );
  assert.equal(rows()[0], second);
  assert.equal(second.querySelector('input').checked, false);
  assert.match(container.textContent, /预计 3 次提交/);
  assert.equal(window.document.activeElement, second);
  assert.deepEqual(actions, ['list', 'state', 'rebase-plan']);
});

test('portal conflict drafts are memory-only, scoped to a login, removed on revocation and never leaked by a reused visitor name', async (t) => {
  const freshSession = () => {
    const slots = new Map();
    return {
      read(schema) {
        return slots.get(schema);
      },
      publish(schema, draft) {
        if (draft) slots.set(schema, draft.data);
        else slots.delete(schema);
        return () => {};
      },
      text() {
        return JSON.stringify([...slots.values()]);
      },
    };
  };
  const first = freshSession(),
    second = freshSession();
  let allowed = true;
  const { container, window, render } = await mountWorkspace(
    t,
    'git',
    { portal: true, edit: true, draftSession: first },
    {
      'devkit:v1/FileMeta': { default: () => null },
      'devkit:v1/remote': {
        remoteAccess: () => ({ visitor: 'same', role: 'editor' }),
        remoteRequest: async (_, action) => {
          if (action === 'list')
            return [
              {
                id: 'one',
                name: 'app',
                published: true,
                access: { edit: allowed, worktree: true, sync: false },
              },
            ];
          if (action === 'state')
            return {
              worktree: true,
              head: 'abc',
              mergeHead: 'def',
              branch: 'topic',
              commits: [],
              references: [],
              remotes: [],
              files: [{ path: 'one', index: 'U', work: 'U', conflict: true }],
            };
          if (action === 'conflict')
            return {
              token: 'same-token',
              base: { exists: false },
              ours: { exists: true, text: 'ours' },
              theirs: { exists: true, text: 'theirs' },
              merged: 'source text',
            };
          assert.fail(action);
        },
      },
    },
  );
  const click = (selector) => act(async () => container.querySelector(selector).click());
  const draft = () => container.querySelector('.git-conflict-editor textarea');
  const write = (text) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(draft(), text);
      draft().dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  await click('.git-path');
  await write('private first');
  assert.match(first.text(), /private first/);
  assert.doesNotMatch(JSON.stringify(window.sessionStorage), /private first/);
  await render({ active: false });
  await render({ active: true });
  await click('.git-path');
  assert.equal(draft().value, 'private first');
  await render({ draftSession: second });
  await click('.git-path');
  assert.equal(draft().value, 'source text');
  await write('private second');
  allowed = false;
  await click('[aria-label="更新仓库状态"]');
  assert.equal(draft(), null);
  assert.equal(second.text(), '[]');
  allowed = true;
  await click('[aria-label="更新仓库状态"]');
  await click('.git-path');
  assert.equal(draft().value, 'source text');
  await write('private third');
  await render({ edit: false });
  assert.equal(draft(), null);
  assert.equal(second.text(), '[]');
});

test('an unknown upstream stays unknown, the context links to repository selection and external operations are read-only', async (t) => {
  const { container, window } = await mountWorkspace(
    t,
    'git',
    { portal: false, edit: true, canSync: true },
    {
      'devkit:v1/FloatingDetails': {
        default: ({ className, children }) => createElement('details', { className }, children),
      },
      'devkit:v1/FileMeta': { default: () => null },
      'devkit:v1/operations': {
        opsRequest: async (_, action) => {
          if (action === 'list') return [{ id: 'one', name: 'app', published: false }];
          if (action === 'state')
            return {
              worktree: true,
              branch: 'topic',
              head: 'abc',
              files: [{ path: 'one', index: 'U', work: 'U', conflict: true }],
              commits: [],
              references: [],
              remotes: ['origin'],
              operation: { kind: 'external' },
              upstream: 'origin/main',
              tracked: false,
              ahead: 0,
              behind: 0,
            };
          if (action === 'conflict')
            return {
              token: 'token',
              base: { exists: false },
              ours: { exists: true, text: 'ours' },
              theirs: { exists: true, text: 'theirs' },
              merged: 'source',
            };
          assert.fail(action);
        },
      },
    },
  );
  const click = (selector) => act(async () => container.querySelector(selector).click());
  assert.match(container.textContent, /上游状态未知/);
  assert.doesNotMatch(container.textContent, /↑ 0 ↓ 0/);
  const menu = container.querySelector('.git-hero-main');
  await click('.git-hero-main summary');
  assert.ok(menu.open);
  await click('.git-context button');
  assert.equal(menu.open, false);
  assert.equal(window.document.activeElement, container.querySelector('.git-repo-bar select'));
  await click('.git-path');
  assert.match(container.textContent, /未完成的 Git 操作/);
  assert.equal(
    container.querySelector('.git-conflict-editor textarea, .git-push, .git-file-action, .git-open-commit'),
    null,
  );
  await act(async () =>
    [...container.querySelectorAll('button')].find((b) => b.textContent === '分支与同步').click(),
  );
  assert.match(container.textContent, /领先 未知/);
  assert.match(container.textContent, /落后 未知/);
  assert.equal(container.querySelector('.git-push'), null);
});

async function privateTools(t, localTool, extra = {}) {
  const host = {
    approved: false,
    calls: [],
    operation: undefined,
    responses: extra,
    state: {
      head: 'c',
      revision: 'r',
      branch: 'current',
      worktree: true,
      files: [],
      commits: [],
      remotes: [],
      references: [
        { kind: 'heads', name: 'current' },
        { kind: 'heads', name: 'topic' },
      ],
    },
  };
  const { container, window } = await mountWorkspace(
    t,
    'git',
    {
      edit: true,
      portal: false,
      seed: { mode: 'history', localTool },
    },
    {
      'devkit:v1/FileMeta': { default: () => null },
      'devkit:v1/Confirmation': { useConfirmation: () => async () => host.approved },
      'devkit:v1/operations': {
        opsRequest: async (_, action, payload) => {
          host.calls.push({ action, payload });
          if (action === 'list') return [{ id: 'one', name: 'private', published: false }];
          if (action === 'state') return { ...host.state, operation: host.operation };
          if (action === 'worktrees') return [{ folder: '/repo', current: true, branch: 'current' }];
          if (action === 'recovery-list' && !(action in host.responses)) return [];
          if (action in host.responses) return host.responses[action](payload);
          assert.fail('unexpected: ' + action);
        },
      },
    },
  );
  const find = (selector) => container.querySelector(selector);
  const button = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent === text);
  const click = (target) =>
    act(async () => {
      const b = typeof target === 'string' ? button(target) : target;
      assert.ok(b, 'missing ' + target);
      b.click();
    });
  const input = (field, value) =>
    act(async () => {
      const type = field.tagName === 'SELECT' ? window.HTMLSelectElement : window.HTMLInputElement;
      Object.getOwnPropertyDescriptor(type.prototype, 'value').set.call(field, value);
      field.dispatchEvent(
        new window.Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }),
      );
    });
  return { host, container, find, button, click, input };
}

test('worktree picker cancellation, platform gate, confirmation and registration retry preserve the target', async (t) => {
  const preview = { target: '/example/工作树', branch: 'topic', token: 'native', enabled: false, tip: 'a' };
  let response = null;
  const writes = [];
  const { host, container, find, button, click, input } = await privateTools(t, 'trees', {
    'worktree-plan': () => response,
    'worktree-create': (p) => {
      writes.push(p);
      throw new Error('登记失败');
    },
    'worktree-register': (p) => {
      writes.push(p);
      return {};
    },
  });
  await input(container.querySelectorAll('.git-tree-form select')[1], 'topic');
  await input(find('.git-tree-form input'), '工作树');
  await click('选择父目录并预览');
  assert.equal(find('.git-tree-preview'), null);
  assert.equal(container.ownerDocument.activeElement, find('.git-tree-form input'));
  let cancel;
  response = new Promise(resolve => { cancel = resolve; });
  await click('选择父目录并预览');
  const selector = find('.git-repo-select select');
  selector.focus();
  await act(async () => cancel(null));
  assert.equal(container.ownerDocument.activeElement, selector);
  response = preview;
  await click('选择父目录并预览');
  assert.equal(button('创建并登记工作树'), undefined);
  await click('取消预览');
  response = { ...preview, enabled: true };
  await click('选择父目录并预览');
  assert.equal(find('.git-tree-preview code').textContent, preview.target);
  await click('创建并登记工作树');
  assert.deepEqual(writes, []);
  host.approved = true;
  await click('创建并登记工作树');
  assert.match(container.textContent, /登记失败/);
  await click('补登记工作树');
  assert.deepEqual(writes, Array(2).fill({ id: 'one', revision: 'r', token: 'native' }));
  assert.match(container.textContent, /已登记 .*工作树/);
});

test('rebase preview requires a fresh order, privacy acknowledgement and explicit confirmation', async (t) => {
  const { host, find, button, click } = await privateTools(t, 'plan', {
    'rebase-plan': () => ({
      token: 'bound',
      base: 'root',
      head: 'c',
      branch: 'current',
      rows: ['a', 'b', 'c'].map((id) => ({ id, subject: id })),
    }),
    'rebase-execute': () => ({}),
  });
  assert.equal(button('执行变基').disabled, true);
  await click('下移');
  await click(find('.git-replay-guard input'));
  assert.equal(button('执行变基').disabled, false);
  await click('执行变基');
  assert.equal(
    host.calls.some((c) => c.action === 'rebase-execute'),
    false,
  );
  await click(find('.git-reorder:last-child input'));
  assert.equal(button('执行变基').disabled, true);
  host.approved = true;
  await click(find('.git-replay-guard input'));
  await click('执行变基');
  assert.deepEqual(host.calls.find((c) => c.action === 'rebase-execute').payload, {
    id: 'one',
    revision: 'r',
    token: 'bound',
    count: 3,
    order: ['b', 'a', 'c'],
    merged: ['c'],
    privateConfirmed: true,
  });
});

test('rebase recovery binds undo, continue and abort requests to the reviewed revision', async (t) => {
  const { host, container, find, button, click } = await privateTools(t, 'recovery', {
    'rebase-undo-plan': () => ({ branch: 'topic', head: 'after', original: 'before', token: 'undo' }),
    'rebase-undo': () => ({}),
    'rebase-continue': () => ({}),
    'rebase-abort': () => ({}),
  });
  await click('预览撤销上次变基');
  assert.equal(button('撤销变基').disabled, true);
  await click(find('.git-replay-guard input'));
  host.approved = true;
  await click('撤销变基');
  assert.deepEqual(host.calls.find((c) => c.action === 'rebase-undo').payload, {
    id: 'one',
    revision: 'r',
    token: 'undo',
    privateConfirmed: true,
  });
  host.operation = {
    kind: 'rebase',
    source: 'abcd',
    subject: '修正说明',
    branch: 'topic',
    step: 2,
    total: 3,
    canContinue: false,
    canAbort: true,
    index: 'first',
  };
  await click(find('[aria-label="更新仓库状态"]'));
  assert.match(container.textContent, /修正说明/);
  assert.equal(button('继续变基').disabled, true);
  await click('中止变基');
  host.operation = { ...host.operation, canContinue: true, canAbort: false, index: 'second' };
  await click(find('[aria-label="更新仓库状态"]'));
  assert.equal(button('中止变基').disabled, true);
  await click('继续变基');
  for (const [action, index] of [
    ['rebase-abort', 'first'],
    ['rebase-continue', 'second'],
  ])
    assert.deepEqual(host.calls.find((c) => c.action === action).payload, {
      id: 'one',
      revision: 'r',
      index,
    });
  host.operation = { ...host.operation, canContinue: false, canAbort: true, closeOnly: true, index: 'closed' };
  await click(find('[aria-label="更新仓库状态"]'));
  assert.equal(button('继续变基').disabled, true);
  assert.match(container.textContent, /待核对原分支/);
  host.approved = false;
  await click('结束变基记录');
  assert.equal(host.calls.filter(c => c.action === 'rebase-abort').length, 1);
  host.approved = true;
  await click('结束变基记录');
  assert.equal(host.calls.filter(c => c.action === 'rebase-abort').at(-1).payload.index, 'closed');
});

test('local recovery keeps the selected reference scope and returns focus to the first and last entries', async (t) => {
  const { container, click, host } = await privateTools(t, 'recovery', {
    'rebase-undo-plan': () => ({}),
    'recovery-list': ({ recordScope }) => Array.from({ length: 100 }, (_, i) => ({
      key: String(i), commit: 'b'.repeat(40), time: '2026-03-10T10:10:00Z',
      reference: recordScope === 'branches' ? '修复/' + i : 'HEAD', description: 'commit ' + i,
    })),
    'recovery-preview': () => ({ token: 'checked', diff: '', head: 'a', commit: 'b' }),
  });
  await click('本地分支');
  const rows = container.querySelectorAll('.git-local .git-delta-row');
  assert.equal(rows.length, 100);
  assert.ok(rows[99].textContent.includes('修复/99'));
  for (const i of [0, 99]) {
    await click(rows[i]);
    const { payload } = host.calls.filter(call => call.action === 'recovery-preview').at(-1);
    assert.equal(payload.recordScope, 'branches');
    assert.equal(payload.key, String(i));
    await click('返回操作记录');
    assert.equal(container.ownerDocument.activeElement, rows[i]);
  }
});

test('discarding a hunk restores focus in the refreshed patch, including later pages', async (t) => {
  const file = { path: 'orders.txt', index: '.', work: 'M' };
  const repo = { id: 'orders', name: '订单服务' };
  const chunks = [
    '@@ -1 +1 @@\n-' + 'old\n-'.repeat(405) + 'end\n+first',
    '@@ -451 +45 @@\n-before\n+middle',
    '@@ -551 +145 @@\n-after\n+last',
  ];
  const events = [];
  const { container, window } = await mountWorkspace(
    t,
    'git',
    { edit: true },
    {
      'devkit:v1/FileMeta': { default: () => null },
      'devkit:v1/Confirmation': { useConfirmation: () => async () => true },
      'devkit:v1/operations': {
        opsRequest: async (_, action, input) => {
          switch (action) {
            case 'list':
              return [repo];
            case 'state':
              return {
                revision: String(chunks.length), branch: 'main', head: 'abc12345', worktree: true,
                files: [file], commits: [], references: [], remotes: [],
              };
            case 'review':
              return { text: chunks.join('\n'), token: 'v' + chunks.length, hunks: chunks.map((_, index) => ({ index })) };
            case 'discard':
              events.push([input.path, input.token, input.hunk]);
              chunks.splice(input.hunk, 1);
              return {};
            default:
              throw Error(action);
          }
        },
      },
    },
  );
  await act(async () => container.querySelector('.git-path').click());
  const more = Array.from(container.querySelectorAll('button')).find((button) => button.textContent.includes('继续显示'));
  assert.ok(more);
  await act(async () => more.click());
  const discard = () => container.querySelectorAll('.git-diff .hunk')[1].querySelectorAll('button')[1];
  await act(async () => discard().click());
  assert.deepEqual(events, [['orders.txt', 'v3', 1]]);
  assert.match(container.querySelector('.git-diff').textContent, /last/);
  assert.equal(window.document.activeElement, container.querySelectorAll('.git-diff .hunk')[1]);
  await act(async () => discard().click());
  assert.deepEqual(events[1], ['orders.txt', 'v2', 1]);
  assert.equal(window.document.activeElement, container.querySelector('.git-diff .hunk'));
});

test('removing a repository returns to the directory even when a single repository remains', async (t) => {
  const { host, container, window } = await git(t, false);
  const remove = Array.from(container.querySelectorAll('.git-repository-options button'))
    .find(button => button.textContent === '移除登记');
  assert.ok(remove);
  host.approve = false;
  await act(async () => remove.click());
  assert.equal(host.repos.length, 2);
  assert.equal(container.querySelector('.git-repo-select select').value, 'a');
  host.approve = true;
  await act(async () => remove.click());
  assert.deepEqual(host.repos.map(repo => repo.id), ['b']);
  assert.equal(container.querySelector('.git-repo-select'), null);
  assert.match(container.querySelector('.git-directory-row').textContent, /repo-b/);
  assert.equal(window.document.activeElement, container.querySelector('.git-directory input'));
});

test('first repository chooser restores a disabled trigger on cancel and respects later focus', async (t) => {
  let finish;
  const requests = [];
  const { container, window } = await mountWorkspace(
    t,
    'git',
    { edit: true },
    {
      'devkit:v1/FileMeta': { default: () => null },
      'devkit:v1/operations': {
        opsRequest: async (_, action) => {
          requests.push(action);
          if (action === 'list') return [];
          if (action === 'choose') return new Promise((resolve) => { finish = resolve; });
          throw Error(action);
        },
      },
    },
  );
  const { document } = window;
  const picker = container.querySelector('.git-empty button');
  const outside = document.body.appendChild(document.createElement('button'));
  for (const move of [false, true]) {
    picker.focus();
    await act(async () => picker.click());
    assert.equal(picker.disabled, true);
    picker.blur();
    if (move) outside.focus();
    await act(async () => finish(null));
    assert.equal(picker.disabled, false);
    assert.equal(document.activeElement, move ? outside : picker);
  }
  assert.deepEqual(requests, ['list', 'choose', 'choose']);
});
