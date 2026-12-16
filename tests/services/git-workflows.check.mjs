import { fixture as serviceFixture, serviceTest } from './service-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, rm, realpath, rename, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const { createGitWorkspace } = await serviceFixture('git');

serviceTest(
  'reviewed patch bytes, hunks, merge resolution, first push, history, clone and scoped visitors',
  async (t) => {
    const parent = await realpath(tmpdir()),
      folder = await mkdtemp(path.join(parent, 'devkit-git-flow-'));
    t.after(async () => {
      assert.equal(path.dirname(await realpath(folder)), parent);
      await rm(folder, { recursive: true, force: true });
    });
    const root = path.join(folder, 'source'),
      bare = path.join(folder, 'upstream.git');
    await mkdir(root);
    const git = (...args) =>
      execFileSync('git', args, {
        cwd: root,
        encoding: 'utf8',
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      }).trim();
    git('init', '-b', 'main');
    git('config', 'core.autocrlf', 'false');
    git('config', 'user.email', 'review@example.invalid');
    git('config', 'user.name', 'Review');
    git('config', 'commit.gpgsign', 'false');
    const file = 'two blocks.txt',
      location = path.join(root, file),
      base = Array.from({ length: 25 }, (_, i) => 'line ' + i).join('\n') + '\n';
    await writeFile(location, base);
    git('add', '--', file);
    git('commit', '-m', 'Initial body');
    const initial = git('rev-parse', 'HEAD');
    const manager = await createGitWorkspace(folder),
      [{ id }] = await manager.request('register', { root });
    const call = (a, v = {}, ctx) => manager.request(a, { ...v, id }, ctx);
    const state = () => call('state');
    const change = async (a, v = {}) => call(a, { revision: (await state()).revision, ...v });
    const review = (staged = false) => call('review', { path: file, staged });
    // A file stays "modified" while its reviewed contents change.
    const changeA = base.replace('line 0', 'first A').replace('line 24', 'last A');
    await writeFile(location, changeA);
    const a = await review(),
      revision = (await state()).revision;
    assert.equal(a.hunks.length, 2);
    await writeFile(location, changeA.replace('first A', 'first B'));
    await assert.rejects(call('stage', { revision, path: file, token: a.token }), { status: 409 });
    assert.equal(git('diff', '--cached', '--name-only'), '');
    const b = await review();
    await change('stage', { path: file, hunk: 0, token: b.token });
    assert.match(git('diff', '--cached'), /\+first B/);
    assert.doesNotMatch(git('diff', '--cached'), /last A/);
    await change('unstage', { path: file, hunk: 0, token: (await review(true)).token });
    assert.equal(git('diff', '--cached', '--name-only'), '');
    const fresh = 'new.txt';
    await writeFile(path.join(root, fresh), 'A');
    const before = await call('review', { path: fresh });
    await writeFile(path.join(root, fresh), 'B');
    await assert.rejects(change('stage', { path: fresh, token: before.token }), { status: 409 });
    git('add', '.');
    git('commit', '-m', 'New material');
    git('branch', 'topic');
    await writeFile(location, 'current\n');
    git('commit', '-am', 'Main version');
    git('switch', 'topic');
    await writeFile(location, 'topic\n');
    git('commit', '-am', 'Topic version');
    const topic = git('rev-parse', 'HEAD');
    git('switch', 'main');
    assert.match(await call('compare', { base: git('rev-parse', 'HEAD'), target: topic }), /\+topic/);
    const start = () => change('merge', { name: 'refs/heads/topic', target: topic });
    await start();
    assert.ok((await state()).mergeHead);
    await change('merge-abort');
    assert.equal(await readFile(location, 'utf8'), 'current\n');
    await start();
    const conflict = await call('conflict', { path: file });
    assert.equal(conflict.ours.text, 'current\n');
    assert.equal(conflict.theirs.text, 'topic\n');
    await assert.rejects(change('merge-continue'), { status: 409 });
    await change('resolve', { path: file, side: 'manual', text: 'combined\n', token: conflict.token });
    await change('merge-continue');
    assert.equal(git('show', 'HEAD:' + file), 'combined');
    assert.equal(git('show', '-s', '--format=%P').split(' ').length, 2);
    git('init', '--bare', '-b', 'main', bare);
    git('remote', 'add', 'origin', bare);
    const plan = await call('push-plan', { remote: 'origin' });
    assert.equal(plan.target, 'main');
    assert.equal(plan.first, true);
    await assert.rejects(change('push', { remote: 'origin', token: 'old' }), { status: 409 });
    await change('push', { remote: 'origin', token: plan.token });
    assert.equal(git('rev-parse', '--abbrev-ref', '@{u}'), 'origin/main');
    const destination = path.join(folder, 'copies');
    await mkdir(destination);
    const clone = (await manager.request('clone', { source: bare, parent: destination })).at(-1);
    assert.equal(clone.published, false);
    assert.equal((await readFile(path.join(clone.root, file), 'utf8')).replaceAll('\r\n', '\n'), 'combined\n');
    await assert.rejects(manager.request('clone', { source: bare, parent: destination }), { status: 409 });
    const login = (visitor) => ({ portal: true, edit: true, sync: true, visitor });
    await call('policy', {
      policy: {
        default: 'none',
        visitors: [
          { name: 'reader', level: 'history' },
          { name: 'writer', level: 'edit' },
        ],
      },
    });
    await call('publish', { published: true });
    assert.deepEqual(await call('list', {}, login('')), []);
    assert.deepEqual(await call('list', {}, login('other')), []);
    await writeFile(path.join(root, 'private.txt'), 'Unpublished');
    const publicState = await call('state', {}, login('reader'));
    assert.equal(publicState.worktree, false);
    assert.deepEqual(publicState.files, []);
    for (const action of ['review', 'conflict', 'stage', 'stash-show', 'push', 'merge', 'resolve'])
      await assert.rejects(call(action, { path: 'private.txt' }, login('reader')), { status: 403 });
    assert.equal((await call('list', {}, login('writer')))[0].access.sync, false);
    assert.ok((await call('state', {}, login('writer'))).files.some((f) => f.path === 'private.txt'));
    // Create a long history with fast-import in the isolated fixture.
    const script = Array.from(
      { length: 2000 },
      (_, i) =>
        'commit refs/heads/long\ncommitter Review <review@example.invalid> ' +
        (1800000000 + i) +
        ' +0000\ndata ' +
        ('Sequence ' + i).length +
        '\nSequence ' +
        i +
        '\n' +
        (i === 0 ? 'from ' + initial + '\n' : '') +
        '\n',
    ).join('');
    execFileSync('git', ['fast-import', '--quiet'], { cwd: root, input: script, windowsHide: true });
    const firstPage = await call('history', {}, login('reader'));
    assert.equal(firstPage.commits.length, 200);
    assert.equal(firstPage.more, true);
    const second = await call('history', { offset: 200, snapshot: firstPage.snapshot }, login('reader'));
    assert.equal(second.commits.length, 200);
    const last = await call(
      'history',
      { offset: 2000, branch: 'refs/heads/long', snapshot: firstPage.snapshot },
      login('reader'),
    );
    assert.deepEqual(
      last.commits.map((c) => c.id),
      [initial],
    );
    assert.equal(last.more, false);
    assert.match(await call('show', { commit: initial }, login('reader')), /Initial body/);
    assert.equal(
      (await call('history', { path: file, query: 'Initial body', field: 'message' }, login('reader'))).commits[0]
        .id,
      initial,
    );
    assert.equal(
      (await call('history', { query: initial.slice(0, 12), field: 'hash' }, login('reader'))).commits[0].id,
      initial,
    );
    assert.match(await call('compare', { base: initial, target: topic }, login('reader')), /\+topic/);
  },
);

