import { fromHost } from './host.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs, { mkdtemp, rm, mkdir, writeFile, symlink, readFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const { buildPlugins } = await fromHost('scripts/dev-plugins.mjs');
const { prepareDevPlugins } = await fromHost('scripts/dev-plugin-fixture.mjs');
const { createOfficialPluginStore } = await fromHost('server/official-plugins.mjs');
const { createPluginServices } = await fromHost('server/plugin-services.mjs');
const id = 'git-remote-batch';
async function setup(t, ids = [id]) {
  const sessionDir = await mkdtemp(path.join(tmpdir(), 'devkit-remotes-'));
  t.after(() => rm(sessionDir, { recursive: true, force: true, maxRetries: 3 }));
  const buildDir = path.join(sessionDir, 'build');
  await buildPlugins(path.resolve(import.meta.dirname, '../..'), buildDir, ids);
  const { catalogFile, publicKey, packagesDir, plugins } = await prepareDevPlugins({
    buildDir,
    sessionDir,
    ids,
  });
  const store = createOfficialPluginStore({
    directory: path.join(sessionDir, 'installation'),
    catalogFile,
    publicKey,
    devPackages: packagesDir,
  });
  const install = async (name) =>
    store.importFile(path.join(packagesDir, plugins.find((p) => p.id === name).filename));
  const directory = path.join(sessionDir, 'configs');
  await mkdir(directory);
  const services = createPluginServices({ plugins: store, directory });
  t.after(() => services.close());
  return { services, store, install, sessionDir, directory };
}
test('manual activation requires documents and 23 chapters follow live enablement', async (t) => {
  const { services, store, install } = await setup(t, ['linux-manual', 'documents']);
  const lib = async () => (await services.desktop('dev-docs', 'library', {})).data;
  await assert.rejects(install('linux-manual'), /documents/);
  await install('documents');
  assert.equal((await lib()).manual, undefined);
  await install('linux-manual');
  assert.equal((await lib()).manual.ids.length, 23);
  await assert.rejects(store.change('documents', 'disable'), /documents/);
  await store.change('linux-manual', 'disable');
  assert.equal((await lib()).manual, undefined);
  await store.change('linux-manual', 'enable');
  assert.ok((await lib()).pages.some((p) => p.body.includes('df -h')));
});
test('signed service checks scopes, selection, history, stale previews, undo, retry and redaction', async (t) => {
  const { services, store, install, sessionDir, directory } = await setup(t);
  await install(id);
  const desktop = async (a, input) => (await services.desktop(id, a, input)).data;
  const guest = (action, input, access = {}, visitor = 'reader') =>
    services.guest({
      section: id,
      action,
      services: { [id]: { enabled: true, ...access } },
      request: { method: 'POST' },
      session: { visitor },
      token: 'session-' + visitor,
      audit: { record() {} },
      body: async () => input,
      ensureCurrentSession() {},
      json(status, data) {
        assert.equal(status, 200);
        return data;
      },
    });
  const projects = path.join(sessionDir, '开发 项目');
  await mkdir(projects);
  const root = await desktop('add-root', { path: projects });
  const from = 'https://old.example/team/',
    to = 'git@new.example:group/';
  const rule = {
    root,
    from,
    to,
    remote: 'origin',
    mode: 'prefix',
    recursive: true,
    name: '团队迁移',
  };
  const git = (name, ...args) =>
    execFileSync('git', ['-C', path.join(projects, name), ...args], {
      encoding: 'utf8',
    }).trim();
  const nested = path.join('backend', 'api-copy');
  for (const [name, url] of [
    ['web', from + 'web.git'],
    [nested, from + 'sub/api.git'],
    ['other', 'https://old.example/team2/other.git'],
    ['push', from + 'push.git'],
    ['empty', ''],
    ['secret', 'https://user:secret-token@old.example/team/private'],
    ['multi', from + 'one'],
    ['rewrite', from + 'rewrite.git'],
  ]) {
    await mkdir(path.join(projects, name), { recursive: true });
    git(name, 'init', '-q');
    if (url) git(name, 'remote', 'add', 'origin', url);
  }
  git('rewrite', 'config', 'url.https://unexpected.example/.insteadOf', to);
  git('web', 'remote', 'add', 'upstream', 'https://up.example/web.git');
  git('push', 'remote', 'set-url', '--push', 'origin', 'git@push.example:group/new.git');
  git('multi', 'config', '--add', 'remote.origin.url', from + 'two');
  if (process.platform !== 'win32') await symlink(sessionDir, path.join(projects, 'outside'));
  const url = (name) => git(name, 'remote', 'get-url', 'origin');
  assert.equal((await desktop('scan', { ...rule, recursive: false })).rows.length, 7);
  await desktop('save-rule', rule);
  assert.equal((await desktop('get')).rules.length, 1);
  assert.equal((await guest('get', {})).rules.length, 0);
  await assert.rejects(guest('add-root', { path: sessionDir }, { modify: true }), { status: 403 });
  const rename = { root, remote: 'upstream', mode: 'rename', nextRemote: 'mirror', recursive: true };
  const blocked = await guest('preview', rename);
  assert.ok(blocked.rows.every((r) => r.reason));
  await desktop('targets', { targets: ['https://up.example/'] });
  const permitted = await guest('preview', rename);
  const renameCmd = { id: permitted.id, selected: ['web'] };
  await assert.rejects(guest('apply', renameCmd), { status: 403 });
  const renamed = await guest('apply', renameCmd, { modify: true });
  assert.equal(renamed.done, 1);
  const restore = await guest('undo-preview', { id: renamed.id });
  assert.equal((await guest('undo', { id: restore.id, selected: ['web'] }, { undo: true })).done, 1);
  await desktop('targets', { targets: [] });
  const denied = await guest('preview', rule);
  assert.ok(denied.rows.every((r) => r.reason));
  assert.ok(!JSON.stringify(denied).includes('secret-token'));
  await desktop('targets', { targets: [to, from] });
  const plan = await guest('preview', rule);
  const selected = plan.rows.filter((r) => !r.reason).map((r) => r.relative);
  assert.deepEqual(selected.sort(), [nested, 'web'].sort());
  assert.equal(plan.rows.find((r) => r.relative === nested).next, to + 'sub/api.git');
  const command = { id: plan.id, selected };
  await assert.rejects(guest('apply', command), { status: 403 });
  await assert.rejects(guest('apply', command, { modify: true }, 'elsewhere'), {
    status: 409,
  });
  await assert.rejects(
    guest('apply', { ...command, selected: ['../outside'] }, { modify: true }),
    /预览范围/,
  );
  await writeFile(path.join(projects, 'web', '.git/config.lock'), 'busy');
  const batch = await guest('apply', command, { modify: true });
  assert.equal(batch.done, 1);
  assert.equal(url(nested), to + 'sub/api.git');
  assert.equal(url('web'), from + 'web.git');
  await assert.rejects(guest('apply', command, { modify: true }), {
    status: 409,
  });
  await assert.rejects(guest('history', { id: batch.id }, {}, 'elsewhere'), {
    status: 403,
  });
  await rm(path.join(projects, 'web', '.git/config.lock'));
  const retry = await guest('retry-preview', { id: batch.id });
  assert.equal(retry.rows.length, 1);
  const result = await guest('apply', { id: retry.id, selected: ['web'] }, { modify: true });
  assert.equal(result.done, 1);
  assert.equal(url('web'), to + 'web.git');
  assert.equal(git('web', 'remote', 'get-url', 'upstream'), 'https://up.example/web.git');
  const undo = await guest('undo-preview', { id: result.id });
  const undoCmd = { id: undo.id, selected: ['web'] };
  await assert.rejects(guest('undo', undoCmd, { modify: true }), {
    status: 403,
  });
  assert.equal((await guest('undo', undoCmd, { undo: true })).done, 1);
  assert.equal(url('web'), from + 'web.git');
  const stale = await desktop('undo-preview', { id: batch.id });
  git(nested, 'remote', 'set-url', 'origin', from + 'manual.git');
  assert.equal((await desktop('undo', { id: stale.id, selected: [nested] })).done, 0);
  assert.equal(url(nested), from + 'manual.git');
  const conflict = await desktop('preview', {
    ...rule,
    overrides: selected.map((relative) => ({
      relative,
      next: to + 'same.git',
    })),
  });
  await assert.rejects(desktop('apply', { id: conflict.id, selected }), /同一地址/);
  const revoked = await guest('preview', rule);
  await desktop('targets', { targets: [] });
  await assert.rejects(guest('apply', { id: revoked.id, selected }, { modify: true }), { status: 403 });
  const stopPlan = await desktop('preview', rule);
  const file = path.join(directory, 'sharing/git-remote-batch.json');
  // Stop at a known repository boundary. On fast hosts the second repository
  // can already be running by the time two separate status/stop calls arrive.
  // Publish the real pending journal, holding only its acknowledgement.
  const published = Promise.withResolvers(), resume = Promise.withResolvers();
  const renameFile = fs.rename;
  const gate = t.mock.method(fs, 'rename', async (source, target) => {
    await renameFile(source, target);
    if (target === file) {
      published.resolve();
      await resume.promise;
    }
  });
  syncBuiltinESMExports();
  const running = desktop('apply', { id: stopPlan.id, selected });
  let partial;
  try {
    await Promise.race([published.promise, running]);
    const active = JSON.parse(await readFile(file, 'utf8')).history[0];
    assert.deepEqual(active.rows.map((r) => r.state), ['pending', 'waiting']);
    assert.deepEqual(await desktop('status'), { total: 2, finished: 0, stop: false });
    const stopped = await desktop('stop');
    assert.ok(stopped?.stop);
    assert.equal(stopped.finished, 0);
  } finally {
    gate.mock.restore();
    syncBuiltinESMExports();
    resume.resolve();
    partial = await running;
  }
  assert.deepEqual(
    partial.rows.map((r) => r.state),
    ['done', 'waiting'],
  );
  assert.equal(url(partial.rows[0].relative), partial.rows[0].next);
  assert.equal(url(partial.rows[1].relative), partial.rows[1].old);
  assert.equal((await desktop('retry-preview', { id: partial.id })).rows.length, 1);
  await services.close();
  const json = await readFile(file, 'utf8');
  assert.ok(!json.includes('secret-token'));
  // Simulate both possible crash points, before and after the config rename.
  const journal = JSON.parse(json);
  const [written, untouched] = journal.history[0].rows;
  // Older single-remote history only recorded the name on the batch.
  delete written.remote;
  delete untouched.remote;
  written.state = untouched.state = 'pending';
  await writeFile(file, JSON.stringify(journal));
  const restarted = createPluginServices({ plugins: store, directory });
  t.after(() => restarted.close());
  const reopen = async (action) => (await restarted.desktop(id, action, { id: partial.id })).data;
  assert.deepEqual(
    (await reopen('history')).rows.map((r) => r.state),
    ['done', 'waiting'],
  );
  assert.equal((await reopen('undo-preview')).rows[0].relative, written.relative);
  assert.equal((await reopen('retry-preview')).rows[0].relative, untouched.relative);
  git(untouched.relative, 'remote', 'set-url', 'origin', from + 'different.git');
  assert.equal((await reopen('history')).rows[1].state, 'uncertain');
  assert.equal((await reopen('retry-preview')).rows.length, 0);
  assert.equal(url(untouched.relative), from + 'different.git');
});

