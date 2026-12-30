import { fixture, serviceTest } from './service-fixture.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { renameSync, symlinkSync } from 'node:fs';
import {
  realpath,
  mkdir,
  mkdtemp,
  readFile,
  writeFile,
  rename,
  rm,
  symlink,
  readdir,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const { createGitWorkspace, desktop } = await fixture('git');
const nativeWrites = ['win32-x64', 'linux-x64', 'linux-arm64', 'darwin-arm64'].includes(
  process.platform + '-' + process.arch,
);
async function sample(t) {
  const temp = await realpath(tmpdir());
  const dir = await mkdtemp(path.join(temp, 'git-trees-'));
  t.after(async () => {
    assert.equal(path.dirname(await realpath(dir)), temp);
    await rm(dir, { force: true, recursive: true, maxRetries: 3 });
  });
  const source = path.join(dir, 'source');
  const parent = path.join(dir, '中文 空格');
  await mkdir(source);
  await mkdir(parent, { mode: 0o700 });
  const run = (cwd, ...args) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: 'pipe' }).trimEnd();
  const git = (...args) => run(source, ...args);
  git('init', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  git('config', 'core.hooksPath', path.join(dir, 'no-hooks'));
  git('config', 'user.email', 'tree@example.invalid');
  git('config', 'user.name', 'Test');
  git('config', 'commit.gpgsign', 'false');
  await writeFile(path.join(source, 'doc'), 'baseline\n');
  git('add', 'doc');
  git('commit', '-m', 'init');
  git('branch', 'repair');
  const manager = await createGitWorkspace(dir);
  const [{ id }] = await manager.request('register', { root: source });
  const call = (action, value = {}, ctx) => manager.request(action, { id, ...value }, ctx);
  const plan = (value = {}, ctx = {}) =>
    call(
      'worktree-plan',
      { branch: 'repair', name: '新工作树', ...value },
      { worktreeParent: parent, ...ctx },
    );
  const change = async (action, token, ctx) =>
    call(action, { token, revision: (await call('state')).revision }, ctx);
  return { dir, source, parent, manager, id, call, plan, change, run, git };
}
serviceTest(
  'worktree checkout leaves index, tracked and untracked data intact and registers independently',
  async (t) => {
    const { dir, source, parent, call, plan, change, run, git, id, manager } = await sample(t);
    // Git 2.48+ can otherwise leave behind a half-created tree with relative
    // markers that cannot pass the absolute ownership checks.
    git('config', '--local', 'worktree.useRelativePaths', 'true');
    await writeFile(path.join(source, 'doc'), 'staged');
    git('add', 'doc');
    await writeFile(path.join(source, 'doc'), 'working');
    await writeFile(path.join(source, 'notes'), 'private');
    const initial = git('status', '--porcelain=v2', '-z');
    const dialog = { showOpenDialog: async () => ({ canceled: true, filePaths: [parent] }) };
    assert.equal((await desktop(manager, 'worktree-plan', { id }, { dialog })).data, null);
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [parent] });
    const { data: preview } = await desktop(
      manager,
      'worktree-plan',
      { id, name: '新工作树', branch: 'repair', parent: dir },
      { dialog },
    );
    assert.equal(preview.target, path.join(parent, '新工作树'));
    assert.deepEqual(await readdir(parent), []);
    const { token, target } = preview;
    await assert.rejects(change('worktree-create', 'wrong'), { status: 409 });
    const payload = { id, token, revision: (await call('state')).revision };
    let result;
    assert.equal(preview.enabled, nativeWrites);
    if (preview.enabled) {
      await assert.rejects(desktop(manager, 'worktree-create', payload, { owner: 99 }), { status: 409 });
      let count = 0;
      await assert.rejects(
        desktop(manager, 'worktree-create', payload, {
          authorize() {
            if (++count === 3) throw new Error('revoked');
          },
        }),
        /revoked/,
      );
      assert.deepEqual(await readdir(parent), []);
      result = (await desktop(manager, 'worktree-create', payload, {})).data;
    } else {
      for (const action of ['worktree-create', 'worktree-register'])
        await assert.rejects(desktop(manager, action, payload, {}), /目前只支持预览/);
      result = await change('worktree-create', token);
    }
    assert.ok(result.notice.includes(target));
    assert.equal(git('config', '--local', 'worktree.useRelativePaths'), 'true');
    assert.equal(run(target, 'branch', '--show-current'), 'repair');
    assert.equal(run(target, 'status', '--porcelain'), '');
    assert.equal(await readFile(path.join(target, 'doc'), 'utf8'), 'baseline\n');
    assert.equal(git('status', '--porcelain=v2', '-z'), initial);
    assert.equal(git('show', ':doc'), 'staged');
    assert.equal(await readFile(path.join(source, 'doc'), 'utf8'), 'working');
    assert.equal(await readFile(path.join(source, 'notes'), 'utf8'), 'private');
    await assert.rejects(change('worktree-create', token), { status: 409 });
    const [original, linked] = await (await createGitWorkspace(dir)).request('list');
    assert.equal(original.id, id);
    assert.notEqual(linked.id, id);
    assert.equal(linked.root, target);
    assert.equal(linked.published, false);
    assert.equal(linked.policy.default, 'history');
    await assert.rejects(plan({ name: 'again' }), /占用/);
    await call('publish', { id: linked.id, published: true });
    await assert.rejects(plan({ name: 'another', branch: 'new', createBranch: true }), { status: 403 });
    await call('remove', { id: linked.id });
    assert.equal(run(target, 'branch', '--show-current'), 'repair');
    assert.equal((await call('list')).length, 1);
  },
);
serviceTest(
  'worktree creation rejects path races, parent replacement, occupied branches and stale references',
  async (t) => {
    const { dir, source, parent, call, plan, change, git } = await sample(t);
    await assert.rejects(call('worktree-plan', { parent, branch: 'repair', name: 'bad' }), { status: 400 });
    for (const name of ['.', '..', '跑/出', '..\\x', 'C:folder', '.git', 'LPT1.txt', 'NUL', 'x '])
      await assert.rejects(plan({ name }), { status: 400 });
    await assert.rejects(plan({}, { worktreeParent: source }), { status: 409 });
    await assert.rejects(plan({ branch: 'main' }), /占用/);
    const first = await plan();
    await mkdir(first.target);
    await writeFile(path.join(first.target, 'keep'), 'untouched');
    await assert.rejects(change('worktree-create', first.token), { status: 409 });
    assert.equal(await readFile(path.join(first.target, 'keep'), 'utf8'), 'untouched');
    const second = await plan({ name: 'link' });
    const renamed = path.join(dir, 'original');
    await rename(parent, renamed);
    await symlink(renamed, parent, process.platform === 'win32' ? 'junction' : 'dir');
    await assert.rejects(change('worktree-create', second.token), { status: 409 });
    await assert.rejects(plan({ name: 'link' }), { status: 409 });
    await rm(parent);
    await rename(renamed, parent);
    const moved = await plan({ name: 'stale' });
    git('branch', 'another');
    git('worktree', 'add', path.join(dir, 'external'), 'repair');
    await assert.rejects(change('worktree-create', moved.token), /占用/);
    assert.deepEqual(await readdir(parent), ['新工作树']);
    const third = await plan({ name: 'stale', branch: 'another' });
    git('commit', '--allow-empty', '-m', 'new tip');
    await assert.rejects(change('worktree-create', third.token), { status: 409 });
    const revoked = await plan({ name: 'revoked', branch: 'another' });
    await call('publish', { published: true });
    await assert.rejects(change('worktree-create', revoked.token), { status: 403 });
    for (const action of ['worktrees', 'worktree-plan', 'worktree-create', 'worktree-register'])
      await assert.rejects(call(action, { token: revoked.token }, { portal: true, edit: true }), {
        status: 403,
      });
    assert.deepEqual(await readdir(parent), ['新工作树']);
  },
);
serviceTest('worktree registration retry checks ownership and never recreates the checkout', async (t) => {
  const { change, plan, run, call } = await sample(t);
  const p = await plan({ branch: 'fix/repair', createBranch: true });
  let checks = 0;
  await assert.rejects(
    change('worktree-create', p.token, {
      authorize() {
        if (++checks === 6) throw new Error('模拟登记中断');
      },
    }),
    /登记失败/,
  );
  assert.equal(run(p.target, 'branch', '--show-current'), 'fix/repair');
  assert.equal((await call('list')).length, 1);
  await writeFile(path.join(p.target, 'notes'), 'must stay');
  await assert.rejects(change('worktree-create', p.token), { status: 409 });
  await change('worktree-register', p.token);
  assert.equal((await call('list')).length, 2);
  assert.equal(await readFile(path.join(p.target, 'notes'), 'utf8'), 'must stay');
  await assert.rejects(change('worktree-register', p.token), { status: 409 });
});

