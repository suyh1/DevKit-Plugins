import test from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

async function git(t, portal) {
  const host = {
    writes: [], fail: false, approve: true,
    repos: ['a', 'b'].map(id => ({ id, name: 'repo-' + id, access: { worktree: true, edit: true } })),
    state: {
      revision: 'v1', branch: 'main', head: 'abc12345', worktree: true, files: [{ index: 'A', work: '.', path: 'example.md' }],
      commits: [], references: [], remotes: [],
    },
  };
  function request(isPortal) {
    return async (section, action, input) => {
      assert.equal(section, 'git');
      assert.equal(isPortal, portal);
      const responses = {
        list: host.repos, state: host.state, review: undefined, 'head-commit': { id: host.state.head, message: 'previous' },
      };
      if (Object.hasOwn(responses, action)) return responses[action];
      host.writes.push({ isPortal, action, input });
      if (host.fail) throw Error('save failed');
      return {};
    };
  }
  const view = await mountWorkspace(t, 'git', { edit: true, portal, canSync: false }, {
    'devkit:v1/FileMeta': { default: () => null },
    'devkit:v1/Confirmation': { useConfirmation: () => async () => host.approve },
    'devkit:v1/operations': { opsRequest: request(false) },
    'devkit:v1/remote': { remoteRequest: request(true) },
  });
  const find = selector => view.container.querySelector(selector);
  const click = selector => act(async () => find(selector).click());
  const show = () => click('.git-open-commit');
  const review = () => click('.git-review-staged');
  const amend = () => click('.git-amend-choice input');
  const value = () => find('#git-message')?.value;
  const write = message => act(async () => {
    const input = find('#git-message');
    Object.getOwnPropertyDescriptor(view.window.HTMLTextAreaElement.prototype, 'value').set.call(input, message);
    input.dispatchEvent(new view.window.Event('input', { bubbles: true }));
  });
  const select = repo => act(async () => {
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
  test((portal ? 'portal' : 'desktop') + ' commits keep drafts scoped by repo, branch, mode and amend target', async t => {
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
  });
}

test('a failed commit retains text, successful commit clears only its own draft, and explicit discard requires confirmation', async t => {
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
  assert.deepEqual(host.writes.map(({ action, input }) => [action, input.message, input.amendHead]), [
    ['commit', 'amended', host.state.head], ['commit', 'amended', host.state.head], ['commit', 'final', undefined],
  ]);
});

test('edit revocation clears pending descriptions and a consumed compose request cannot reopen itself', async t => {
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