test('automatic discovery updates selected remotes independently across mixed repositories', async (t) => {
  const { services, store, install, sessionDir, directory } = await setup(t);
  await install(id);
  const call = async (action, input) => (await services.desktop(id, action, input)).data;
  const projects = path.join(sessionDir, 'mixed');
  await mkdir(projects);
  const root = await call('add-root', { path: projects });
  const git = (name, ...args) =>
    execFileSync('git', ['-C', path.join(projects, name), ...args], { encoding: 'utf8' }).trim();
  const from = 'https://old.example/team/';
  const to = 'git@new.example:team/';
  const rule = { root, mode: 'prefix', from, to, recursive: true };
  const url = (name, remote) => git(name, 'remote', 'get-url', remote);
  for (const name of ['api-copy', 'web', 'empty']) {
    await mkdir(path.join(projects, name));
    git(name, 'init', '-q');
  }
  git('api-copy', 'remote', 'add', '研发/main', from + 'sub/api.git');
  git('web', 'remote', 'add', 'origin', from + 'web.git');
  git('web', 'remote', 'add', 'team.mirror', from + 'mirror.git');
  git('web', 'remote', 'add', 'skip', from + 'skip.git');
  git('web', 'remote', 'add', 'private', 'https://user:secret-token@old.example/team/web.git');
  const scan = await call('scan', { root });
  assert.deepEqual(scan.remotes.sort(), ['origin', 'private', 'skip', 'team.mirror', '研发/main']);
  assert.match(scan.rows.find((r) => r.relative === 'empty').reason, /未配置/);
  assert.equal(scan.rows.find((r) => r.remote === '研发/main').old, from + 'sub/api.git');
  assert.ok(!JSON.stringify(scan).includes('secret-token'));
  const limited = await call('scan', { root, remote: 'team.mirror' });
  assert.deepEqual(limited.remotes.sort(), scan.remotes);
  assert.deepEqual(
    limited.rows.filter((r) => !r.reason).map((r) => r.remote),
    ['team.mirror'],
  );
  await call('save-rule', { ...rule, name: '自动识别' });
  assert.equal((await call('get')).rules[0].remote, '');
  const plan = await call('preview', {
    ...rule,
    remote: '',
    overrides: [{ relative: 'web', remote: 'team.mirror', next: to + 'custom.git' }],
  });
  assert.equal(plan.rows.find((r) => r.remote === 'origin').next, to + 'web.git');
  assert.equal(plan.rows.find((r) => r.remote === 'team.mirror').next, to + 'custom.git');
  await assert.rejects(call('apply', { id: plan.id, selected: ['web'] }), /预览范围/);
  const selected = plan.rows.flatMap((r, i) => (!r.reason && r.remote !== 'skip' ? [i] : []));
  assert.equal(selected.length, 3);
  const lock = path.join(projects, 'api-copy', '.git', 'config.lock');
  await writeFile(lock, 'busy');
  const batch = await call('apply', { id: plan.id, selected });
  assert.equal(batch.done, 2);
  assert.equal(url('web', 'origin'), to + 'web.git');
  assert.equal(url('web', 'team.mirror'), to + 'custom.git');
  assert.equal(url('web', 'skip'), from + 'skip.git');
  await rm(lock);
  await services.close();
  const restarted = createPluginServices({ plugins: store, directory });
  t.after(() => restarted.close());
  const reopen = async (action, input) => (await restarted.desktop(id, action, input)).data;
  const retry = await reopen('retry-preview', { id: batch.id });
  assert.deepEqual(
    retry.rows.map((r) => r.remote),
    ['研发/main'],
  );
  assert.equal((await reopen('apply', { id: retry.id, selected: [0] })).done, 1);
  assert.equal(url('api-copy', '研发/main'), to + 'sub/api.git');
  const undo = await reopen('undo-preview', { id: batch.id });
  assert.equal(undo.rows.length, 2);
  const mirror = undo.rows.findIndex((r) => r.remote === 'team.mirror');
  assert.equal((await reopen('undo', { id: undo.id, selected: [mirror] })).done, 1);
  assert.equal(url('web', 'team.mirror'), from + 'mirror.git');
  assert.equal(url('web', 'origin'), to + 'web.git');
});

