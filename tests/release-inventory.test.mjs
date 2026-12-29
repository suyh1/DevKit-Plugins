import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { buildSnapshot, libraryName, snapshotRefs, objectName } from '../sdk/plugin-catalog-v3.mjs';
import { catalogTag, packageUrl } from '../scripts/descriptors.mjs';
import { sha256 } from '../scripts/release-plan.mjs';
import { fingerprint, packageDigest, releaseLock } from '../scripts/catalog-release.mjs';
import { encode, signedRelease, headName, stage } from '../scripts/sign-catalog.mjs';
import { verifyHistoricalAssets, verifySnapshotAssets } from '../scripts/release-inventory.mjs';
import { publish } from '../scripts/publish.mjs';
import { releaseRepository } from './fixtures/release-repository.mjs';

const tag = n => 'plugins-20260315-'+n.toString(16).padStart(12,'0');
function plugin(n) {
  const id='example-'+n, version='1.0.0', filename=id+'-'+version+'.devkit-plugin';
  return {publisher:'sample',logicalId:id,id,name:id,nameEn:id,category:'task.lookup',version,
    filename,sha256:sha256(filename),size:Buffer.byteLength(filename),url:packageUrl(tag(n),filename)};
}

test('one thousand sparse batches cost 25 bounded queries and a bad last digest prevents all writes',async t=>{
  const files=new Map();
  const load=name=>files.get(name);
  const repo=releaseRepository(load);
  const plugins=Array.from({length:1000},(_,i)=>plugin(i));
  const pins={}, groups=new Map();
  for (const [i,p] of plugins.entries()) {
    pins[p.id]={version:p.version,sha256:p.sha256,release:tag(i)};
    repo.addHistorical(tag(i),p);
    groups.set(tag(i),[p]);
    files.set('dist/'+p.filename,Buffer.from(p.filename));
  }
  // Neither the superseded files in a retained batch nor unrelated tags are queried.
  for (let i=1;i<800;i++) repo.addHistorical(tag(0),{...plugin(i),filename:'retired-'+i});
  for (let i=0;i<10000;i++) repo.releases.set('unrelated-'+i,{assets:new Map()});
  let requests=0;
  const gh=(...args)=>{
    if (args[0]==='api') {
      assert.ok(!args.join(' ').includes('retired-') && !args.join(' ').includes('unrelated-'));
      assert.doesNotMatch(args.join(' '),/releases\?|releases\/tags\/plugins-/);
      if (args[1]==='graphql') requests++;
    }
    return repo.gh(...args);
  };
  assert.deepEqual(verifyHistoricalAssets(gh,groups),{assets:1000,batches:1000,queries:25});
  assert.equal(requests,25);
  const keys=generateKeyPairSync('ed25519');
  const prior={schema:3,sequence:2,predecessor:'0'.repeat(64),versionsSha256:fingerprint(pins),
    candidateSha256:packageDigest(plugins)};
  const previous=buildSnapshot(plugins,keys.privateKey,prior.sequence);
  const lock=releaseLock(prior,pins,plugins);
  const plan={plugins,pins,previous,lock,publicKey:keys.publicKey};
  const {snapshot,library}=signedRelease({...plan,privateKey:keys.privateKey});
  repo.add(catalogTag,headName,encode(previous.head));
  const refs=snapshotRefs(previous);
  for (const ref of refs) repo.add(ref.release,objectName(ref),encode(previous.objects[ref.sha256]));
  const total=plugins.length+refs.length, queries=Math.ceil(total/40);
  const counters=verifySnapshotAssets(gh,previous,keys.publicKey);
  assert.deepEqual(counters,{assets:total,batches:1001,queries});
  assert.deepEqual(repo.writes,[]);
  t.diagnostic(JSON.stringify(counters));
  files.set(stage+'/'+headName,encode(snapshot.head));
  files.set(stage+'/'+libraryName,encode(library));
  const options={...plan,snapshot,library,load,gh,commit:repo.commit,get:repo.get};
  const last=refs.at(-1), asset=repo.releases.get(last.release).assets.get(objectName(last));
  asset.digest='sha256:'+'0'.repeat(64);
  requests=0;
  await assert.rejects(publish(options),/digest/);
  assert.equal(requests,queries);
  assert.deepEqual(repo.writes,[]);
  asset.digest=last.sha256;
  requests=0;
  await publish(options);
  assert.equal(requests,queries);
  assert.deepEqual(repo.download(catalogTag,headName),encode(snapshot.head));
  assert.ok(repo.writes.every(([,name])=>!name.startsWith('plugins-')));
});

test('incomplete, ambiguous and partial GraphQL replies fail closed',()=>{
  const repo=releaseRepository(), item=plugin(0), groups=new Map([[tag(0),[item]]]);
  repo.addHistorical(tag(0),item);
  const failures=[
    (_,result)=>{result.errors=[{message:'limit'}];},
    (_,result)=>{delete result.data;},
    (_,result)=>{delete result.data.repository.r0;},
    r=>{r.tagName=tag(1);}, r=>{r.isDraft=true;}, r=>{r.isPrerelease=true;},
    r=>{delete r.isDraft;}, r=>{r.releaseAssets.totalCount=2;},
    r=>{r.releaseAssets.nodes=[];}, r=>{r.releaseAssets.nodes[0].digest=null;},
    r=>{r.releaseAssets.nodes[0].size++;}, r=>{r.releaseAssets.nodes[0].name='wrong';},
  ];
  for (const fault of failures) assert.throws(()=>verifyHistoricalAssets((...args)=>{
    const result=JSON.parse(repo.gh(...args));
    fault(result.data.repository.r0,result);
    return JSON.stringify(result);
  },groups),/historical|digest/);
  assert.throws(()=>verifyHistoricalAssets(()=>{throw Error('limited');},groups),/limited/);
  assert.deepEqual(repo.writes,[]);
});
