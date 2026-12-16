import test from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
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
      Object.getOwnPropertyDescriptor(view.window.HTMLTextAreaElement.prototype, 'value').set.call(input, message);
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
    act(async () => [...container.querySelectorAll('button')].find((b) => b.textContent === label).click());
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
              { name: 'app', id: '1', published: true, access: { worktree: false, edit: false, sync: false } },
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
          if (action === 'compare-files')
            return v.path
              ? { from: 'old', target: 'abc', text: '@@ -1 +1 @@\n-before\n+after\n' }
              : { files, from: 'old' };
          if (action === 'trace-line') {
            assert.equal(v.line, 1);
            assert.equal(v.commit, 'abc');
            return { id: 'abc', line: 1, time: 1, author: 'dev', subject: 'fix', path: 'old.js' };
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
  await click(button(container, '标为已看'));
  await click(button(container, '返回文件'));
  assert.equal(window.document.activeElement, file);
  assert.match(container.textContent, /已看 1/);
  await click(button(container, '返回提交'));
  assert.equal(window.document.activeElement, commit);
  assert.ok(!container.textContent.includes('本机恢复'));
  assert.deepEqual(calls, ['list', 'state', 'compare-files', 'compare-files', 'trace-line']);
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
