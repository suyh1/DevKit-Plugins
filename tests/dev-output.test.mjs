import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import JSZip from 'jszip';
import * as jsx from 'react/jsx-runtime';
import { digest } from '../sdk/package.mjs';
import { packageUrl, readJson, root } from '../scripts/descriptors.mjs';
import { buildDevOutput } from '../scripts/dev-output.mjs';

const execute = promisify(execFile);
const run = (cwd, ...args) => execute(process.execPath, ['scripts/build.mjs', '--dev-output', ...args], { cwd });
async function scratch(t) {
  const folder = await mkdtemp(path.join(tmpdir(), 'devkit plugin tests '));
  t.after(() => rm(folder, { recursive: true, force: true, maxRetries: 3 }));
  return folder;
}

test('builds selected adapters and new plugins without changing release files or guides', async t => {
  const folder = await scratch(t);
  const repo = path.join(folder, 'DevKit-Plugins');
  const out = path.join(folder, 'new folder', '联调');
  // Use a separate checkout so even a failed test cannot add plugins to a release.
  for (const name of ['scripts', 'registry', 'sdk', 'tool-ui', 'package.json', 'plugins/cron-jobs', 'plugins/protobuf',
    'plugins/mermaid', 'plugins/project-todos', 'plugins/ssh-node', 'plugins/task-search/build.mjs', 'plugins/task-search/plugin.json'])
    await cp(path.join(root, name), path.join(repo, name), { recursive: true });
  for (const id of ['demo-upper', 'demo-panel'])
    await cp(path.join(root, 'examples', id), path.join(repo, 'plugins', id), { recursive: true });
  await symlink(path.join(root, 'node_modules'), path.join(repo, 'node_modules'), 'junction');
  await mkdir(path.join(repo, 'dist'));
  await writeFile(path.join(repo, 'dist/catalog-candidate.json'), 'untouched');
  const pins = await readJson(path.join(repo, 'registry/versions.json'));
  const cron = path.join(repo, 'plugins/cron-jobs/src/CronJobsWorkspace.tsx');
  await writeFile(cron, 'export default function CronJobsWorkspace() { return <p>local-change</p>; }');
  await run(repo, out, 'cron-jobs', 'protobuf', 'demo-upper', 'demo-panel');
  assert.deepEqual(await readJson(path.join(repo, 'registry/versions.json')), pins);
  assert.deepEqual(await readdir(path.join(repo, 'dist')), ['catalog-candidate.json']);
  assert.equal(await readFile(path.join(repo, 'dist/catalog-candidate.json'), 'utf8'), 'untouched');
  assert.ok(!(await readdir(repo)).some(file => file === 'docs' || file.startsWith('README')));

  const catalog = await readJson(path.join(out, 'dev-plugins.json'));
  assert.deepEqual(Object.keys(catalog), ['schema', 'type', 'plugins']);
  assert.equal(catalog.schema, 3);
  assert.equal(catalog.type, 'development');
  assert.deepEqual(catalog.plugins.map(p => p.id).sort(), ['cron-jobs', 'demo-panel', 'demo-upper', 'protobuf']);
  assert.deepEqual((await readdir(out)).sort(), ['dev-plugins.json', ...catalog.plugins.map(p => p.filename)].sort());
  for (const item of catalog.plugins) {
    const { id, sha256, size, url, filename, ...metadata } = item;
    const bytes = await readFile(path.join(out, filename));
    assert.equal(digest(bytes), sha256);
    assert.equal(bytes.length, size);
    assert.equal(url, packageUrl(pins[id]?.release, filename));
    const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
    const manifest = JSON.parse(await zip.file('plugin.json').async('string'));
    assert.equal(manifest.id, id);
    for (const [key, value] of Object.entries(metadata)) assert.deepEqual(manifest[key], value);
    const entry = zip.file(item.kind === 'tool' ? 'tool.js' : 'ui.js');
    assert.ok(entry);
    if (id === 'protobuf') {
      const css = await zip.file('ui.css').async('string');
      assert.match(css, /\.tr-modes\b/);
      assert.doesNotMatch(css, /@import\b/);
      assert.match(await zip.file('client.js').async('string'), /Document:/);
    }
    if (id === 'cron-jobs') {
      assert.match(await entry.async('string'), /local-change/);
      assert.notEqual(sha256, pins[id].sha256);
    }
    if (!id.startsWith('demo-')) continue;
    assert.equal(pins[id], undefined);
    const src = 'data:text/javascript;base64,' + await entry.async('base64');
    if (id === 'demo-panel') {
      assert.deepEqual(item.contributes, { workspaces: [id] });
      const { DemoPanel } = await (await import(src)).createWorkspace({ 'react/jsx-runtime': jsx, 'devkit:v1/timestamp': { localFileTimestamp: () => 'stamp' } });
      assert.equal(DemoPanel({ active: true }).props.title, 'stamp');
      assert.equal(DemoPanel({ active: true }).props.children, 'Hello, DevKit!');
    } else {
      assert.deepEqual(item.contributes, { tools: [id] });
      let response;
      globalThis.self = { postMessage(value) { response = value; } };
      try {
        await import(src);
        await self.onmessage({ data: { id, input: 'hello', options: {} } });
        assert.deepEqual(response, { output: 'HELLO' });
      } finally { delete globalThis.self; }
    }
  }
});

test('development builds require a non-empty, unique selection of logical IDs', async t => {
  const out = path.join(await scratch(t), 'unused');
  for (const args of [[], ['unknown-plugin'], ['cron-jobs', 'cron-jobs'], ['serial-driver-linux-x64'], ['--prepare-release']])
    await assert.rejects(run(root, out, ...args), /Usage:|Choose one or more/);
  await assert.rejects(readdir(out), { code: 'ENOENT' });
});

test('rejects links, checkout paths and occupied folders before building', async t => {
  const folder = await scratch(t);
  const inside = path.join(folder, 'checkout');
  await symlink(root, inside, 'junction');
  const occupied = path.join(folder, 'occupied');
  await mkdir(occupied);
  await writeFile(path.join(occupied, '.keep'), 'untouched');
  const unexpected = () => assert.fail('build started');
  for (const dir of ['relative', root, path.parse(folder).root, path.join(root, 'dist', 'dev'), inside,
    path.join(inside, 'dist', 'dev'), occupied, path.join(folder, '.git', 'dev')])
    await assert.rejects(buildDevOutput(dir, unexpected), /absolute path|isolated development directory|empty directory/);
  assert.equal(await readFile(path.join(occupied, '.keep'), 'utf8'), 'untouched');
});

test('does not publish incomplete builds or overwrite files added during a build', async t => {
  const out = await scratch(t);
  await assert.rejects(buildDevOutput(out, async stage => {
    await writeFile(path.join(stage, 'incomplete.devkit-plugin'), 'incomplete');
    throw new Error('adapter failed');
  }), /adapter failed/);
  assert.deepEqual(await readdir(out), []);
  await assert.rejects(buildDevOutput(out, async () => {
    await writeFile(path.join(out, 'dev-plugins.json'), 'other build');
    return [];
  }), /empty directory/);
  assert.equal(await readFile(path.join(out, 'dev-plugins.json'), 'utf8'), 'other build');
});
