import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { buildSnapshot, libraryName, objectName, snapshotRefs } from '../sdk/plugin-catalog-v3.mjs';
import { fingerprint, packageDigest, releaseLock } from '../scripts/catalog-release.mjs';
import { catalogTag, libraryUrl, packageUrl } from '../scripts/descriptors.mjs';
import { prepareVersions, sha256 } from '../scripts/release-plan.mjs';
import { encode, headName, signedRelease, stage } from '../scripts/sign-catalog.mjs';
import { publish } from '../scripts/publish.mjs';
import { releaseRepository } from './fixtures/release-repository.mjs';

// Use the real signer and release planner with an in-memory asset store. Only
// public GETs are faulted; the GitHub asset IDs and digests remain correct.
function fixture() {
  const files = new Map(), load = name => files.get(name);
  const repo = releaseRepository(load);
  const keys = generateKeyPairSync('ed25519');
  function plugin(logicalId, version, target = 'all') {
    const id = target === 'all' ? logicalId : logicalId+'-'+target;
    const filename = id+'-'+version+'.devkit-plugin';
    const manifest = { id,logicalId,version,platforms:[target],publisher:'sample',category:'task.lookup',name:id,nameEn:id };
    const bytes = encode(manifest);
    for (const folder of ['dist',stage]) files.set(folder+'/'+filename,bytes);
    return {...manifest,filename,size:bytes.length,sha256:sha256(bytes)};
  }
  function prepare(prior,items) {
    const {pins} = prepareVersions(prior,items,new Date(2026,11,12));
    const plugins = items.map(p=>({...p,url:packageUrl(pins[p.id].release,p.filename)}));
    return {pins,plugins};
  }
  const before = prepare({},[plugin('stable','1.0.0'),plugin('changing','1.0.0')]);
  const oldLock = {schema:3,sequence:2,predecessor:'0'.repeat(64),
    versionsSha256:fingerprint(before.pins),candidateSha256:packageDigest(before.plugins)};
  const previous = buildSnapshot(before.plugins,keys.privateKey,oldLock.sequence);
  for (const p of before.plugins) repo.addHistorical(before.pins[p.id].release,p);
  repo.add(catalogTag,headName,encode(previous.head));
  for (const ref of snapshotRefs(previous)) repo.add(ref.release,objectName(ref),encode(previous.objects[ref.sha256]));

  const platforms = ['win32-x64','linux-x64','linux-arm64','darwin-arm64'];
  const {pins,plugins} = prepare(before.pins,[before.plugins[0],
    ...platforms.map(platform=>plugin('new-driver','1.0.0',platform)),plugin('changing','2.0.0')]);
  const lock = releaseLock(oldLock,pins,plugins);
  const {snapshot,library} = signedRelease({plugins,pins,lock,previous,...keys});
  files.set(stage+'/'+headName,encode(snapshot.head));
  files.set(stage+'/'+libraryName,encode(library));
  for (const ref of snapshotRefs(snapshot)) files.set(stage+'/'+objectName(ref),encode(snapshot.objects[ref.sha256]));
  const releaseCommit = 'b'.repeat(40);
  const options = {plugins,pins,lock,previous,snapshot,library,load,get:repo.get,publicKey:keys.publicKey,
    commit:repo.commit,releaseCommit,gh(command,action,tag,...args) {
      if (command==='release' && action==='create') assert.equal(args[args.indexOf('--target')+1],releaseCommit);
      return repo.gh(command,action,tag,...args);
    }};
  const current = () => JSON.parse(repo.download(catalogTag,headName)).sequence;
  return {repo,options,current,changes:plugins.slice(1)};
}

test('a public 404 on any platform or the upgrade blocks the switch, including retries of existing uploads',async()=>{
  const {repo,options,current,changes} = fixture();
  for (const failed of changes) {
    await assert.rejects(publish({...options,async get(url,max) {
      const bytes = await repo.get(url,max);
      if (url===failed.url) throw Error('HTTP 404 '+url);
      return bytes;
    }}),/HTTP 404/);
    assert.equal(current(),options.previous.head.sequence);
    assert.ok(repo.writes.every(([,tag])=>tag!==catalogTag));
    repo.writes.length=0;
  }
  const requests = [];
  await publish({...options,async get(url,max) {
    if (url.endsWith('.devkit-plugin')) requests.push([current(),url,max]);
    return repo.get(url,max);
  }});
  assert.deepEqual(requests,[2,3].flatMap(sequence=>changes.map(p=>[sequence,p.url,p.size])));
  assert.deepEqual(repo.writes,[['upload',catalogTag],['edit',catalogTag]]);
  for (const tag of [catalogTag,options.pins.changing.release]) {
    const {body} = repo.releases.get(tag);
    assert.ok(body.includes('/blob/'+options.releaseCommit+'/README.md'));
    assert.ok(body.includes(libraryUrl(options.lock.sequence)));
    assert.ok(!body.includes('/blob/'+options.commit+'/'));
  }
  repo.writes.length=0;
  await publish(options);
  assert.deepEqual(repo.writes,[]);
});

test('a short download or different same-size package leaves the public head intact',async()=>{
  const {repo,options,current,changes} = fixture();
  const upgrade = changes.at(-1);
  for (const [payload,reason] of [[Buffer.alloc(upgrade.size-1),/size mismatch/],[Buffer.alloc(upgrade.size),/Checksum mismatch/]]) {
    await assert.rejects(publish({...options,get:(url,max)=>url===upgrade.url?payload:repo.get(url,max)}),reason);
    assert.equal(current(),options.previous.head.sequence);
    assert.ok(repo.writes.every(([,tag])=>tag!==catalogTag));
  }
});

test('post-switch public failure is reported and retry rechecks every URL without rolling back or writing',async()=>{
  const {repo,options,current,changes} = fixture();
  await assert.rejects(publish({...options,async get(url,max) {
    if (url===changes[2].url && current()===options.lock.sequence) throw Error('Public HTTP 503');
    return repo.get(url,max);
  }}),/HTTP 503/);
  assert.equal(current(),options.lock.sequence);
  repo.writes.length=repo.reads.length=0;
  await publish(options);
  assert.deepEqual(repo.writes,[]);
  const urls = changes.map(item=>item.url);
  assert.deepEqual(repo.reads.filter(url=>url.endsWith('.devkit-plugin')),[...urls,...urls]);
});

test('the production downloader retries a transient public 404, then reads the package again after switching',async t=>{
  const {repo,options,current,changes} = fixture();
  const observed = [];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(init.method ?? 'GET','GET');
    assert.equal(init.cache,'no-store');
    if (url===changes[0].url) {
      observed.push(current());
      if (observed.length===1) return new Response(null,{status:404});
    }
    return new Response(await repo.get(url,Number.MAX_SAFE_INTEGER));
  });
  await publish({...options,get:undefined});
  assert.deepEqual(observed,[2,2,3]);
});
