import { fromHost } from './host.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, symlink, readFile } from 'node:fs/promises';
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
  const running = desktop('apply', { id: stopPlan.id, selected });
  for (let i = 0; i < 100 && !(await desktop('status')); i++)
    await new Promise((resolve) => setTimeout(resolve, 1));
  const stopped = await desktop('stop');
  const partial = await running;
  assert.ok(stopped?.stop);
  assert.deepEqual(
    partial.rows.map((r) => r.state),
    ['done', 'waiting'],
  );
  assert.equal((await desktop('retry-preview', { id: partial.id })).rows.length, 1);
  await services.close();
  const file = path.join(directory, 'sharing/git-remote-batch.json');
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
  const selected = plan.rows.flatMap((row, i) => row.reason ? [] : [i]);
  assert.equal(selected.length, 3);
  const batch = await call('apply', { id: plan.id, selected });
  assert.equal(batch.done, 3);
  for (const [remote, url] of Object.entries(urls))
    assert.equal(git('remote', 'get-url', remote), url.replace('192.0.2.15', 'new.example'));
  const undo = await call('undo-preview', { id: batch.id });
  assert.equal((await call('undo', { id: undo.id, selected: [0, 1, 2] })).done, 3);
  for (const [remote, url] of Object.entries(urls)) assert.equal(git('remote', 'get-url', remote), url);
});