test('host migration and undo preserve individual SSH accounts across Git remotes', async (t) => {
  const { services, install, sessionDir } = await setup(t);
  await install(id);
  const call = async (action, input) => (await services.desktop(id, action, input)).data;
  const projects = path.join(sessionDir, 'ssh-remotes');
  await mkdir(projects);
  const git = (...args) => execFileSync('git', ['-C', projects, ...args], { encoding: 'utf8' }).trim();
  git('init', '-q');
  const urls = {
    gitea: 'developer@192.0.2.15:team/orders.git',
    mirror: 'ssh://release.bot@192.0.2.15/team/mirror.git',
    secondary: '192.0.2.15:team/other',
  };
  for (const [remote, url] of Object.entries(urls)) git('remote', 'add', remote, url);
  git('remote', 'add', 'hidden', 'ssh://developer:secret-token@192.0.2.15/team/private');
  const root = await call('add-root', { path: projects });
  const scan = await call('scan', { root });
  assert.equal(scan.rows.filter((row) => row.old).length, 3);
  assert.ok(!JSON.stringify(scan).includes('secret-token'));
  const plan = await call('preview', { root, mode: 'host', from: '192.0.2.15', to: 'new.example' });
  assert.ok(!JSON.stringify(plan).includes('secret-token'));
  const selected = plan.rows.flatMap((row, i) => (row.reason ? [] : [i]));
  assert.equal(selected.length, 3);
  const batch = await call('apply', { id: plan.id, selected });
  assert.equal(batch.done, 3);
  for (const [remote, url] of Object.entries(urls))
    assert.equal(git('remote', 'get-url', remote), url.replace('192.0.2.15', 'new.example'));
  const undo = await call('undo-preview', { id: batch.id });
  assert.equal((await call('undo', { id: undo.id, selected: [0, 1, 2] })).done, 3);
  for (const [remote, url] of Object.entries(urls)) assert.equal(git('remote', 'get-url', remote), url);
});