serviceTest('worktree preview and confirmation races never register a substituted target', async (t) => {
  const { change, plan, call, parent, dir } = await sample(t);
  const previous = await plan({ name: 'previous' });
  const current = await plan({ name: 'current' });
  await assert.rejects(change('worktree-create', previous.token), { status: 409 });
  await call('publish', { published: true });
  await call('publish', { published: false });
  await assert.rejects(change('worktree-create', current.token), { status: 409 });
  const latest = await plan({ name: 'race' });
  const elsewhere = path.join(dir, 'elsewhere');
  await mkdir(elsewhere);
  let count = 0;
  await assert.rejects(
    change('worktree-create', latest.token, {
      authorize() {
        if (++count === 3) {
          renameSync(latest.target, path.join(parent, 'same-empty'));
          symlinkSync(elsewhere, latest.target, process.platform === 'win32' ? 'junction' : 'dir');
        }
      },
    }),
    { status: 409 },
  );
  assert.deepEqual(await readdir(elsewhere), []);
  assert.equal((await call('list')).length, 1);
  assert.equal((await call('worktrees')).length, 1);
});

serviceTest(
  'worktree service permits one creator for a shared plan and rejects a same-name directory',
  async (t) => {
    const { plan, call, run, manager, id } = await sample(t);
    const preview = await plan({ name: 'work' });
    const { revision } = await call('state');
    const results = await Promise.allSettled(
      Array.from({ length: 2 }, () =>
        manager.request('worktree-create', { id, token: preview.token, revision }),
      ),
    );
    assert.equal(results.filter((item) => item.status === 'fulfilled').length, 1);
    assert.equal(results.find((item) => item.status === 'rejected').reason.status, 409);
    assert.equal(run(preview.target, 'branch', '--show-current'), 'repair');
    assert.equal((await call('list')).length, 2);
    await assert.rejects(plan({ name: 'work', branch: 'fresh', createBranch: true }), /目录已存在/);
  },
);

