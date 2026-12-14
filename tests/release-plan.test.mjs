import {test} from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { catalogTag, legacyTag, packageUrl } from '../scripts/descriptors.mjs';
import { prepareVersions, planReleases, missingAssets } from '../scripts/release-plan.mjs';
import { publish } from '../scripts/publish.mjs';
import { releaseRepository } from './fixtures/release-repository.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
function plugin(id, version, tag) {
  const filename = id + '-' + version + '.devkit-plugin';
  return { id, version, filename, url:packageUrl(tag, filename), sha256:hash(filename),
    category:'task.lookup', categoryName:'查找与查阅', categoryEn:'Lookup', name:id, nameEn:id };
}
const first = plugin('one','1.0.0');
const previous = {one:{version:first.version,sha256:first.sha256,release:legacyTag}};
const targets = ['win32-x64','linux-x64','linux-arm64','darwin-arm64'].map(t => plugin('serial-driver-' + t,'1.0.0'));
const date = new Date(2026, 11, 12);
const {pins, batch} = prepareVersions(previous, [first,...targets], date);
const plugins = [first, ...targets.map(p=>({...p,url:packageUrl(batch, p.filename)}))];

test('only changed packages join a deterministic dated batch with all platform variants', () => {
  assert.match(batch,/^plugins-20261212-[a-f0-9]{12}$/);
  assert.equal(prepareVersions(previous,[...targets].reverse(), date).batch, batch);
  assert.deepEqual(prepareVersions(pins,plugins), {pins});
  assert.equal(pins.one.release, legacyTag);
  assert.deepEqual([...planReleases(plugins,pins,[first])].map(([tag,items]) => [tag,items.length]), [[legacyTag,1],[batch,4]]);
  assert.throws(()=>prepareVersions(previous,[{...first,sha256:hash('changed')}]),/Bump/);
  assert.throws(()=>prepareVersions({one:{version:'2.0.0'}},[first]),/downgrade/);
  assert.throws(()=>planReleases([first],previous,[{...first,url:'changed'}]),/changed/);
  assert.throws(()=>planReleases([first],previous,[]),/frozen/);
  assert.throws(()=>missingAssets(legacyTag,[first],[]),/historical/);
  assert.throws(()=>missingAssets(batch,targets.slice(1),[]),/historical/);
  assert.throws(()=>packageUrl('plugins-20261212-../../other', first.filename),/Invalid/);
});

function repository() {
  const {privateKey,publicKey} = generateKeyPairSync('ed25519');
  function catalog(items) {
    const data = {schema:2, plugins:items};
    const signature = sign(null, Buffer.from(JSON.stringify(data)), privateKey).toString('base64');
    return JSON.stringify({...data, signature});
  }
  const repo = releaseRepository(file => file.endsWith('.json') ? options.bytes : file.slice(5));
  const { add, commit, gh } = repo;
  add(legacyTag,'official-plugins.json',catalog([first]));
  add(legacyTag,first.filename,first.filename);
  const options = {publicKey,pins,commit,bytes:catalog(plugins),load:async file=>file.slice(5),gh};
  return {options,catalog,...repo};
}

test('migration retains legacy downloads, publishes only the index, then appends a batch before updating the index', async () => {
  const {options,catalog,releases,writes} = repository();
  const initial = catalog([first]);
  options.bytes = initial;
  await publish({...options,pins:previous});
  assert.deepEqual(writes, [['create',catalogTag]]);
  assert.equal(releases.get(legacyTag).assets.size,2);
  writes.length = 0;
  options.bytes = catalog(plugins);
  await publish(options);
  assert.deepEqual(writes, [['create',batch],['upload',catalogTag]]);
  assert.equal(releases.get(batch).assets.size,4);
  assert.equal(releases.get(catalogTag).assets.size,1);
  writes.length = 0;
  await publish(options);
  assert.deepEqual(writes,[]);
  releases.get(batch).assets.delete(targets[2].filename);
  await publish(options);
  assert.deepEqual(writes,[['upload',batch]]);
  releases.get(batch).assets.get(targets[0].filename).digest = 'bad';
  await assert.rejects(publish(options),/digest/);
});

test('publishing a complete new batch no longer depends on a retired release', async () => {
  const {options,catalog,releases,writes} = repository();
  const next = plugin('one', '1.1.0');
  const plan = prepareVersions(previous, [next], date);
  options.pins = plan.pins;
  options.bytes = catalog([plugin('one', '1.1.0', plan.batch)]);
  await publish(options);
  assert.deepEqual(writes, [['create',plan.batch],['create',catalogTag]]);
  releases.delete(legacyTag);
  writes.length = 0;
  await publish(options);
  assert.deepEqual(writes, []);
});

test('an invalid signature, stale main or damaged build cannot change any release', async () => {
  const {options,writes,catalog} = repository();
  await assert.rejects(publish({...options,bytes:catalog(plugins.slice(1))}),/incomplete catalog/);
  await assert.rejects(publish({...options,bytes:catalog([...plugins,first])}),/Duplicate/);
  await assert.rejects(publish({...options,bytes:options.bytes.replace('1.0.0','1.1.0')}),/Invalid signed/);
  await assert.rejects(publish({...options,commit:'old'}),/newer/);
  await assert.rejects(publish({...options,load:async ()=>'bad'}),/Checksum/);
  assert.deepEqual(writes,[]);
});

test('an interrupted catalog replacement restores the signed bytes and retries without republishing the batch', async () => {
  const {options, catalog, releases, download, gh, writes} = repository();
  const firstBytes = catalog([first]) + '\n';
  options.bytes = firstBytes;
  await publish({...options, pins:previous});
  options.bytes = catalog(plugins);
  const name = 'official-plugins.json';
  let failed = false;
  await assert.rejects(publish({...options, gh(command, action, tag, ...args) {
    if (!failed && command === 'release' && action === 'upload' && tag === catalogTag) {
      assert.ok(args.includes('--clobber'));
      releases.get(tag).assets.delete(name);
      failed = true;
      throw new Error('Interrupted index upload');
    }
    return gh(command, action, tag, ...args);
  }}), /Interrupted index upload/);
  assert.equal(download(catalogTag, name)?.toString(), firstBytes);
  writes.length = 0;
  await publish(options);
  assert.deepEqual(writes, [['upload', catalogTag]]);
  assert.equal(download(catalogTag, name).toString(), options.bytes);
});
