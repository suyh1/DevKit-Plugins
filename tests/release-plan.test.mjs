import {test} from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { buildSnapshot, libraryName, snapshotRefs, objectName } from '../sdk/plugin-catalog-v3.mjs';
import { catalogTag, developmentTag, packageUrl, snapshotTag } from '../scripts/descriptors.mjs';
import { prepareVersions, planReleases, missingAssets, sha256 } from '../scripts/release-plan.mjs';
import { fingerprint, releaseLock, releaseScope, repository } from '../scripts/catalog-release.mjs';
import { encode, signedRelease, headName, stage } from '../scripts/sign-catalog.mjs';
import { publish } from '../scripts/publish.mjs';
import { releaseRepository } from './fixtures/release-repository.mjs';

function plugin(id,version,release) {
  const filename = id+'-'+version+'.devkit-plugin';
  return {id,logicalId:id,publisher:'example',version,filename,url:packageUrl(release,filename),sha256:sha256(filename),size:Buffer.byteLength(filename),
    category:'task.lookup',categoryName:'查找与查阅',categoryEn:'Lookup',name:id,nameEn:id};
}
const tag = 'plugins-20260315-333333333333';
const first = plugin('one','1.0.0',tag);
const priorPins = {one:{version:first.version,sha256:first.sha256,release:tag}};
const targets = ['win32-x64','linux-x64','linux-arm64','darwin-arm64'].map(platform=>({
  ...plugin('demo-driver-'+platform,'1.0.0'), logicalId:'demo-driver',platforms:[platform]}));
const date = new Date(2026,11,12);
const {pins,batches:[batch]} = prepareVersions(priorPins,[first,...targets],date);
const plugins = [first,...targets.map(p=>({...p,url:packageUrl(batch,p.filename)}))];
const original = {schema:3,sequence:2,predecessor:'0'.repeat(64),versionsSha256:fingerprint(priorPins),
  candidateSha256:fingerprint([first])};

test('only changed packages join deterministic batches, never split a platform group', () => {
  assert.match(batch,/^plugins-20261212-[a-f0-9]{12}$/);
  assert.deepEqual(prepareVersions(priorPins,[...targets].reverse(),date).batches,[batch]);
  assert.deepEqual(prepareVersions(pins,plugins),{pins,batches:[]});
  assert.equal(pins.one.release,tag);
  assert.deepEqual([...planReleases(plugins,pins,[first])].map(([tag,items])=>[tag,items.length]),[[tag,1],[batch,4]]);
  const many = [...Array.from({length:799},(_,n)=>plugin('a-'+n,'1.0.0')),...targets];
  const large = prepareVersions({},many,date);
  assert.equal(large.batches.length,2);
  assert.deepEqual(large,prepareVersions({},many.reverse(),date));
  assert.ok(targets.every(p=>large.pins[p.id].release===large.batches[1]));
  assert.throws(()=>prepareVersions(priorPins,[{...first,sha256:sha256('bad')}]),/Bump/);
  assert.throws(()=>prepareVersions({one:{version:'2.0.0'}},[first]),/downgrade/);
  assert.throws(()=>prepareVersions({},[...targets,{...targets[0],id:'other',version:'4.0.0'}]),/Mixed/);
  assert.throws(()=>planReleases([first],priorPins,[{...first,url:'changed'}]),/changed/);
  assert.throws(()=>planReleases([first],{one:{...priorPins.one,release:developmentTag}},[]),/Unexpected/);
  assert.throws(()=>missingAssets(tag,[first],[]),/historical/);
  assert.throws(()=>missingAssets(batch,targets.slice(1),[]),/historical/);
  assert.throws(()=>packageUrl('plugins-20261212-../../other',first.filename),/Invalid/);
});

test('only a monotonic catalog lock on the official push can publish',()=>{
  const next = releaseLock(original,pins,plugins);
  const push = {event:'push',repositoryName:repository,ref:'refs/heads/main',previous:original,next,versionsChanged:true};
  assert.ok(releaseScope(push));
  for (const override of [{event:'workflow_dispatch'},{event:'pull_request'},{repositoryName:'fork/repo'},
    {ref:'refs/heads/other'},{previous:next,versionsChanged:false}]) assert.equal(releaseScope({...push,...override}),false);
  assert.throws(()=>releaseScope({...push,previous:next}),/Prepare/);
  assert.throws(()=>releaseScope({...push,next:{...next,sequence:5}}),/sequence/);
  assert.throws(()=>releaseScope({...push,next:{...next,predecessor:'0'.repeat(64)}}),/predecessor/);
  assert.throws(()=>releaseLock(null,pins,plugins),/reviewed/);
  assert.equal(fingerprint({b:1,a:2}),fingerprint({a:2,b:1}));
});

