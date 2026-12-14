// Run explicitly after a development build. All edits and signatures belong
// to a disposable copy. The publisher receives only the in-memory repository.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { generateKeyPairSync, sign, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { copyFile, cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import JSZip from 'jszip';
import { digest, json } from '../sdk/package.mjs';
import { catalogTag, packageUrl, readJson, root } from '../scripts/descriptors.mjs';
import { publish } from '../scripts/publish.mjs';
import { planReleases, prepareVersions } from '../scripts/release-plan.mjs';
import { releaseRepository } from './fixtures/release-repository.mjs';

const execute = promisify(execFile);
const filename = 'official-plugins.json';
const index = 'dist/' + filename;
const lock = 'registry/versions.json';
const trust = 'registry/catalog-key.json';
const payload = ({schema, plugins}) => Buffer.from(JSON.stringify({schema, plugins}));
const signed = (catalog, key) => verify(null, payload(catalog), key, Buffer.from(catalog.signature, 'base64'));

async function scratch(t) {
  const folder = await mkdtemp(path.join(tmpdir(), 'devkit-release-rehearsal-'));
  t.after(() => rm(folder, {recursive:true, force:true, maxRetries:3}));
  const cwd = path.join(folder, 'source');
  for (const name of ['scripts', 'sdk', 'registry', 'plugins', 'package.json', 'tsconfig.json']) {
    await cp(path.join(root, name), path.join(cwd, name), {recursive:true});
  }
  await symlink(path.join(root, 'node_modules'), path.join(cwd, 'node_modules'), 'junction');
  await mkdir(path.join(cwd, 'dist'));
  const env = {};
  for (const key of ['PATH', 'HOME', 'USERPROFILE', 'TMPDIR', 'TMP', 'TEMP', 'LOCALAPPDATA', 'SystemRoot', 'XDG_CACHE_HOME']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  // Reuse verified platform resources. Missing resources must fail offline.
  env.DEVKIT_SSH_NODE_DIST_DIR = folder;
  const run = (args, extra) => execute(process.execPath, args, {cwd, env:{...env, ...extra}, windowsHide:true});
  const load = file => readFileSync(path.join(cwd, file));
  const save = (file, value) => writeFile(path.join(cwd, file), json(value));
  return {cwd, folder, run, load, save};
}

test('isolated signing, V1 to V2 migration, single-package delivery and rollback', async t => {
  const original = async file => readFile(path.join(root, file));
  const fingerprints = () => Promise.all([lock, trust, index].map(async f => digest(await original(f))));
  const before = await fingerprints();
  t.after(async () => assert.deepEqual(await fingerprints(), before));
  const legacy = JSON.parse(await original('tests/fixtures/v1-signed.json'));
  const production = JSON.parse(await original(trust)).publicKey;
  assert.ok(signed(legacy, production));
  assert.equal(legacy.schema, 1);
  assert.equal(legacy.plugins.length, 43);
  const {privateKey, publicKey} = generateKeyPairSync('ed25519');
  const {cwd, folder, run, load, save} = await scratch(t);
  await save(trust, {publicKey:publicKey.export({format:'pem', type:'spki'})});
  const repo = releaseRepository(load);
  const model = Buffer.from(JSON.stringify({...legacy, signature:sign(null, payload(legacy), privateKey).toString('base64')}));
  repo.add('plugin-catalog', filename, model);
  const active = () => repo.download(catalogTag, filename);
  const options = {gh:repo.gh, commit:repo.commit, publicKey, load};
  const date = new Date();
  // The signed V1 snapshot remains the migration baseline after the real lock advances.
  let pins = Object.fromEntries(legacy.plugins.map(({id, version, filename, url, sha256}) => {
    const release = new URL(url).pathname.split('/').at(-2);
    assert.equal(filename, id + '-' + version + '.devkit-plugin');
    assert.equal(url, packageUrl(release, filename));
    return [id, {version, sha256, release}];
  }));
  assert.equal(Object.keys(pins).length, 43);
  const committed = JSON.parse(load(lock));
  let {plugins} = JSON.parse(await original(index));
  assert.equal(plugins.length, 62);
  assert.equal(new Set(plugins.map(p => p.id)).size, 62);
  const additions = plugins.filter(p => !pins[p.id]);
  assert.equal(additions.length, 19);
  assert.equal(additions.filter(p => p.kind === 'theme').length, 11);
  assert.equal(additions.filter(p => p.kind === 'ui').length, 8);
  if (Object.keys(committed).length === 43) {
    assert.deepEqual(committed, pins);
  } else {
    assert.equal(Object.keys(committed).length, 62);
    planReleases(plugins, committed, legacy.plugins);
  }
  for (const item of plugins) assert.equal(digest(await original('dist/' + item.filename)), item.sha256);
  await save(lock, pins);

  async function build(ids, label) {
    const output = path.join(folder, label);
    await run(['scripts/build.mjs', '--dev-output', output, ...ids]);
    const changes = (await readJson(path.join(output, 'dev-plugins.json'))).plugins;
    const updated = new Map(changes.map(item => [item.id, item]));
    assert.equal(updated.size, changes.length);
    assert.deepEqual(new Set(updated.keys()), new Set(plugins.filter(p => ids.includes(p.logicalId)).map(p => p.id)));
    for (const item of changes) await copyFile(path.join(output, item.filename), path.join(cwd, 'dist', item.filename));
    const next = plugins.map(item => updated.get(item.id) ?? item);
    assert.equal(next.filter(p => updated.has(p.id)).length, changes.length);
    return next;
  }

  async function candidate(items, count) {
    const plan = prepareVersions(pins, items, date);
    const {batch} = plan;
    assert.ok(batch);
    const next = items.map(p => ({...p, url:packageUrl(plan.pins[p.id].release, p.filename)}));
    assert.equal(next.filter(p => plan.pins[p.id].release === batch).length, count);
    await save(index, {schema:2, plugins:next});
    await save(lock, plan.pins);
    const {stdout} = await run(['scripts/verify.mjs']);
    assert.equal(stdout.match(/^Verified /gm)?.length, items.length);
    await run(['scripts/sign-catalog.mjs'], {
      DEVKIT_CATALOG_SIGNING_KEY:privateKey.export({type:'pkcs8',format:'pem'}),
    });
    const bytes = load(index);
    const catalog = JSON.parse(bytes);
    assert.equal(catalog.schema, 2);
    assert.ok(bytes.length <= 256 * 1024);
    assert.ok(signed(catalog, publicKey));
    assert.ok(!signed(catalog, production));
    assert.deepEqual(catalog.plugins, next);
    return {batch, plugins:next, args:{...options, pins:plan.pins, bytes}};
  }

  async function deliver({batch, plugins:next, args}, expectedWrites) {
    repo.writes.length = 0;
    await publish(args);
    assert.deepEqual(repo.writes, expectedWrites);
    assert.deepEqual(active(), args.bytes);
    assert.deepEqual(repo.download('plugin-catalog', filename), model);
    for (const item of next) {
      const archived = repo.download(args.pins[item.id].release, item.filename);
      assert.equal(digest(archived), item.sha256);
      assert.equal(archived.length, item.size);
    }
    repo.writes.length = 0;
    await publish(args);
    assert.deepEqual(repo.writes, []);
    pins = args.pins;
    plugins = next;
    t.diagnostic(JSON.stringify({batch, archived:repo.releases.get(batch).assets.size,
      verified:plugins.length, catalogBytes:active().length, catalogSha256:digest(active()), retryWrites:0}));
  }

  const ids = [...new Set(plugins.map(p => p.logicalId))];
  const legacyIds = [...new Set(plugins.filter(p => pins[p.id]).map(p => p.logicalId))];
  assert.equal(legacyIds.length, 38);
  const migrationSpecs = new Map();
  // Rebuild real V2 archives at their old versions in the sandbox. Editing only
  // the catalog would leave archive manifests at the new versions.
  for (const id of legacyIds) {
    const file = 'plugins/' + id + '/plugin.json';
    const spec = JSON.parse(load(file));
    const variants = plugins.filter(p => p.logicalId === id);
    const historical = pins[variants[0].id].version;
    for (const item of variants) {
      assert.equal(item.version, spec.version);
      assert.equal(pins[item.id].version, historical);
    }
    await save(file, {...spec, version:historical});
    if (spec.version === historical) {
      const [major, minor] = historical.split('.');
      spec.version = [major, Number(minor) + 1, 0].join('.');
    }
    migrationSpecs.set(file, spec);
  }
  const sameVersion = await build(legacyIds, 'same-version-v1');
  const changed = sameVersion.filter(p => pins[p.id]?.version === p.version && pins[p.id].sha256 !== p.sha256);
  assert.equal(changed.length, 43);
  for (const item of changed) {
    assert.equal(digest(load('dist/' + item.filename)), item.sha256);
    assert.throws(() => prepareVersions(pins, [item]), {message:'Bump the plugin version: ' + item.id});
  }
  assert.throws(() => prepareVersions(pins, sameVersion), /Bump the plugin version/);
  t.diagnostic('Read-only lock ' + before[0] + '. Verified signed V1 fixture (43), development archives (62), rejected 43 same-version changes with 19 new appearances.');
  for (const [file, spec] of migrationSpecs) await save(file, spec);
  const first = await candidate(await build(ids, 'migration'), 62);
  for (const item of first.plugins.filter(item => !pins[item.id])) {
    assert.equal(item.sha256, plugins.find(p => p.id === item.id).sha256);
  }
  await deliver(first, [['create', first.batch], ['create', catalogTag]]);

  const mock = 'plugins/mock-data/tool.ts';
  const originalTool = load(mock).toString();
  const updates = [
    ['mock-data', '7'],
    ['theme-nord', '#375f78'],
    ['ui-side-navigation', 'spacious'],
    ['mock-data', '10'],
  ];
  for (const [id, value] of updates) {
    const file = 'plugins/' + id + '/plugin.json';
    const spec = JSON.parse(load(file));
    const previousIndex = active();
    const previous = plugins.find(p => p.id === id);
    const previousBatch = pins[id].release;
    const resource = spec.kind === 'theme' ? spec.contributes.themes[0].light
      : spec.kind === 'ui' ? spec.contributes.ui[0].layout : 'tool.js';
    if (spec.kind === 'tool') {
      spec.desktop[0].fields.find(f => f.key === 'count').default = value;
      const tool = originalTool.replace('options.count ?? 10', 'options.count ?? ' + value);
      await writeFile(path.join(cwd, mock), tool);
    } else {
      const asset = 'plugins/' + id + '/' + resource;
      const data = JSON.parse(load(asset));
      data[spec.kind === 'theme' ? 'accent' : 'variant'] = value;
      await save(asset, data);
    }
    if (value === '7') {
      await save(file, spec);
      const unchangedVersion = await build([id], 'same-version');
      assert.throws(() => prepareVersions(pins, unchangedVersion), /Bump the plugin version: mock-data/);
      await save(index, {schema:2, plugins:unchangedVersion});
      await assert.rejects(run(['scripts/verify.mjs']), /versions.json for mock-data/);
      assert.deepEqual(active(), previousIndex);
      assert.deepEqual(repo.writes, []);
    }
    const [major, minor, patch] = spec.version.split('.');
    spec.version = [major, minor, Number(patch) + 1].join('.');
    await save(file, spec);
    const next = await candidate(await build([id], id + '-' + spec.version), 1);
    const current = next.plugins.find(p => p.id === id);
    assert.deepEqual(next.plugins.filter(p => p.id !== id), plugins.filter(p => p.id !== id));
    assert.notEqual(current.sha256, previous.sha256);
    if (value === '7') {
      let interrupted = false;
      await assert.rejects(publish({...next.args, gh(command, action, tag, ...args) {
        if (!interrupted && command === 'release' && action === 'upload' && tag === catalogTag) {
          interrupted = true;
          repo.releases.get(tag).assets.delete(filename);
          throw new Error('Interrupted upload');
        }
        return repo.gh(command, action, tag, ...args);
      }}), /Interrupted upload/);
      assert.deepEqual(active(), previousIndex);
      assert.equal(digest(repo.download(next.batch, current.filename)), current.sha256);
      t.diagnostic('Same-version build denied by strict verification. Interrupted upload restored the exact prior catalog and retained the prepared archive.');
      await deliver(next, [['upload', catalogTag]]);
    } else {
      await deliver(next, [['create', next.batch], ['upload', catalogTag]]);
    }
    assert.equal(digest(repo.download(previousBatch, previous.filename)), previous.sha256);
    const zip = await JSZip.loadAsync(repo.download(next.batch, current.filename), {checkCRC32:true});
    if (spec.kind === 'tool') {
      const tool = await import('data:text/javascript;base64,' + await zip.file(resource).async('base64'));
      assert.equal(JSON.parse(await tool.generateMock('{"id":1}', {})).length, Number(value));
    } else {
      const data = JSON.parse(await zip.file(resource).async('string'));
      assert.equal(data[spec.kind === 'theme' ? 'accent' : 'variant'], value);
    }
    t.diagnostic(JSON.stringify({id, version:current.version, sha256:current.sha256, value, oldArchiveRetained:true}));
  }
  await assert.rejects(publish(first.args), /Older version/);
  assert.deepEqual(repo.writes, []);
  t.diagnostic('Function restored through a forward version. Downgrade denied. All release writes were in-memory.');
});