test('remote rename follows upstream refs, handles conflicts and reverses both changes', async (t) => {
  const { services, store, install, sessionDir, directory } = await setup(t);
  await install(id);
  const call = async (action, input) => (await services.desktop(id, action, input)).data;
  const projects = path.join(sessionDir, 'rename');
  await mkdir(projects);
  const git = (...args) =>
    execFileSync('git', ['-C', projects, ...args], { encoding: 'utf8', windowsHide: true }).trim();
  git('init', '-q', '-b', 'main');
  git(
    '-c',
    'user.name=Test',
    '-c',
    'user.email=test@example.invalid',
    '-c',
    'commit.gpgsign=false',
    'commit',
    '--allow-empty',
    '-qm',
    'init',
  );
  const url = 'developer@old.example:team/orders.git';
  git('remote', 'add', 'gitea', url);
  git('remote', 'add', 'other', url);
  git('update-ref', 'refs/remotes/gitea/main', 'HEAD');
  git('symbolic-ref', 'refs/remotes/gitea/HEAD', 'refs/remotes/gitea/main');
  git('branch', '--set-upstream-to=gitea/main');
  git('config', 'branch.main.pushRemote', 'gitea');
  git('config', 'remote.pushDefault', 'gitea');
  const head = git('rev-parse', 'HEAD');
  const check = (name, target) => {
    assert.equal(git('remote', 'get-url', name), target);
    assert.equal(git('remote', 'get-url', 'other'), url);
    assert.equal(git('config', 'branch.main.remote'), name);
    assert.equal(git('config', 'branch.main.pushRemote'), name);
    assert.equal(git('config', 'remote.pushDefault'), name);
    assert.equal(git('config', 'remote.' + name + '.fetch'), '+refs/heads/*:refs/remotes/' + name + '/*');
    assert.equal(git('rev-parse', '--symbolic-full-name', '@{upstream}'), 'refs/remotes/' + name + '/main');
    assert.equal(git('symbolic-ref', 'refs/remotes/' + name + '/HEAD'), 'refs/remotes/' + name + '/main');
    assert.equal(git('rev-parse', '@{upstream}'), head);
    assert.equal(git('rev-parse', 'HEAD'), head);
  };
  const root = await call('add-root', { path: projects });
  const input = { root, remote: 'gitea', mode: 'rename', nextRemote: 'gitlab' };
  const preview = (patch) => call('preview', { ...input, ...patch });
  const apply = (plan, selected = [0]) => call('apply', { id: plan.id, selected });
  const undo = async (batch) => {
    const plan = await call('undo-preview', { id: batch.id });
    assert.equal(plan.rows[0].remote, 'gitlab');
    assert.equal(plan.rows[0].nextRemote, 'gitea');
    assert.equal((await call('undo', { id: plan.id, selected: [0] })).done, 1);
    check('gitea', url);
  };
  await call('save-rule', { ...input, name: '改名' });
  assert.equal((await call('get')).rules[0].nextRemote, 'gitlab');
  await assert.rejects(preview({ nextRemote: 'bad..name' }), /名称/);
  assert.match((await preview({ nextRemote: 'other' })).rows[0].reason, /冲突/);
  assert.match((await preview({ nextRemote: 'gitea' })).rows[0].reason, /无需修改/);
  const both = await preview({ remote: '' });
  await assert.rejects(apply(both, [0, 1]), /名称冲突/);
  const stale = await preview();
  git('remote', 'add', 'gitlab', 'https://occupied.example/team/repo');
  assert.equal((await apply(stale)).done, 0);
  assert.equal(git('remote', 'get-url', 'gitlab'), 'https://occupied.example/team/repo');
  git('remote', 'remove', 'gitlab');
  check('gitea', url);
  const one = await preview({
    remote: '',
    nextRemote: '',
    overrides: [{ relative: '.', remote: 'gitea', nextRemote: 'gitlab' }],
  });
  const index = one.rows.findIndex((r) => r.remote === 'gitea');
  assert.equal(one.rows[index].next, url);
  const first = await apply(one, [index]);
  assert.equal(first.done, 1, JSON.stringify(first.rows));
  check('gitlab', url);
  await undo(first);
  const change = { mode: 'host', from: 'old.example', to: 'new.example' };
  const lock = path.join(projects, '.git/config.lock');
  const second = await preview(change);
  await writeFile(lock, 'busy');
  const failed = await apply(second);
  assert.equal(failed.done, 0);
  await rm(lock);
  check('gitea', url);
  const retry = await call('retry-preview', { id: failed.id });
  const done = await apply(retry);
  assert.equal(done.done, 1, JSON.stringify(done.rows));
  check('gitlab', url.replace('old.', 'new.'));
  await undo(done);
  const last = await apply(await preview());
  await services.close();
  const file = path.join(directory, 'sharing/git-remote-batch.json');
  const journal = JSON.parse(await readFile(file, 'utf8'));
  journal.history[0].rows[0].state = 'pending';
  await writeFile(file, JSON.stringify(journal));
  const restarted = createPluginServices({ plugins: store, directory });
  t.after(() => restarted.close());
  const recovered = (await restarted.desktop(id, 'history', { id: last.id })).data;
  assert.equal(recovered.done, 1);
  assert.equal(recovered.rows[0].nextRemote, 'gitlab');
});