function fixture() {
  const keys = generateKeyPairSync('ed25519');
  const previous = buildSnapshot([first],keys.privateKey,original.sequence);
  const lock = releaseLock(original,pins,plugins);
  const options = {plugins,pins,lock,previous,publicKey:keys.publicKey};
  const {snapshot,library} = signedRelease({...options,privateKey:keys.privateKey});
  const files = new Map();
  const repo = releaseRepository(name=>files.get(name));
  repo.add(tag,first.filename,Buffer.from(first.filename));
  repo.add(catalogTag,headName,encode(previous.head));
  for (const ref of snapshotRefs(previous)) repo.add(ref.release,objectName(ref),encode(previous.objects[ref.sha256]));
  for (const p of plugins) {
    files.set('dist/'+p.filename,Buffer.from(p.filename));
    if (p!==first) files.set(stage+'/'+p.filename,Buffer.from(p.filename));
  }
  files.set(stage+'/'+headName,encode(snapshot.head));
  files.set(stage+'/'+libraryName,encode(library));
  for (const ref of snapshotRefs(snapshot)) files.set(stage+'/'+objectName(ref),encode(snapshot.objects[ref.sha256]));
  return {...repo,options:{...options,snapshot,library,gh:repo.gh,commit:repo.commit,get:repo.get,load:name=>files.get(name)}};
}

test('verified immutable assets precede the fixed head and retries do not write',async()=>{
  const {options,writes,download,releases} = fixture();
  await publish(options);
  const update = writes.findIndex(([action,t])=>action==='upload' && t===catalogTag);
  assert.ok(update>0 && writes.slice(0,update).some(([,t])=>t===snapshotTag(options.lock.sequence)));
  assert.deepEqual(download(catalogTag,headName),encode(options.snapshot.head));
  assert.equal(releases.get(batch).assets.size,4);
  writes.length=0;
  await publish(options);
  assert.deepEqual(writes,[]);
  releases.get(batch).assets.get(targets[0].filename).digest='bad';
  await assert.rejects(publish(options),/digest/);
  assert.deepEqual(writes,[]);
});

test('a stale main, damaged archive, bad signature or incomplete candidate prevents any write',async()=>{
  const {options,writes,releases} = fixture();
  await assert.rejects(publish({...options,plugins:plugins.slice(1)}),/incomplete/);
  await assert.rejects(publish({...options,commit:'old'}),/newer/);
  await assert.rejects(publish({...options,load:()=>Buffer.alloc(first.size)}),/Checksum/);
  const bad = structuredClone(options.library);
  bad.receipts[0].plugins[0].name='mismatch';
  await assert.rejects(publish({...options,library:bad}),/签名/);
  releases.get(tag).assets.clear();
  await assert.rejects(publish(options),/historical/);
  assert.deepEqual(writes,[]);
});

test('an interrupted replacement resumes only its signed sequence with no package re-upload',async()=>{
  const {options,writes,gh,releases,download} = fixture();
  await assert.rejects(publish({...options,gh(command,action,t,...args) {
    if (command==='release' && action==='upload' && t===catalogTag) {
      releases.get(t).assets.delete(headName);
      throw Error('Interrupted');
    }
    return gh(command,action,t,...args);
  }}),/Interrupted/);
  assert.equal(download(catalogTag,headName),undefined);
  writes.length=0;
  await publish(options);
  assert.ok(writes.every(([,t])=>t===catalogTag));
  assert.deepEqual(download(catalogTag,headName),encode(options.snapshot.head));
});

test('a lost success response is read back and an unverified page cannot switch the head',async()=>{
  const {options,gh,download,get} = fixture();
  await assert.rejects(publish({...options,get:async(url,max)=>url.endsWith(headName)?get(url,max):Buffer.from('bad')}),/分片/);
  assert.deepEqual(download(catalogTag,headName),encode(options.previous.head));
  await publish({...options,gh(command,action,t,...args) {
    const result=gh(command,action,t,...args);
    if (command==='release' && action==='upload' && t===catalogTag) throw Error('Lost response');
    return result;
  }});
  assert.deepEqual(download(catalogTag,headName),encode(options.snapshot.head));
});