serviceTest(
  'file and hunk discard, reversible commits and stash actions preserve the correct Git layer',
  async (t) => {
    const folder = await mkdtemp(path.join(tmpdir(), 'devkit-git-edits-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    const root = path.join(folder, 'repo');
    await mkdir(root);
    const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trimEnd();
    git('init');
    git('config', 'user.name', 'Test');
    git('config', 'user.email', 'test@example.invalid');
    git('config', 'commit.gpgsign', 'false');
    git('config', 'diff.relative', 'true');
    git('config', 'core.autocrlf', 'false');
    const manager = await createGitWorkspace(folder);
    const [{ id }] = await manager.request('register', { root });
    const request = (action, args = {}, access) => manager.request(action, { id, ...args }, access);
    const state = () => request('state');
    const change = async (action, args, access) =>
      request(action, { revision: (await state()).revision, ...args }, access);
    const file = 'nested/sp ace [1].txt';
    await mkdir(path.join(root, 'nested'));
    const location = path.join(root, file);
    const base = Array.from({ length: 25 }, (_, i) => 'line ' + i + '\n').join('');
    await writeFile(location, base);
    const emptyFile = 'empty.bin';
    await writeFile(path.join(root, emptyFile), '');
    const files = [{ path: file }, { path: emptyFile }];
    const edit = async (action, hunk) => {
      const { token } = await request('review', { path: file, staged: action === 'unstage' });
      return change(action, { path: file, token, hunk });
    };

    await assert.rejects(change('commit', { message: 'incomplete', stageAll: true, files: files.slice(1) }), {
      status: 409,
    });
    await change('commit', { message: 'initial\n\nBody', stageAll: true, files });
    const initial = (await state()).head;
    assert.equal((await change('undo-commit', { head: initial })).message, 'initial\n\nBody');
    assert.equal((await state()).head, '');
    assert.equal(git('rev-parse', 'ORIG_HEAD'), initial);
    assert.equal(git('show', ':' + file), base.trimEnd());
    assert.equal(await readFile(location, 'utf8'), base);
    await change('commit', { message: 'initial again' });
    const parent = (await state()).head;
    const staged = base.replace('line 0\n', 'staged\n');
    await writeFile(location, staged);
    await edit('stage');
    const work = staged.replace('line 2\n', 'first work\n').replace('line 24\n', 'second work\n');
    await writeFile(location, work);
    assert.equal((await request('review', { path: file })).hunks.length, 2);
    await edit('discard', 1);
    assert.equal(await readFile(location, 'utf8'), work.replace('second work\n', 'line 24\n'));
    assert.equal(git('show', ':' + file), staged.trimEnd());
    const stale = await request('review', { path: file });
    await writeFile(location, work);
    await assert.rejects(change('discard', { path: file, token: stale.token }), { status: 409 });
    await edit('discard');
    assert.equal(await readFile(location, 'utf8'), staged);
    await writeFile(location, work);
    await change('commit', { message: 'second' });
    const second = (await state()).head;
    assert.equal((await request('head-commit', { head: second })).message, 'second');
    await assert.rejects(change('commit', { message: 'stale amend', amendHead: initial }), { status: 409 });
    await change('commit', { message: 'amended\n\nBody', amendHead: second });
    assert.equal(git('log', '-1', '--format=%B'), 'amended\n\nBody');
    assert.equal(git('show', 'HEAD:' + file), staged.trimEnd());
    await assert.rejects(change('undo-commit', { head: second }), { status: 409 });
    assert.equal((await change('undo-commit', { head: (await state()).head })).message, 'amended\n\nBody');
    assert.equal((await state()).head, parent);
    assert.equal(await readFile(location, 'utf8'), work);
    assert.equal(git('show', ':' + file), staged.trimEnd());
    await edit('unstage');
    assert.equal(git('show', ':' + file), base.trimEnd());
    assert.equal(await readFile(location, 'utf8'), work);

    await change('stash-save', { message: 'saved' });
    const [entry] = (await state()).stashes;
    const stash = { stash: entry.id, ref: entry.ref };
    await assert.rejects(change('stash-drop', { ...stash, ref: 'stash@{1}' }), { status: 404 });
    await change('stash-pop', stash);
    assert.equal((await state()).stashes.length, 0);
    assert.equal(await readFile(location, 'utf8'), work);
    await change('stash-save', { message: 'again' });
    const [again] = (await state()).stashes;
    await change('stash-drop', { stash: again.id, ref: again.ref });
    assert.equal(await readFile(location, 'utf8'), base);

    await rm(location);
    await edit('discard');
    assert.equal(await readFile(location, 'utf8'), base);
    git('rm', '--cached', '--', file);
    // Staged deletion and an untracked replacement share a path but have different diffs.
    assert.match((await request('review', { path: file })).text, /new file mode/);
    assert.match((await request('review', { path: file, staged: true })).text, /deleted file mode/);
    await edit('discard');
    await assert.rejects(readFile(location), { code: 'ENOENT' });
    await edit('unstage');
    await edit('discard');
    assert.equal(await readFile(location, 'utf8'), base);

    await writeFile(location, work);
    const extra = path.join(root, 'untracked.bin');
    await writeFile(extra, Buffer.from([0, 255, 128]));
    const discardFiles = [{ path: file }, { path: 'untracked.bin' }];
    const plan = () => change('discard-plan', { files: discardFiles });
    const beforeEdit = await plan();
    await writeFile(location, work + 'later');
    await assert.rejects(change('discard', { files: discardFiles, ...beforeEdit }), { status: 409 });
    assert.deepEqual(await readFile(extra), Buffer.from([0, 255, 128]));
    assert.equal(await readFile(location, 'utf8'), work + 'later');
    await change('discard', { files: discardFiles, ...(await plan()) });
    assert.equal(await readFile(location, 'utf8'), base);
    await assert.rejects(readFile(extra), { code: 'ENOENT' });

    await request('publish', { published: true });
    await request('policy', { policy: { default: 'worktree', visitors: [] } });
    for (const action of ['discard', 'undo-commit', 'stash-pop', 'stash-drop', 'commit'])
      await assert.rejects(change(action, {}, { portal: true, edit: true }), { status: 403 });
  },
);

async function reviewFixture(t) {
  const temp = await realpath(tmpdir()),
    dir = await mkdtemp(path.join(temp, 'devkit-review-'));
  t.after(async () => {
    assert.equal(path.dirname(await realpath(dir)), temp);
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  const root = path.join(dir, 'app');
  await mkdir(root);
  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true, stdio: 'pipe' }).trim();
  git('init', '-b', 'main');
  for (const [key, v] of [
    ['user.name', 'Review'],
    ['user.email', 'test@example.invalid'],
    ['core.autocrlf', 'false'],
    ['commit.gpgsign', 'false'],
  ])
    git('config', key, v);
  const manager = await createGitWorkspace(dir);
  const [{ id }] = await manager.request('register', { root });
  const call = (action, value = {}, actor) => manager.request(action, { id, ...value }, actor);
  const change = async (action, value) => call(action, { revision: (await call('state')).revision, ...value });
  const write = (name, data) => writeFile(path.join(root, name), data);
  const commit = (msg) => {
    git('add', '.');
    git('commit', '-m', msg);
    return git('rev-parse', 'HEAD');
  };
  return { call, git, change, write, commit, root, dir, id, manager };
}

serviceTest(
  'history-only summaries, filtered history, first parent and fork comparisons, rename lineage',
  async (t) => {
    const { call, git, write, commit } = await reviewFixture(t);
    assert.equal((await call('summary')).head, '');
    const old = '目录 1.txt',
      file = '中文 3.txt';
    await write(old, 'first\nlast\n');
    const original = commit('root');
    git('branch', 'topic');
    await write('main.md', 'on main\n');
    const main = commit('main only');
    git('switch', 'topic');
    git('mv', old, 'temp');
    commit('rename');
    git('mv', 'temp', file);
    commit('rename again');
    await write(file, 'updated\nlast\n');
    await write('test.bin', Buffer.from([0, 1, 2]));
    const target = commit('updated topic');
    await write('private', 'not committed');
    await call('publish', { published: true });
    const visitor = { portal: true, visitor: 'reader' };
    assert.equal((await call('summary')).changed, 1);
    assert.equal(Object.hasOwn(await call('summary', {}, visitor), 'changed'), false);
    const h = await call(
      'history',
      {
        branch: 'refs/heads/topic',
        author: 'Review',
        path: file,
        query: 'updated',
        since: 1,
        until: Math.floor(Date.now() / 1000) + 5,
      },
      visitor,
    );
    assert.deepEqual(
      h.commits.map((c) => c.id),
      [target],
    );
    await assert.rejects(call('history', { branch: '--all' }, visitor));
    const compare = (mode) => call('compare-files', { base: main, target, mode }, visitor);
    assert.ok((await compare('direct')).files.some((f) => f.path === 'main.md'));
    const fork = await compare('fork');
    assert.equal(fork.from, original);
    assert.ok(!fork.files.some((f) => f.path === 'main.md'));
    assert.equal(fork.files.find((f) => f.path === 'test.bin').binary, true);
    assert.equal(
      (await call('compare-files', { mode: 'commit', target: original }, visitor)).files[0].status,
      'A',
    );
    assert.match((await call('compare-files', { mode: 'commit', target, path: file }, visitor)).text, /\+updated/);
    const trace = await call('trace-line', { commit: target, path: file, line: 2 }, visitor);
    assert.equal(trace.path, old);
    assert.equal(trace.id, original);
    assert.ok(!JSON.stringify(trace).includes('@'));
    const history = await call('file-history', { commit: target, path: file }, visitor);
    assert.equal(history.rows.at(-1).id, original);
    assert.equal(history.rows.filter((x) => x.renamedFrom).length, 2);
    for (const path of ['test.bin', 'private', '../app/' + file])
      await assert.rejects(call('trace-line', { commit: target, path, line: 1 }, visitor));
    await call('publish', { published: false });
    await assert.rejects(call('trace-line', { commit: target, path: file, line: 1 }, visitor), { status: 404 });
  },
);

serviceTest(
  'line staging is derived from the indexed diff, reversible, and rejects stale selections or discards',
  async (t) => {
    const { git, call, change, write, commit } = await reviewFixture(t);
    const file = '示例.txt';
    const original = 'first\r\nsecond\r\nthird';
    const fixed = 'first\r\nfixed\r\nthird';
    const work = 'first\r\nfixed\r\nlog\r\nthird';
    await write(file, original);
    commit('base');
    await write(file, work);
    const review = await call('review', { path: file });
    assert.equal(review.lineGroups.length, 2);
    const payload = { path: file, lines: [review.lineGroups[0][0]], token: review.token };
    const preview = await call('line-preview', payload);
    assert.match(preview, /\+fixed\r/);
    assert.doesNotMatch(preview, /\+log/);
    assert.equal(git('show', ':' + file), original);
    await assert.rejects(change('discard', payload), { status: 400 });
    await assert.rejects(change('stage', { ...payload, lines: [999] }), { status: 400 });
    await change('stage', payload);
    assert.equal(git('show', ':' + file), fixed);
    const staged = await call('review', { path: file, staged: true });
    const reverse = { path: file, lines: [staged.lineGroups[0][0]], token: staged.token };
    await call('line-preview', { ...reverse, staged: true });
    await change('unstage', reverse);
    assert.equal(git('show', ':' + file), original);
    await write(file, work + ' external');
    await assert.rejects(change('stage', payload), { status: 409 });
    await assert.rejects(call('line-preview', { ...payload, revision: undefined }, { portal: true }));
  },
);

serviceTest(
  'private recovery branch and worktree isolation; cherry-pick, revert, replay preview and restart',
  async (t) => {
    const { git, call, change, write, commit, root, dir, manager, id } = await reviewFixture(t);
    await write('one', 'one\n');
    const start = commit('initial');
    git('switch', '-c', 'topic');
    await write('two', 'two\n');
    const added = commit('added');
    await write('three', 'three\n');
    const tip = commit('three');
    assert.deepEqual(
      (await call('rebase-plan', { count: 2 })).rows.map((r) => r.id),
      [added, tip],
    );
    git('branch', 'linked-topic');
    await assert.rejects(call('rebase-plan', { count: 2 }), { status: 409 });
    const other = path.join(dir, 'other');
    git('worktree', 'add', other, 'linked-topic');
    const trees = await call('worktrees');
    assert.equal(trees.length, 2);
    assert.equal(trees.find((r) => r.current).branch, 'topic');
    const registered = await manager.request('register', { root: other });
    await manager.request('publish', { id: registered[1].id, published: true });
    await assert.rejects(call('worktrees'), { status: 403 });
    await assert.rejects(call('recovery-list'), { status: 403 });
    await manager.request('publish', { id: registered[1].id, published: false });
    git('switch', 'main');
    const pick = { source: added, kind: 'cherry-pick' };
    const plan = await call('apply-commit-plan', pick);
    await assert.rejects(change('apply-commit', { ...pick, token: 'wrong' }), { status: 409 });
    await change('apply-commit', { ...pick, token: plan.token });
    assert.equal(git('show', ':two'), 'two');
    const restore = { kind: 'revert', source: git('rev-parse', 'HEAD') };
    const reverse = await call('apply-commit-plan', restore);
    await change('apply-commit', { ...restore, token: reverse.token });
    assert.equal(git('diff', start, 'HEAD'), '');
    const records = await call('recovery-list');
    const { key } = records.find((r) => r.commit === restore.source);
    const { token } = await call('recovery-preview', { key });
    await write('private', 'dirty\n');
    git('add', 'private');
    const before = git('status', '--porcelain');
    const old = git('rev-parse', 'HEAD');
    await change('recovery-branch', { key, token, name: 'saved' });
    assert.equal(git('rev-parse', 'saved'), restore.source);
    assert.equal(git('rev-parse', 'HEAD'), old);
    assert.equal(git('status', '--porcelain'), before);
    await assert.rejects(change('recovery-branch', { key, token, name: 'saved' }));
    git('commit', '-m', 'private');
    await call('publish', { published: true });
    await assert.rejects(call('recovery-list', {}, { portal: true, visitor: 'reader' }), { status: 403 });
    await call('publish', { published: false });
    git('switch', 'topic');
    await write('one', 'topic\n');
    const divergent = commit('conflicting change');
    git('switch', 'main');
    await write('one', 'on main\n');
    const prior = commit('on main');
    const conflict = { kind: 'cherry-pick', source: divergent };
    const apply = async () =>
      change('apply-commit', { ...conflict, token: (await call('apply-commit-plan', conflict)).token });
    await apply();
    const reopened = await createGitWorkspace(dir);
    const state = await reopened.request('state', { id });
    assert.equal(state.operation.kind, 'cherry-pick');
    await reopened.request('apply-abort', { id, revision: state.revision });
    assert.equal(git('rev-parse', 'HEAD'), prior);
    assert.equal(git('status', '--porcelain'), '');
    await apply();
    const view = await call('conflict', { path: 'one' });
    assert.equal(view.base.text, 'one\n');
    await assert.rejects(
      change('resolve', { path: 'one', side: 'manual', token: view.token, text: view.merged }),
      { status: 409 },
    );
    await change('resolve', { path: 'one', side: 'manual', token: view.token, text: 'combined\n' });
    await assert.rejects(change('apply-abort', {}), { status: 409 });
    await change('apply-continue', { index: (await call('state')).operation.index });
    assert.equal(git('show', 'HEAD:one'), 'combined');
    assert.equal((await call('state')).operation, null);
  },
);

serviceTest(
  'worktree locks, missing folders and uncommitted edits on both sides of a shared common directory',
  async (t) => {
    const { git, call, write, commit, root, dir, manager, id } = await reviewFixture(t);
    await write('original.txt', 'initial\n');
    const tip = commit('start');
    await write('original.txt', 'staged version\n');
    git('add', 'original.txt');
    await write('original.txt', 'dirty working version\n');
    await write('new.txt', 'work in progress\n');
    const before = git('status', '--porcelain=v2');
    const other = path.join(dir, '带 空格的临时工作树');
    git('branch', 'other');
    git('worktree', 'add', other, 'other');
    git('worktree', 'lock', '--reason', 'fixture', other);
    const trees = await call('worktrees');
    assert.equal(trees.length, 2);
    const linked = trees.find((row) => !row.current);
    assert.equal(linked.branch, 'other');
    assert.equal(linked.locked, true);
    assert.equal(path.relative(linked.folder, other), '');
    const [, second] = await manager.request('register', { root: other });
    await writeFile(path.join(other, 'original.txt'), 'linked work\n');
    const repoIds = [id, second.id];
    const states = await Promise.all(repoIds.map((id) => manager.request('state', { id })));
    const attempts = await Promise.allSettled(
      repoIds.map((id, i) => manager.request('tag', { id, name: 'v' + i, revision: states[i].revision })),
    );
    assert.equal(attempts.filter((row) => row.status === 'fulfilled').length, 1);
    const skipped = attempts.findIndex((row) => row.status === 'rejected');
    assert.equal(attempts[skipped].reason.status, 409);
    assert.match(attempts[skipped].reason.message, /关联工作树/);
    await manager.request('tag', {
      id: repoIds[skipped],
      name: 'v' + skipped,
      revision: states[skipped].revision,
    });
    assert.equal(git('rev-parse', 'v0'), tip);
    assert.equal(git('rev-parse', 'v1'), tip);
    assert.equal(git('status', '--porcelain=v2'), before);
    assert.equal(git('show', ':original.txt'), 'staged version');
    assert.equal(await readFile(path.join(root, 'original.txt'), 'utf8'), 'dirty working version\n');
    assert.equal(await readFile(path.join(other, 'original.txt'), 'utf8'), 'linked work\n');
    await assert.rejects(call('worktree-add', { name: 'third' }), { status: 404 });
    git('worktree', 'unlock', other);
    await rename(other, path.join(dir, 'relocated'));
    assert.equal((await call('worktrees')).find((row) => !row.current).missing, true);
  },
);

serviceTest(
  'a private preview never moves refs or writes a dirty index, and rejects stale or external operation journals',
  async (t) => {
    const { git, call, change, write, commit, root } = await reviewFixture(t);
    await write('one', 'one\n');
    const first = commit('start');
    git('switch', '-c', 'topic');
    await write('one', 'topic\n');
    const source = commit('source');
    await write('second', 'new\n');
    const end = commit('second');
    const plan = () => call('rebase-plan', { count: 2 });
    const clean = git('show-ref');
    assert.equal((await plan()).base, first);
    assert.equal(git('show-ref'), clean);
    await assert.rejects(change('rebase-execute', { count: 2 }), { status: 409 });
    assert.equal(git('show-ref'), clean);
    git('config', 'init.defaultBranch', 'topic');
    await assert.rejects(plan(), { status: 409 });
    git('config', 'init.defaultBranch', 'main');
    git('tag', 'published', source);
    await assert.rejects(plan(), { status: 409 });
    git('tag', '-d', 'published');
    await write('second', 'unstaged\n');
    await assert.rejects(plan(), { status: 409 });
    git('add', 'second');
    await assert.rejects(plan(), { status: 409 });
    assert.equal(git('show', ':second'), 'unstaged');
    assert.equal(git('rev-parse', 'HEAD'), end);
    git('commit', '-m', 'save');
    git('switch', 'main');
    await write('one', 'main\n');
    const target = commit('base');
    const request = { source, kind: 'cherry-pick' };
    const token = (await call('apply-commit-plan', request)).token;
    const pick = () => change('apply-commit', { ...request, token });
    await write('untracked', 'sensitive\n');
    await assert.rejects(pick(), { status: 409 });
    assert.equal(await readFile(path.join(root, 'untracked'), 'utf8'), 'sensitive\n');
    await rm(path.join(root, 'untracked'));
    await pick();
    const output = await readFile(path.join(root, 'one'), 'utf8');
    await write('one', 'edited during conflict\n');
    await assert.rejects(change('apply-abort', {}), { status: 409 });
    assert.equal(await readFile(path.join(root, 'one'), 'utf8'), 'edited during conflict\n');
    await write('one', output);
    await change('apply-abort', {});
    assert.equal(git('rev-parse', 'HEAD'), target);
    assert.throws(() => git('cherry-pick', source));
    assert.deepEqual((await call('state')).operation, { kind: 'external' });
    const unmanaged = await call('conflict', { path: 'one' });
    await assert.rejects(
      change('resolve', { path: 'one', side: 'manual', token: unmanaged.token, text: 'denied' }),
      { status: 409 },
    );
    await assert.rejects(change('apply-abort', {}), { status: 409 });
    assert.equal(git('rev-parse', 'CHERRY_PICK_HEAD'), source);
  },
);

serviceTest(
  'merge parents, copies and renamed literal paths use committed sources and count oversized files before opening',
  async (t) => {
    const { git, call, write, commit, root } = await reviewFixture(t);
    const initial = '-原文 [ab] $ # @ +.txt';
    const middle = '中间 [β] 100%.txt';
    const final = "含空格 '引号' [ab] #1.txt";
    const copy = '副本 (只读).txt';
    const lines = Array.from({ length: 445 }, (_, i) => 'committed line ' + (i + 1)).join('\n') + '\n';
    await write(initial, lines);
    await write('large-delete', 'D'.repeat(384 * 1024 + 1));
    const first = commit('original');
    git('switch', '-c', 'feature');
    await rename(path.join(root, initial), path.join(root, middle));
    commit('first rename');
    await rename(path.join(root, middle), path.join(root, final));
    commit('second rename');
    await write(copy, lines);
    const copied = commit('new copy');
    await write(final, lines.replace('line 1\n', 'updated\n'));
    await write('large-add', 'A'.repeat(384 * 1024 + 1));
    await write('exact-limit', 'B'.repeat(384 * 1024));
    await write('binary', Buffer.alloc(384 * 1024 + 2));
    git('rm', '--', 'large-delete');
    const feature = commit('feature change');
    git('switch', 'main');
    await write('main.txt', 'not in feature');
    const main = commit('main only');
    git('merge', '--no-ff', '-m', 'merge feature', 'feature');
    const merge = git('rev-parse', 'HEAD');
    await write(final, 'UNCOMMITTED\n');
    await call('publish', { published: true });
    const visitor = { portal: true, visitor: 'reader' };
    const read = (action, value) => call(action, value, visitor);
    const compare = (mode) => read('compare-files', { base: main, target: feature, mode });
    const fork = await compare('fork');
    assert.equal(fork.from, first);
    assert.ok(!fork.files.some((f) => f.path === 'main.txt'));
    assert.ok((await compare('direct')).files.some((f) => f.path === 'main.txt'));
    assert.deepEqual(fork.files.filter((f) => f.oversized).map((f) => f.path), ['large-add', 'large-delete']);
    assert.deepEqual(fork.files.filter((f) => f.binary).map((f) => f.path), ['binary']);
    const info = await read('compare-files', { target: merge, mode: 'commit', path: final });
    assert.equal(info.from, main);
    assert.match(info.text, /\+committed line 445/);
    assert.doesNotMatch(info.text, /UNCOMMITTED/);
    const args = { commit: merge, path: final };
    const trace = await read('trace-line', { ...args, line: 445 });
    assert.equal(trace.id, first);
    assert.equal(trace.path, initial);
    assert.equal(trace.line, 445);
    assert.equal((await read('trace-line', { ...args, line: 1 })).id, feature);
    assert.ok(!JSON.stringify(trace).includes('test@example.invalid'));
    assert.match((await read('compare-files', { target: trace.id, mode: 'commit', path: trace.path })).text,
      /\+committed line 445/);
    const lineage = await read('file-history', args);
    assert.deepEqual(lineage.rows.filter((r) => r.renamedFrom).map((r) => r.renamedFrom), [middle, initial]);
    const history = await read('file-history', { commit: merge, path: copy });
    assert.deepEqual(history.rows.map((r) => r.id), [copied]);
    assert.equal(history.rows[0].renamedFrom, undefined);
    if (history.rows[0].copiedFrom) assert.equal(history.rows[0].copiedFrom, final);
    assert.equal((await read('trace-line', { commit: merge, path: copy, line: 445 })).id, copied);
    assert.equal(git('rev-parse', 'HEAD'), merge);
    assert.equal(await readFile(path.join(root, final), 'utf8'), 'UNCOMMITTED\n');
    await call('publish', { published: false });
    await assert.rejects(read('compare-files', { target: trace.id, mode: 'commit', path: trace.path }), { status: 404 });
  },
);

serviceTest(
  'shallow boundaries, replaced paths, empty files and old snapshots do not fabricate a lineage',
  async (t) => {
    const { git, call, write, commit, root, dir, manager } = await reviewFixture(t);
    const file = '同名文件.txt';
    await write(file, 'original\n');
    const first = commit('first');
    const snapshot = (await call('history')).snapshot;
    git('rm', file);
    commit('delete');
    await write(file, 'replacement\n');
    await write('empty', '');
    await write('large', 'x'.repeat(384 * 1024 + 1));
    const tip = commit('replace');
    await assert.rejects(call('history', { snapshot, offset: 200 }), { status: 409 });
    const data = { commit: tip, path: file };
    assert.deepEqual(
      (await call('file-history', data)).rows.map((r) => r.id),
      [tip],
    );
    assert.equal((await call('trace-line', { ...data, line: 1 })).id, tip);
    for (const path of ['empty', file])
      await assert.rejects(call('trace-line', { ...data, path, line: 2 }), { status: 400 });
    await assert.rejects(call('trace-line', { ...data, path: 'large', line: 1 }), { status: 413 });
    assert.equal(
      (await call('compare-files', { base: first, target: tip, mode: 'direct', path: 'large' })).truncated,
      true,
    );
    const shallow = path.join(dir, 'shallow');
    git('clone', '--no-local', '--depth', '1', root, shallow);
    const [, clone] = await manager.request('register', { root: shallow });
    const local = (action, value) => manager.request(action, { ...value, id: clone.id });
    await assert.rejects(local('compare-files', { target: tip, mode: 'commit' }), { status: 409 });
    await assert.rejects(local('compare-files', { target: tip, base: tip, mode: 'fork' }), { status: 409 });
    assert.deepEqual((await local('compare-files', { target: tip, base: tip, mode: 'direct' })).files, []);
    assert.equal((await local('trace-line', { ...data, line: 1 })).previous, null);
  },
);

serviceTest('multiple-base reviews reject an ambiguous fork but still compare two endpoints', async (t) => {
  const { git, call, write, commit } = await reviewFixture(t);
  await write('base', 'base');
  const common = commit('common');
  const tree = git('rev-parse', 'HEAD^{tree}');
  const create = (label, ...parents) =>
    git('commit-tree', tree, ...parents.flatMap((p) => ['-p', p]), '-m', label);
  const a = create('a', common),
    b = create('b', common);
  const left = create('left', a, b),
    right = create('right', b, a);
  git('branch', 'left', left);
  git('branch', 'right', right);
  const args = { base: left, target: right };
  await assert.rejects(call('compare-files', { ...args, mode: 'fork' }), { status: 409 });
  assert.deepEqual((await call('compare-files', { ...args, mode: 'direct' })).files, []);
  assert.equal((await call('compare-files', { target: left, mode: 'commit' })).from, a);
  await assert.rejects(call('apply-commit-plan', { kind: 'cherry-pick', source: right }), { status: 409 });
});

serviceTest(
  'recovery after amend and undo protects unstaged, staged and untracked content and rejects expired records',
  async (t) => {
    const { git, call, change, write, commit, root } = await reviewFixture(t);
    await write('one', 'base\n');
    const start = commit('first');
    await write('one', 'second\n');
    const old = commit('second');
    await write('one', 'amended\n');
    git('add', 'one');
    git('commit', '--amend', '-m', 'amended');
    const amended = git('rev-parse', 'HEAD');
    await change('undo-commit', { head: amended });
    await write('one', 'unstaged\n');
    await write('local', 'untouched\n');
    const before = git('status', '--porcelain=v2');
    const list = await call('recovery-list');
    for (const commit of [amended, old]) {
      const { key } = list.find((r) => r.commit === commit);
      const { token } = await call('recovery-preview', { key });
      const name = 'restore/' + commit.slice(0, 10);
      await change('recovery-branch', { key, token, name });
      assert.equal(git('rev-parse', name), commit);
      assert.equal(git('rev-parse', 'HEAD'), start);
      assert.equal(git('status', '--porcelain=v2'), before);
      assert.equal(git('show', ':one'), 'amended');
      assert.equal(await readFile(path.join(root, 'one'), 'utf8'), 'unstaged\n');
      assert.equal(await readFile(path.join(root, 'local'), 'utf8'), 'untouched\n');
    }
    git('reflog', 'expire', '--expire=all', '--all');
    assert.deepEqual(await call('recovery-list'), []);
    await assert.rejects(call('recovery-preview', { key: list.at(-1).key }), { status: 409 });
  },
);

serviceTest(
  'add/add, edit/delete and binary conflicts: reject stale edits and retry staging without rewriting the worktree',
  async (t) => {
    const { git, call, change, write, commit, root } = await reviewFixture(t);
    await write('delete.txt', 'initial\n');
    await write('image.bin', Buffer.from([0, 1]));
    commit('base');
    git('switch', '-c', 'topic');
    git('rm', 'delete.txt');
    await write('add.txt', 'from topic\n');
    await write('image.bin', Buffer.from([0, 2]));
    commit('topic');
    git('switch', 'main');
    await write('delete.txt', 'edited\n');
    await write('add.txt', 'on main\n');
    await write('image.bin', Buffer.from([0, 3]));
    commit('main');
    assert.throws(() => git('merge', 'topic'));
    const review = (path) => call('conflict', { path });
    const old = await review('add.txt');
    assert.equal(old.base.exists, false);
    const del = await review('delete.txt');
    assert.equal(del.base.text, 'initial\n');
    assert.equal(del.theirs.exists, false);
    const binary = await review('image.bin');
    assert.equal(binary.merged, null);
    assert.equal(binary.ours.text, null);
    await assert.rejects(
      change('resolve', { path: 'image.bin', side: 'manual', text: 'wrong', token: binary.token }),
      { status: 400 },
    );
    await write('add.txt', 'external\n');
    const text = 'combined\n';
    const save = (token) => change('resolve', { path: 'add.txt', side: 'manual', token, text });
    await assert.rejects(save(old.token), { status: 409 });
    const external = await review('add.txt');
    const lock = path.join(root, '.git', 'index.lock');
    await writeFile(lock, 'test', { flag: 'wx' });
    await assert.rejects(save(external.token), /工作区已更新，暂存未完成/);
    await rm(lock);
    const saved = await review('add.txt');
    assert.equal(saved.merged, text);
    const filename = path.join(root, 'add.txt');
    const file = await stat(filename);
    await save(saved.token);
    assert.equal((await stat(filename)).mtimeMs, file.mtimeMs);
    assert.equal(git('show', ':add.txt'), 'combined');
    await assert.rejects(save(saved.token), { status: 409 });
  },
);

serviceTest('local apply refreshes an included source and an empty cherry-pick without replay', async (t) => {
  const { git, write, commit, call, change, dir, id } = await reviewFixture(t);
  git('config', '--local', 'core.hooksPath', '.git/fixture-hooks');
  await write('base', 'initial\n');
  const included = commit('initial');
  git('switch', '-c', 'topic');
  await write('same', 'equivalent\n');
  const source = commit('topic changes');
  git('switch', 'main');
  await write('same', 'equivalent\n');
  const head = commit('independent implementation');
  const before = await call('state');
  const again = { kind: 'cherry-pick', source: included };
  await assert.rejects(call('apply-commit-plan', again), { status: 409, message: /已包含/ });
  await assert.rejects(change('apply-commit', again), { status: 409, message: /已包含/ });
  assert.deepEqual(await call('state'), before);

  const pick = { kind: 'cherry-pick', source };
  const { token } = await call('apply-commit-plan', pick);
  const result = await change('apply-commit', { ...pick, token });
  assert.match(result.notice, /尚未完成/);
  const reopened = await createGitWorkspace(dir);
  const pending = await reopened.request('state', { id });
  assert.equal(pending.head, head);
  assert.equal(pending.operation.kind, 'cherry-pick');
  assert.equal(pending.operation.source, source);
  assert.deepEqual(pending.files, []);
  assert.notEqual(pending.revision, before.revision);
  await assert.rejects(change('apply-commit', { ...pick, token }), { status: 409 });
  await reopened.request('apply-abort', { id, revision: pending.revision });
  assert.deepEqual(await call('state'), before);
  assert.equal(git('status', '--porcelain'), '');
});

serviceTest('local apply refreshes the index after a real commit hook rejects a pick or revert', async (t) => {
  const { git, write, commit, call, change, root, dir, id } = await reviewFixture(t);
  const hooks = path.join(root, '.git', 'fixture-hooks');
  await mkdir(hooks);
  git('config', '--local', 'core.hooksPath', '.git/fixture-hooks');
  await write('base', 'initial\n');
  commit('initial');
  git('switch', '-c', 'topic');
  await write('added', 'addition\n');
  const source = commit('topic changes');
  git('switch', 'main');
  const hook = path.join(hooks, 'prepare-commit-msg');
  const marker = path.join(root, '.git', 'fixture-hook-ran');
  const reject = async (kind, source, expected) => {
    const before = await call('state');
    const { token } = await call('apply-commit-plan', { kind, source });
    await writeFile(hook, '#!/bin/sh\necho rejected > .git/fixture-hook-ran\nexit 1\n', { mode: 0o755 });
    const outcome = await change('apply-commit', { kind, source, token }).catch(error => ({ error }));
    assert.equal((await readFile(marker, 'utf8')).trim(), 'rejected');
    await rm(hook);
    await rm(marker);
    const reopened = await createGitWorkspace(dir);
    const pending = await reopened.request('state', { id });
    assert.equal(pending.head, before.head);
    assert.notEqual(pending.revision, before.revision);
    assert.deepEqual(pending.files.map(f => [f.path, f.index, f.work]), [['added', expected, '.']]);
    await assert.rejects(call('apply-commit-plan', { kind, source }), { status: 409 });
    // Git versions can leave staged changes without a sequencer marker,
    // especially for revert. Trust the real repository, never invent a task.
    const ref = kind === 'revert' ? 'REVERT_HEAD' : 'CHERRY_PICK_HEAD';
    const markerId = await readFile(path.join(root, '.git', ref), 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return '';
    });
    if (markerId) {
      assert.equal(markerId.trim(), source);
      assert.equal(pending.operation.kind, kind);
      assert.equal(pending.operation.source, source);
      assert.match(outcome.notice, /尚未完成/);
      await reopened.request('apply-continue', { id, revision: pending.revision, index: pending.operation.index });
    } else {
      assert.equal(outcome.error?.status, 400);
      assert.equal(pending.operation, null);
      await assert.rejects(change('apply-abort', {}), { status: 409 });
      assert.deepEqual(await call('state'), pending);
      git('commit', '-m', 'explicitly reviewed staged changes');
    }
    assert.equal(git('rev-parse', 'HEAD^'), before.head);
    const after = await call('state');
    assert.equal(after.operation, null);
    assert.deepEqual(after.files, []);
    return after.head;
  };
  const picked = await reject('cherry-pick', source, 'A');
  assert.equal(git('show', 'HEAD:added'), 'addition');
  await reject('revert', picked, 'D');
  assert.equal(git('diff', 'HEAD~2', 'HEAD'), '');
});

serviceTest('lost reply after a completed local apply is recovered by refreshing instead of retrying', async (t) => {
  const { git, write, commit, call, dir, id } = await reviewFixture(t);
  git('config', '--local', 'core.hooksPath', '.git/fixture-hooks');
  await write('base', 'initial\n');
  commit('initial');
  git('switch', '-c', 'topic');
  await write('new', 'once\n');
  const source = commit('topic change');
  git('switch', 'main');
  const before = await call('state');
  const pick = { kind: 'cherry-pick', source };
  const { token } = await call('apply-commit-plan', pick);
  const request = { ...pick, revision: before.revision, token };
  const disconnected = Object.assign(new Error('test connection lost'), { code: 'ECONNRESET' });
  // Drop the response at the final request check, after Git updates HEAD.
  await assert.rejects(call('apply-commit', request, {
    authorize() {
      if (git('rev-parse', 'HEAD') !== before.head) throw disconnected;
    },
  }), error => error === disconnected);
  const reopened = await createGitWorkspace(dir);
  const refreshed = await reopened.request('state', { id });
  assert.equal(refreshed.head, git('rev-parse', 'HEAD'));
  assert.equal(git('rev-parse', 'HEAD^'), before.head);
  assert.equal(git('show', 'HEAD:new'), 'once');
  assert.equal(refreshed.operation, null);
  assert.deepEqual(refreshed.files, []);
  await assert.rejects(reopened.request('apply-commit', { id, ...request }), { status: 409 });
  assert.deepEqual(await reopened.request('state', { id }), refreshed);
});

async function replayFixture(t, dependent = false) {
  const fixture = await reviewFixture(t);
  const { git, write, commit, call, change, id, dir } = fixture;
  git('config', '--local', 'core.hooksPath', '.git/fixture-hooks');
  git('config', '--local', 'rebase.updateRefs', 'true');
  git('config', '--local', 'init.defaultBranch', 'main');
  await write('note.txt', 'zero\n');
  const base = commit('start');
  git('branch', 'other');
  git('tag', 'baseline');
  git('switch', '-c', 'private-topic');
  await write(dependent ? 'note.txt' : 'a.txt', 'first\n');
  const a = commit('A');
  await write(dependent ? 'note.txt' : 'b.txt', 'second\n');
  const b = commit('B');
  await write('c.txt', 'third\n');
  const c = commit('C');
  const plan = await call('rebase-plan', { count: 3 });
  assert.equal(plan.blocked, '');
  const request = {
    token: plan.token, count: 3, order: dependent ? [b, a, c] : [c, a, b],
    merged: [], privateConfirmed: true,
  };
  const execute = (override = {}) => change('rebase-execute', { ...request, ...override });
  const originalRefs = () => git('for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads/main', 'refs/heads/other', 'refs/tags');
  const backup = () => git('for-each-ref', '--format=%(objectname)', 'refs/devkit/recovery').split('\n');
  const reopen = async () => (await createGitWorkspace(dir)).request('state', { id });
  const step = (op, state) => call('rebase-' + op, { index: state.operation.index, revision: state.revision });
  return { ...fixture, base, a, b, c, request, execute, originalRefs, backup, reopen, step };
}

serviceTest('rebase reorders a private range, preserves other refs and guards undo', async t => {
  const { git, execute, originalRefs, backup, call, change, write, c } = await replayFixture(t);
  const before = originalRefs();
  await execute();
  const tip = git('rev-parse', 'HEAD');
  assert.equal(git('log', '--reverse', '--format=%s', 'main..HEAD'), 'C\nA\nB');
  assert.equal(git('rev-parse', 'HEAD^{tree}'), git('rev-parse', c + '^{tree}'));
  assert.deepEqual(backup(), [c]);
  assert.equal(git('branch', '--show-current'), 'private-topic');
  assert.equal(originalRefs(), before);
  const undo = await call('rebase-undo-plan');
  assert.equal(undo.original, c);
  assert.equal(undo.head, tip);
  const request = { token: undo.token, privateConfirmed: true };
  await assert.rejects(change('rebase-undo', { ...request, token: 'old' }), { status: 409 });
  await write('c.txt', 'external\n');
  await assert.rejects(change('rebase-undo', request), { status: 409 });
  assert.equal(git('rev-parse', 'HEAD'), tip);
  await write('c.txt', 'third\n');
  await change('rebase-undo', request);
  assert.equal(git('rev-parse', 'HEAD'), c);
  assert.deepEqual(backup().sort(), [c, tip].sort());
  assert.equal(originalRefs(), before);
  await assert.rejects(change('rebase-undo', request), { status: 409 });
});

serviceTest('rebase folds into the previous message and rejects untrusted or stale plans', async t => {
  const { git, execute, call, a, b, c } = await replayFixture(t);
  const refs = git('show-ref');
  await assert.rejects(execute({ privateConfirmed: false }), { status: 409 });
  await assert.rejects(execute({ order: [a, a, b] }), { status: 400 });
  await assert.rejects(execute({ merged: [c] }), { status: 400 });
  await assert.rejects(execute({ editor: 'invalid' }), { status: 400 });
  await assert.rejects(call('rebase-execute', {}, { portal: true, edit: true }), { status: 404 });
  await call('publish', { published: true });
  await assert.rejects(call('rebase-execute', {}, { portal: true, edit: true }), { status: 403 });
  await assert.rejects(execute(), { status: 403 });
  await call('publish', { published: false });
  git('switch', 'other');
  await assert.rejects(execute(), { status: 409 });
  git('switch', 'private-topic');
  git('remote', 'add', 'origin', 'https://example.invalid/private');
  assert.match((await call('rebase-plan', { count: 3 })).blocked, /远端/);
  await assert.rejects(execute(), { status: 409 });
  git('remote', 'remove', 'origin');
  assert.equal(git('show-ref'), refs);
  await execute({ order: [a, b, c], merged: [b] });
  assert.equal(git('log', '--reverse', '--format=%s', 'main..HEAD'), 'A\nC');
  assert.equal(git('rev-parse', 'HEAD^{tree}'), git('rev-parse', c + '^{tree}'));
});

serviceTest('rebase conflict survives reopen; abort keeps external edits and restores the correct original tip', async t => {
  const { git, write, root, execute, reopen, step, c, b, originalRefs } = await replayFixture(t, true);
  const before = originalRefs();
  const result = await execute();
  assert.match(result.notice, /暂停/);
  const pending = await reopen();
  assert.equal(pending.operation.kind, 'rebase');
  assert.equal(pending.operation.source, b);
  assert.equal(pending.operation.branch, 'private-topic');
  assert.equal(pending.operation.canAbort, true);
  assert.equal(pending.operation.canContinue, false);
  const markers = git('show', ':2:note.txt');
  assert.equal(markers, 'zero');
  assert.equal(git('show', ':3:note.txt'), 'second');
  const conflict = await readFile(path.join(root, 'note.txt'), 'utf8');
  await write('note.txt', 'external\n');
  await assert.rejects(step('abort', pending), { status: 409 });
  assert.equal((await reopen()).operation.canAbort, false);
  assert.equal(await readFile(path.join(root, 'note.txt'), 'utf8'), 'external\n');
  await write('note.txt', conflict);
  await step('abort', await reopen());
  assert.equal(git('branch', '--show-current'), 'private-topic');
  assert.equal(git('rev-parse', 'HEAD'), c);
  assert.equal(git('status', '--porcelain'), '');
  assert.equal(originalRefs(), before);
  assert.equal((await reopen()).operation, null);
});

serviceTest('rebase continues reviewed conflicts after restart and verifies the final tree', async t => {
  const { git, execute, reopen, step, call, change, originalRefs, c } = await replayFixture(t, true);
  const before = originalRefs();
  await execute();
  for (const [subject, text] of [['B', 'intermediate\n'], ['A', 'second\n']]) {
    const pending = await reopen();
    assert.equal(pending.operation.subject, subject);
    const { token } = await call('conflict', { path: 'note.txt' });
    await change('resolve', { path: 'note.txt', side: 'manual', token, text });
    await assert.rejects(step('continue', pending), { status: 409 });
    const resolved = await reopen();
    assert.equal(resolved.operation.canContinue, true);
    await step('continue', resolved);
  }
  assert.equal(git('branch', '--show-current'), 'private-topic');
  assert.equal(git('log', '--reverse', '--format=%s', 'main..HEAD'), 'B\nA\nC');
  assert.equal(git('rev-parse', 'HEAD^{tree}'), git('rev-parse', c + '^{tree}'));
  assert.equal(originalRefs(), before);
  assert.equal((await reopen()).operation, null);
});

serviceTest('rebase keeps the registration private and allows abort after an empty resolution', async t => {
  const { git, call, change, execute, reopen, step, c, dir, id } = await replayFixture(t, true);
  await execute();
  const fresh = await createGitWorkspace(dir);
  await assert.rejects(fresh.request('publish', { id, published: true }), /变基尚未结束/);
  await assert.rejects(fresh.request('remove', { id }), /变基尚未结束/);
  assert.equal((await fresh.request('list'))[0].published, false);
  const { token } = await call('conflict', { path: 'note.txt' });
  await change('resolve', { path: 'note.txt', side: 'manual', token, text: 'zero\n' });
  const state = await reopen();
  assert.equal(state.operation.canContinue, false);
  assert.equal(state.operation.canAbort, true);
  assert.match(state.operation.reason, /没有新的改动/);
  await step('abort', state);
  assert.equal(git('branch', '--show-current'), 'private-topic');
  assert.equal(git('rev-parse', 'HEAD'), c);
  assert.equal(git('status', '--porcelain'), '');
  assert.equal((await reopen()).operation, null);
  assert.equal((await call('publish', { published: true }))[0].published, true);
  assert.deepEqual(await call('remove'), []);
});

serviceTest('rebase blocks masked index entries even when the status appears clean', async t => {
  const { git, call, execute, write, c } = await replayFixture(t);
  const refs = git('show-ref');
  for (const flag of ['assume-unchanged', 'skip-worktree']) {
    git('update-index', '--' + flag, 'a.txt');
    await write('a.txt', 'local only\n');
    assert.equal(git('status', '--porcelain'), '');
    assert.match((await call('rebase-plan', { count: 3 })).blocked, /跳过检查/);
    await assert.rejects(execute(), { status: 409 });
    assert.equal(git('rev-parse', 'HEAD'), c);
    assert.equal(git('show-ref'), refs);
    await write('a.txt', 'first\n');
    git('update-index', '--no-' + flag, 'a.txt');
  }
});

serviceTest('rebase and revert abort protect external edits to binary conflict files', async t => {
  const { root, git, write, call, change, commit } = await reviewFixture(t);
  const file = 'marker 二进制.bin';
  const binary = async n => {
    await write(file, Buffer.of(0, 1, n));
    return commit('binary ' + n);
  };
  await binary(0);
  git('switch', '-c', 'private-topic');
  const a = await binary(1), b = await binary(2);
  await write('extra.txt', 'independent\n');
  const c = commit('extra');
  for (const replay of [true, false]) {
    if (replay) {
      const { token } = await call('rebase-plan', { count: 3 });
      await change('rebase-execute', { count: 3, order: [b, a, c], merged: [], token, privateConfirmed: true });
    } else {
      const pick = { kind: 'revert', source: a };
      const { token } = await call('apply-commit-plan', pick);
      await change('apply-commit', { ...pick, token });
    }
    const abort = async () => replay
      ? change('rebase-abort', { index: (await call('state')).operation.index })
      : change('apply-abort');
    const location = path.join(root, file);
    const expected = await readFile(location);
    const edit = Buffer.of(0, 1, 99);
    assert.equal(expected.length, edit.length);
    assert.equal((await call('state')).operation.kind, replay ? 'rebase' : 'revert');
    await write(file, edit);
    if (replay) assert.equal((await call('state')).operation.canAbort, false);
    await assert.rejects(abort(), { status: 409 });
    assert.deepEqual(await readFile(location), edit);
    await write(file, expected);
    await abort();
    assert.equal(git('rev-parse', 'HEAD'), c);
    assert.equal(git('status', '--porcelain'), '');
  }
});

serviceTest('rebase closes only a verified externally restored second conflict with explicit confirmation', async t => {
  const { git, call, change, execute, reopen, step, write, c, backup } = await replayFixture(t, true);
  await execute();
  const { token } = await call('conflict', { path: 'note.txt' });
  await change('resolve', { path: 'note.txt', side: 'manual', token, text: 'intermediate\n' });
  await step('continue', await reopen());
  assert.equal((await reopen()).operation.step, 2);
  git('rebase', '--abort');
  git('switch', 'private-topic');
  const original = git('show-ref');
  const restored = await reopen();
  assert.equal(restored.operation.closeOnly, true);
  assert.equal(restored.operation.canContinue, false);
  await assert.rejects(step('continue', restored), { status: 409 });
  await write('note.txt', 'changed\n');
  assert.equal((await reopen()).operation.kind, 'external');
  await assert.rejects(step('abort', restored), { status: 409 });
  await write('note.txt', 'second\n');
  git('branch', 'external', 'main');
  assert.equal((await reopen()).operation.kind, 'external');
  git('branch', '-d', 'external');
  const again = await reopen();
  assert.equal(again.operation.closeOnly, true);
  await step('abort', again);
  assert.equal((await reopen()).operation, null);
  assert.equal(git('show-ref'), original);
  assert.deepEqual(backup(), [c]);
  assert.equal(git('rev-parse', 'HEAD'), c);
  assert.equal(git('status', '--porcelain'), '');
});

serviceTest('rebase interrupted during fold protects its staged changes and permits a checked abort', async t => {
  const { git, call, request, a, b, c, reopen, step, originalRefs } = await replayFixture(t);
  const before = originalRefs();
  const revision = (await call('state')).revision;
  const lost = new Error('test interruption at amend');
  await assert.rejects(call('rebase-execute', { ...request, order: [a, b, c], merged: [b], revision }, {
    authorize() {
      if (git('diff', '--cached', '--name-only') === 'b.txt') throw lost;
    },
  }), error => error === lost);
  assert.equal(git('rev-parse', 'private-topic'), c);
  assert.equal(git('show', ':b.txt'), 'second');
  const state = await reopen();
  assert.equal(state.operation.kind, 'rebase');
  assert.equal(state.operation.canAbort, true);
  await step('abort', state);
  assert.equal(git('branch', '--show-current'), 'private-topic');
  assert.equal(git('rev-parse', 'HEAD'), c);
  assert.equal(git('status', '--porcelain'), '');
  assert.equal(originalRefs(), before);
  assert.equal((await reopen()).operation, null);
});

serviceTest('rebase interrupted between commits resumes only after reopening and rechecking refs', async t => {
  const { git, request, call, reopen, step, c, id, dir, originalRefs } = await replayFixture(t);
  const before = originalRefs();
  const revision = (await call('state')).revision;
  const lost = Object.assign(new Error('test disconnect after replay of C'), { code: 'ECONNRESET' });
  await assert.rejects(call('rebase-execute', { ...request, revision }, {
    authorize() {
      if (git('rev-parse', '--abbrev-ref', 'HEAD') === 'HEAD' && git('show', '-s', '--format=%s') === 'C')
        throw lost;
    },
  }), error => error === lost);
  const pending = await reopen();
  assert.equal(pending.operation.kind, 'rebase');
  assert.equal(pending.operation.step, 2);
  assert.equal(pending.operation.canContinue, true);
  assert.equal(git('rev-parse', 'private-topic'), c);
  git('branch', 'outside', 'main');
  assert.equal((await reopen()).operation.kind, 'external');
  await assert.rejects(step('continue', pending), { status: 409 });
  git('branch', '-d', 'outside');
  const resumed = await createGitWorkspace(dir);
  await resumed.request('rebase-continue', { id, revision: pending.revision, index: pending.operation.index });
  assert.equal(git('log', '--reverse', '--format=%s', 'main..HEAD'), 'C\nA\nB');
  assert.equal(git('rev-parse', 'HEAD^{tree}'), git('rev-parse', c + '^{tree}'));
  assert.equal(originalRefs(), before);
  assert.equal((await reopen()).operation, null);
});

serviceTest('recovery lists branch-only movements without mixing remote refs or the current checkout', async (t) => {
  const { git, call, change, write, commit } = await reviewFixture(t);
  await write('readme', 'base\n');
  const before = commit('first');
  git('branch', '修复/历史');
  await write('readme', 'next\n');
  const head = commit('second');
  git('branch', '-f', '修复/历史', head);
  git('update-ref', '--create-reflog', 'refs/remotes/mirror/topic', before);
  assert.ok((await call('recovery-list')).every(row => row.reference === 'HEAD'));
  const recordScope = 'branches';
  const list = await call('recovery-list', { recordScope });
  assert.ok(list.every(row => ['main','修复/历史'].includes(row.reference) && Number.isFinite(Date.parse(row.time))));
  const { key } = list.find(row => row.reference === '修复/历史' && row.commit === before);
  await assert.rejects(call('recovery-preview', { key }), { status: 409 });
  await assert.rejects(call('recovery-list', { recordScope: '--all' }), { status: 400 });
  const { token } = await call('recovery-preview', { recordScope, key });
  await change('recovery-branch', { recordScope, key, token, name: 'saved-branch' });
  assert.equal(git('rev-parse','saved-branch'), before);
  assert.equal(git('rev-parse','HEAD'), head);
  assert.equal(git('status','--porcelain'), '');
  git('branch', '-D', '修复/历史');
  await assert.rejects(call('recovery-preview', { recordScope, key }), { status: 409 });
});