test('an interrupted combined change rolls the remote name back before publishing URLs', async (t) => {
  const { checkRoot, scan, writeRemotes } =
    await import('../../plugins/git-remote-batch/service/repositories.mjs');
  const project = await mkdtemp(path.join(tmpdir(), 'devkit-rename-rollback-'));
  t.after(() => rm(project, { recursive: true, force: true, maxRetries: 3 }));
  const git = (...args) => execFileSync('git', ['-C', project, ...args], { encoding: 'utf8' }).trim();
  git('init', '-q');
  git('remote', 'add', 'old', 'https://old.example/app.git');
  const root = await checkRoot(project);
  const { rows } = await scan(root, {}, () => {});
  const row = { ...rows[0], nextRemote: 'new', next: 'https://new.example/app.git' };
  let checks = 0;
  await assert.rejects(
    writeRemotes(root, [row], () => {
      if (++checks === 2) throw Object.assign(Error('revoked'), { status: 403 });
    }),
    { status: 403 },
  );
  assert.equal(checks, 2);
  assert.equal(git('remote'), 'old');
  assert.equal(git('remote', 'get-url', 'old'), row.old);
});

test('remote administrator selects private roots without changing visitor URL grants or sharing plans', async (t) => {
  const { fixture } = await import('./service-fixture.mjs');
  const api = await fixture(id);
  const dir = await mkdtemp(path.join(tmpdir(), 'git-remote-operator-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const projects = path.join(dir, 'projects'), repo = path.join(projects, 'web');
  await mkdir(repo, { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
  const from = 'https://old.example/team/', to = 'git@new.example:group/';
  git('init', '-q');
  git('remote', 'add', 'origin', from + 'web.git');
  let manager = await api.open({ directory: dir });
  const call = (action, input = {}, { admin = true, visitor = 'same', modify = true, undo = false, passwordAdminId, token = 'token' } = {}) =>
    api.shared(manager, action, input, {
      session: { visitor, remoteAdmin: admin, passwordAdminId }, token,
      access: { enabled: true, modify, undo, authorize() {} },
    });
  const ordinary = { admin: false };
  const spoof = { path: projects, remoteAdmin: true, admin: true, modify: true };
  for (const rights of [ordinary, { modify: false }, { admin: 'true' }])
    await assert.rejects(call('add-root', spoof, rights), { status: 403 });
  const root = await call('add-root', { path: projects });
  const rule = { root, from, to, mode: 'prefix', remote: 'origin', recursive: true, name: 'private' };
  await call('save-rule', rule);
  manager = await api.open({ directory: dir });
  assert.equal((await call('get')).roots[0].personal, true);
  await assert.rejects(call('targets', { targets: [to] }), { status: 403 });
  const plan = await call('preview', rule);
  assert.equal(plan.rows[0].next, to + 'web.git');
  const submit = { id: plan.id, selected: ['web'] };
  for (const rights of [ordinary, { visitor: 'other' }, { modify: false }]) {
    const info = await call('get', {}, rights);
    assert.deepEqual(info.roots, []);
    assert.deepEqual(info.rules, []);
    await assert.rejects(call('scan', rule, rights));
    await assert.rejects(call('apply', submit, rights));
  }
  const batch = await call('apply', submit);
  assert.equal(batch.done, 1);
  assert.equal(git('remote', 'get-url', 'origin'), to + 'web.git');
  assert.deepEqual((await call('get', {}, ordinary)).history, []);
  await assert.rejects(call('history', { id: batch.id }, ordinary), { status: 403 });
  const undo = await call('undo-preview', { id: batch.id });
  const revert = { id: undo.id, selected: ['web'] };
  await assert.rejects(call('undo', revert), { status: 403 });
  assert.equal((await call('undo', revert, { undo: true })).done, 1);
  assert.equal(git('remote', 'get-url', 'origin'), from + 'web.git');
  const password = { visitor: '', passwordAdminId: '1'.repeat(64), token: 'login-a' };
  const again = { ...password, token: 'login-b' };
  const privateRoot = await call('add-root', { path: projects }, password);
  assert.notEqual(privateRoot, root);
  const privateRule = { ...rule, root: privateRoot };
  await call('save-rule', privateRule, password);
  const privatePlan = await call('preview', privateRule, password);
  const saved = await call('get', {}, again);
  assert.deepEqual(saved.roots.map((r) => r.id), [privateRoot]);
  assert.deepEqual(saved.rules.map((r) => r.root), [privateRoot]);
  assert.ok(!JSON.stringify(saved).includes(password.passwordAdminId));
  const apply = { id: privatePlan.id, selected: ['web'] };
  await assert.rejects(call('apply', apply, again), { status: 409 });
  for (const rights of [{ admin: false }, { admin: 'true' }, { modify: false },
    { passwordAdminId: '2'.repeat(64) }, { passwordAdminId: undefined }]) {
    const other = { ...password, ...rights };
    const altered = { ...spoof, passwordAdminId: password.passwordAdminId };
    const info = await call('get', altered, other);
    assert.deepEqual(info.roots, []);
    assert.deepEqual(info.rules, []);
    await assert.rejects(call('scan', privateRule, other));
    await assert.rejects(call('apply', apply, other));
  }
  await assert.rejects(call('add-root', spoof, { ...password, token: '' }), { status: 403 });
  // Hold the final write, after the pending batch is visible in memory.
  const journal = path.join(dir, 'sharing', 'git-remote-batch.json');
  const pending = Promise.withResolvers(), resume = Promise.withResolvers();
  let writes = 0;
  const renameFile = fs.rename;
  const gate = t.mock.method(fs, 'rename', async (source, target) => {
    if (target === journal && ++writes === 2) {
      pending.resolve();
      await resume.promise;
    }
    await renameFile(source, target);
  });
  syncBuiltinESMExports();
  const running = call('apply', apply, password);
  let completed;
  try {
    await Promise.race([pending.promise, running]);
    const [active] = (await call('get', {}, password)).history;
    assert.equal(active.pending, 1);
    assert.deepEqual((await call('get', {}, again)).history, []);
    for (const action of ['history', 'retry-preview', 'undo-preview'])
      await assert.rejects(call(action, { id: active.id }, { ...again, undo: true }), { status: 403 });
    assert.equal(await call('status', {}, again), null);
    assert.equal(await call('stop', {}, again), null);
    assert.equal((await call('status', {}, password)).stop, false);
  } finally {
    gate.mock.restore();
    syncBuiltinESMExports();
    resume.resolve();
    completed = await running;
  }
  assert.equal(completed.done, 1);
  const [history] = (await call('get', {}, again)).history;
  assert.equal(history.id, completed.id);
  assert.equal(history.done, 1);
  assert.deepEqual((await call('get', {}, { ...password, admin: false })).history, []);
  const undoPlan = await call('undo-preview', { id: history.id }, again);
  assert.equal((await call('undo', { id: undoPlan.id, selected: ['web'] }, { ...again, undo: true })).done, 1);
  await call('remove-root', { id: privateRoot }, again);
  assert.deepEqual((await call('get', {}, password)).roots, []);
  const { data: published } = await api.desktop(manager, 'add-root', { path: projects }, { authorize() {} });
  await assert.rejects(call('remove-root', { id: published }), { status: 403 });
  assert.ok((await call('preview', { ...rule, root: published }, ordinary)).rows[0].reason);
  await call('remove-root', { id: root });
  assert.deepEqual((await call('get', {}, ordinary)).roots.map((r) => r.id), [published]);
});