serviceTest(
  'desktop replay routes check host authorization, platform eligibility and undo ownership',
  async (t) => {
    const { source, call, git, id, manager } = await sample(t);
    git('switch', 'repair');
    for (const name of ['first', 'other']) {
      await writeFile(path.join(source, name), name);
      git('add', name);
      git('commit', '-m', name);
    }
    const original = git('rev-parse', 'HEAD');
    const { data: preview } = await desktop(manager, 'rebase-plan', { id, count: 2 }, {});
    const value = {
      id,
      revision: (await call('state')).revision,
      token: preview.token,
      count: 2,
      order: preview.rows.map((r) => r.id).reverse(),
      merged: [],
      privateConfirmed: true,
    };
    assert.equal(!preview.blocked, nativeWrites);
    if (preview.blocked) {
      assert.match(preview.blocked, /本平台/);
      for (const action of ['rebase-execute', 'rebase-undo', 'rebase-continue', 'rebase-abort'])
        await assert.rejects(desktop(manager, action, value, {}), /目前只支持预演/);
      assert.equal(git('rev-parse', 'HEAD'), original);
      return;
    }
    let count = 0;
    await assert.rejects(
      desktop(manager, 'rebase-execute', value, {
        authorize() {
          if (++count === 2) throw new Error('revoked');
        },
      }),
      /revoked/,
    );
    assert.equal(git('rev-parse', 'HEAD'), original);
    await desktop(manager, 'rebase-execute', value, {});
    assert.notEqual(git('rev-parse', 'HEAD'), original);
    const { data: undo } = await desktop(manager, 'rebase-undo-plan', { id }, {});
    assert.equal(undo.original, original);
    await desktop(
      manager,
      'rebase-undo',
      { id, revision: (await call('state')).revision, token: undo.token, privateConfirmed: true },
      {},
    );
    assert.equal(git('rev-parse', 'HEAD'), original);
    await call('publish', { published: true });
    for (const action of [
      'rebase-plan',
      'rebase-undo-plan',
      'rebase-execute',
      'rebase-continue',
      'rebase-abort',
      'rebase-undo',
    ]) {
      await assert.rejects(call(action, value, { portal: true, edit: true }), { status: 403 });
      await assert.rejects(desktop(manager, action, value, {}), { status: 403 });
    }
  },
);

