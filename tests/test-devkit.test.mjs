import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const entry = 'scripts/test-devkit.mjs';
const origin = 'https://github.com/suyh1/DevKit.git';

async function fixture(t) {
  const folder = await realpath(await mkdtemp(path.join(tmpdir(), 'devkit posttest ')));
  t.after(() => rm(folder, { recursive: true, force: true, maxRetries: 3 }));
  const repo = path.join(folder, 'DevKit-Plugins');
  await mkdir(path.join(repo, 'scripts'), { recursive: true });
  await copyFile(new URL('../' + entry, import.meta.url), path.join(repo, entry));
  const env = { ...process.env, DEVKIT_PLUGINS_REPO: 'stale-value' };
  delete env.DEVKIT_HOST_REPO;
  delete env.DEVKIT_PLUGIN_CHECK_ACTIVE;
  const run = extra => exec(process.execPath, [entry], { cwd: repo, env: { ...env, ...extra }, timeout: 15000 });

  async function host(name, remote = origin) {
    const cwd = path.join(folder, name);
    await mkdir(path.join(cwd, 'scripts'), { recursive: true });
    await exec('git', ['init', '--quiet'], { cwd });
    await exec('git', ['remote', 'add', 'origin', remote], { cwd });
    await writeFile(path.join(cwd, 'package.json'), JSON.stringify({
      name: 'devkit', scripts: { posttest: 'node scripts/dev-plugins.mjs --if-changed' },
    }));
    await mkdir(path.join(cwd, 'node_modules/vite'), { recursive: true });
    await writeFile(path.join(cwd, 'node_modules/vite/package.json'), '{}');
    await writeFile(path.join(cwd, 'scripts/dev-plugins.mjs'), `
      console.log(JSON.stringify([process.cwd(), process.env.DEVKIT_PLUGINS_REPO,
        process.env.DEVKIT_PLUGIN_CHECK_ACTIVE, ...process.argv.slice(2)]));
      process.exitCode = Number(process.env.TEST_HOST_EXIT || 0);
    `);
    return cwd;
  }
  return { repo, run, host };
}

test('posttest uses the first trusted DevKit sibling, points back to this checkout and avoids recursion', async t => {
  const { repo, run, host } = await fixture(t);
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.scripts.posttest, 'node ' + entry);
  await host('DevKit', 'https://github.com/suyh1/DevKit.git.evil');
  assert.match((await run()).stdout, /未识别宿主来源/);
  const cwd = await host('toolkit', 'git@github.com:suyh1/DevKit.git');
  assert.deepEqual(JSON.parse((await run()).stdout), [cwd, repo, '1', '--if-changed']);
  assert.equal((await run({ DEVKIT_PLUGIN_CHECK_ACTIVE: '1' })).stdout, '');
});

test('a trusted explicit fork overrides adjacent hosts and failures propagate without retrying', async t => {
  const { repo, run, host } = await fixture(t);
  const cwd = await host('DevKit');
  assert.deepEqual(JSON.parse((await run()).stdout), [cwd, repo, '1', '--if-changed']);
  assert.match((await run({ DEVKIT_HOST_REPO: 'missing' })).stdout, /未找到宿主目录/);
  const fork = await host('开发目录 fork', 'https://github.com/example/fork.git');
  assert.deepEqual(JSON.parse((await run({ DEVKIT_HOST_REPO: fork })).stdout), [fork, repo, '1', '--if-changed']);
  await assert.rejects(run({ DEVKIT_HOST_REPO: fork, TEST_HOST_EXIT: '7' }), { code: 7 });
});

test('posttest explains missing, outdated and unprepared hosts without running them', async t => {
  const { run, host } = await fixture(t);
  assert.match((await run()).stdout, /跳过插件联调.*未找到宿主目录/);
  const cwd = await host('DevKit');
  await rm(path.join(cwd, 'node_modules/vite/package.json'));
  assert.match((await run()).stdout, /请在宿主仓库执行 npm ci/);
  await writeFile(path.join(cwd, 'package.json'), '{"name":"devkit"}');
  assert.match((await run()).stdout, /请使用支持自动联调的 DevKit/);
});