serviceTest('remote administrator manages private repositories only with edit and publishes explicitly', async (t) => {
  const { source, parent, dir, id } = await sample(t);
  const api = await fixture('git');
  const manager = await api.open({ directory: dir });
  const records = [];
  const guest = (action, input = {}, { admin = true, edit = true, token = 'session-a', visitor = 'ops' } = {}) =>
    api.guest(manager, {
      section: 'git', action, body: async () => input, services: { git: { enabled: true, edit } },
      session: { visitor, remoteAdmin: admin }, token, ensureCurrentSession() {},
      audit: { record(...row) { records.push(row); } },
      json(status, data) { assert.equal(status, 200); return data; },
    });
  for (const rights of [{ admin: false }, { admin: 'true' }, { edit: false },
    { visitor: '', admin: false }, { visitor: '', admin: 'true' }, { visitor: '', edit: false }, { visitor: '', token: '' }]) {
    const spoof = { remoteAdmin: true, edit: true, root: source, id };
    assert.deepEqual(await guest('list', spoof, rights), []);
    await assert.rejects(guest('register', spoof, rights), { status: 403 });
    await assert.rejects(guest('publish', { ...spoof, published: true }, rights), { status: 403 });
    await assert.rejects(guest('remove', spoof, rights), { status: 403 });
    await assert.rejects(guest('state', spoof, rights), { status: 404 });
  }
  const [entry] = await guest('list');
  const password = { visitor: '', token: 'shared-password-session' };
  assert.deepEqual(await guest('list', {}, password), [entry]);
  await assert.rejects(guest('policy', { id, policy: { default: 'edit', visitors: [] } }, password), { status: 403 });
  assert.equal(entry.root, source);
  assert.equal(entry.published, false);
  assert.equal(entry.access.sync, false);
  assert.equal(entry.policy, undefined);
  assert.deepEqual(entry.sharing, { default: 'history', exceptions: [] });
  await assert.rejects(guest('policy', { id, policy: { default: 'edit', visitors: [] } }), { status: 403 });
  await assert.rejects(guest('fetch', { id }), { status: 403 });
  assert.equal((await guest('worktrees', { id })).length, 1);
  const plan = await guest('worktree-plan', { id, parent, name: 'fix', branch: 'repair' });
  assert.equal(plan.target, path.join(parent, 'fix'));
  if (plan.enabled) {
    const revision = (await guest('state', { id })).revision;
    await assert.rejects(guest('worktree-create', { id, token: plan.token, revision }, { token: 'different' }));
  }
  const [, clone] = await guest('clone', { source, parent }, password);
  assert.equal(clone.published, false);
  assert.equal(clone.root, path.join(parent, 'source'));
  await guest('remove', { id: clone.id }, password);
  const [, registered] = await guest('register', { root: clone.root, published: true }, password);
  assert.equal(registered.published, false);
  assert.ok(records.some(([actor, key, status]) => actor === '' && key === 'git.register' && status === 'ok'));
  assert.deepEqual(await guest('list', {}, { ...password, admin: false }), []);
  assert.deepEqual(await guest('list', {}, { admin: false }), []);
  await manager.request('policy', {
    id, policy: { default: 'history', visitors: [{ name: 'another', level: 'edit' }] },
  });
  const [published] = await guest('publish', { id, published: true, policy: { default: 'collaborate' } });
  assert.deepEqual(published.sharing, { default: 'history', exceptions: ['edit'] });
  assert.ok(!JSON.stringify(published).includes('another'));
  const [ordinary] = await guest('list', {}, { admin: false });
  assert.equal(ordinary.access.worktree, false);
  assert.equal(ordinary.sharing, undefined);
  assert.equal(ordinary.root, undefined);
  await guest('publish', { id, published: false });
  assert.deepEqual(await guest('list', {}, { admin: false }), []);
  assert.equal((await manager.request('list'))[0].policy.visitors[0].name, 'another');
  assert.equal(records.filter(([, key, status]) => key === 'git.publish' && status === 'ok').length, 2);
  assert.ok(records.some(([, key, status]) => key === 'git.register' && status === 'denied'));
  assert.ok(records.some(([, key, status]) => key === 'git.clone' && status === 'ok'));
  assert.ok(!JSON.stringify(records).includes(dir));
});
