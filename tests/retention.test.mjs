import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPairSync } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';
import { buildSnapshot,objectName,snapshotRefs,verifyCatalog,libraryName } from '../sdk/plugin-catalog-v3.mjs';
import { catalogTag,snapshotTag,packageUrl,readJson } from '../scripts/descriptors.mjs';
import { fingerprint,packageDigest,repository } from '../scripts/catalog-release.mjs';
import { sha256 } from '../scripts/release-plan.mjs';
import { retentionPlan } from '../scripts/retention.mjs';
import { applyRetention,authorizeWrite,github,sourceProof } from '../scripts/maintain-releases.mjs';

const day=86400000;
const now=Date.UTC(2026,11,1);
const policy=await readJson('registry/retention.json');
const commit='a'.repeat(40);
const head='catalog-head.json';
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const actor={login:'github-actions[bot]'};
const bytes=value=>Buffer.from(JSON.stringify(value));
const tag=n=>'plugins-20260101-'+String(n).padStart(12,'0');
function registry({count=40,age=140,withdraw=true}={}) {
  const releases=[], origins=new Map(), files=new Map();
  const date=n=>new Date(now-(age+count-n)*day).toISOString();
  let id=1,previous,lock;
  function create(name,n) {
    const r={tag_name:name,id:id++,published_at:date(n),updated_at:date(n),author:actor,
      draft:false,prerelease:false,immutable:false,target_commitish:sha256(String(n)).slice(0,40),assets:[]};
    releases.push(r);
    origins.set(name,{sequence:n,commit:r.target_commitish,packages:new Map()});
    return r;
  }
  const release=name=>releases.find(x=>x.tag_name===name);
  function put(r,name,data) {
    const a={id:id++,name,size:data.length,digest:'sha256:'+sha256(data),uploader:actor,
      state:'uploaded',updated_at:r.updated_at};
    r.assets.push(a);
    files.set(r.tag_name+'/'+name,data);
    return a;
  }
  function plugin(name,n,logicalId=name) {
    const version=n+'.0.0';
    const filename=name+'-'+version+'.devkit-plugin';
    const data=bytes(filename);
    const item={id:name,logicalId,publisher:'sample',version,filename,size:data.length,sha256:sha256(data),
      url:packageUrl(tag(n),filename),platforms:[name===logicalId?'all':name.slice(logicalId.length+1)]};
    const r=release(tag(n)) ?? create(tag(n),n);
    if (!r.assets.some(a=>a.name===filename)) put(r,filename,data);
    origins.get(tag(n)).packages.set(filename,item.sha256);
    return item;
  }
  for(let n=1;n<=count;n++) {
    const v=n<3?1:n<7?3:7;
    const items=[plugin('always',n),plugin('stable',n<3?1:3),
      ...['linux-x64','win32-x64'].map(target=>plugin('multi-'+target,v,'multi'))];
    if (n<=8 || !withdraw) items.push(plugin('retired',n<3?1:3));
    const snapshot=buildSnapshot(items,privateKey,n,previous);
    previous=snapshot;
    const {receipts}=verifyCatalog(snapshot,publicKey);
    const r=create(snapshotTag(n),n);
    put(r,head,bytes(snapshot.head));
    put(r,libraryName,bytes({schema:3,type:'library',receipts}));
    for (const ref of snapshotRefs(snapshot)) {
      if (ref.release.startsWith('catalog-v3-'+n+'-'))
        put(release(ref.release)??create(ref.release,n),objectName(ref),bytes(snapshot.objects[ref.sha256]));
    }
    if (n===count) {
      put(create(catalogTag,n),head,bytes(snapshot.head));
      const pins=Object.fromEntries(items.map(p=>[p.id,{version:p.version,sha256:p.sha256,release:p.url.split('/').at(-2)}]));
      lock={schema:3,sequence:n,predecessor:'a'.repeat(64),versionsSha256:fingerprint(pins),candidateSha256:packageDigest(items)};
    }
  }
  const get=async url=>files.get(url.split('/').slice(-2).join('/'));
  const options={commit,releases,publicKey,now,lock,policy,origin:r=>origins.get(r.tag_name),get};
  const audit=()=>retentionPlan(options);
  const writes=[];
  const api={
    list:()=>releases,main:()=>commit,fixed:()=>release(catalogTag),release:i=>releases.find(x=>x.id===i),
    remove(kind,i) {
      writes.push([kind,i]);
      if(kind==='assets') {
        const r=releases.find(x=>x.assets.some(a=>a.id===i));
        r.assets=r.assets.filter(a=>a.id!==i);
        r.updated_at=new Date(now).toISOString();
      } else {
        const index=releases.findIndex(x=>x.id===i);
        assert.notEqual(index,-1);
        releases.splice(index,1);
      }
    }
  };
  return {options,audit,api,release,files,writes,origins,put};
}

test('walk signed roots, keep rollback closures, trim only exact expired members and re-audit',async()=>{
  const {options,audit,api,release,writes,put}=registry();
  const mixed=release(tag(3));
  put(mixed,'keep.txt',bytes('manual'));
  options.policy={...policy,milestones:[1,2,5]};
  const {plan,digest,stats,decisions}=await audit();
  const why=n=>decisions.find(x=>x.sequence===n).reasons;
  assert.ok(why(1).includes('milestone'));
  assert.ok(why(5).includes('milestone'));
  assert.ok(why(6).includes('rollback'));
  assert.ok(why(8).includes('withdrawal'));
  assert.ok(why(40).includes('live'));
  assert.deepEqual(why(3),[]);
  assert.equal(stats.rollbackGroups,3);
  assert.deepEqual(plan.operations.find(op=>op.tag===tag(3)).assets.map(a=>a.name),['always-3.0.0.devkit-plugin']);
  assert.ok(plan.operations.some(op=>op.kind==='batch'));
  assert.equal(writes.length,0);
  const after=await applyRetention({audit,approval:digest,api});
  assert.equal(writes.length,stats.deletes);
  assert.equal(after.stats.deletes,0);
  assert.equal(release(snapshotTag(3)),undefined);
  assert.equal(mixed.assets.length,5);
  assert.ok(mixed.assets.some(a=>a.name==='keep.txt'));
  assert.ok(mixed.assets.some(a=>a.name==='stable-3.0.0.devkit-plugin'));
  assert.ok(mixed.assets.some(a=>a.name==='multi-win32-x64-3.0.0.devkit-plugin'));
  await assert.rejects(applyRetention({audit,approval:digest,api}),/Stale/);
});

test('reclaiming resumes after a crash between archive and file removal using immutable source proofs',async()=>{
  const {audit,api,release,writes}=registry({age:240});
  const {digest,decisions}=await audit();
  assert.deepEqual(decisions.find(x=>x.sequence===8).reasons,[]);
  const stop={...api,remove(kind,id) { if (kind!=='archive') throw Error('interrupted'); api.remove(kind,id); }};
  await assert.rejects(applyRetention({audit,approval:digest,api:stop}),/interrupted/);
  assert.ok(writes.length>0);
  const next=await audit();
  assert.ok(next.plan.operations.every(x=>x.kind!=='archive'));
  await applyRetention({audit,approval:next.digest,api});
  assert.equal(release(tag(4)),undefined);
  assert.ok(release(tag(3)));
  assert.equal((await audit()).stats.deletes,0);
});

test('age and deletion budgets, extra files, source uncertainty and missing metadata fail safe',async()=>{
  assert.equal((await registry({age:1}).audit()).stats.deletes,0);
  const {options,audit,origins,put,release}=registry();
  origins.delete(snapshotTag(4));
  put(release(snapshotTag(7)),'user.txt',bytes('unchanged'));
  options.policy={...policy,maxOperations:2};
  const report=await audit();
  assert.ok(report.stats.deletes<=2);
  assert.ok(report.stats.deferred>0);
  assert.ok(report.decisions.find(x=>x.sequence===4).reasons.includes('unverified-source'));
  assert.ok(report.decisions.find(x=>x.sequence===7).reasons.includes('protected-release'));
  for (const bad of [{keepSequences:1},{keepDays:1},{withdrawnDays:1},{milestones:[]},{maxOperations:41}])
    await assert.rejects(retentionPlan({...options,policy:{...policy,...bad}}),/Unsafe/);
  release(tag(3)).assets[0].digest='sha256:'+'0'.repeat(64);
  await assert.rejects(audit(),/changed asset/);
});

test('missing protected archive, forged offline data, stale fixed head, pending release and inventory race abort',async()=>{
  for(const change of [
    ({options})=>options.releases.splice(options.releases.findIndex(r=>r.tag_name===snapshotTag(12)),1),
    ({files,release})=>{
      const bad=files.get(snapshotTag(4)+'/'+libraryName);
      files.set(snapshotTag(3)+'/'+libraryName,bad);
      Object.assign(release(snapshotTag(3)).assets[1],{digest:'sha256:'+sha256(bad),size:bad.length});
    },
    ({files})=>files.set(catalogTag+'/'+head,bytes('stale')),
    ({options,release})=>options.releases.push({...release(snapshotTag(40)),id:70000,tag_name:snapshotTag(41),assets:[]}),
    ({options})=>options.releases.push(options.releases[0]),
  ]) {
    const fixture=registry();
    change(fixture);
    await assert.rejects(fixture.audit());
    assert.equal(fixture.writes.length,0);
  }
  const {audit,api,writes}=registry();
  const {digest}=await audit();
  for (const override of [{main:()=>''},{fixed:()=>({...api.fixed(),assets:[]})},
    {release:id=>({...api.release(id),updated_at:'changed'})}]) {
    await assert.rejects(applyRetention({audit,api:{...api,...override},approval:digest}),/changed/);
    assert.equal(writes.length,0);
  }
});

test('a success response without a matching inventory change is not a successful cleanup',async()=>{
  const {options,audit,api}=registry();
  options.policy={...policy,maxOperations:1};
  const {digest}=await audit();
  await assert.rejects(applyRetention({audit,approval:digest,api:{...api,remove(){}}}),/not confirmed/);
});

test('HTTP access pages the inventory, rejects incomplete operations and requires the protected workflow',async()=>{
  const pages=[];
  const api=github('fixture',async (url,opts)=>{
    pages.push(url);
    assert.equal(opts.redirect,'error');
    if(opts.method==='DELETE') return new Response(null,{status:403});
    return Response.json(Array(pages.length===1?100:9).fill(null));
  });
  assert.equal((await api.list()).length,109);
  assert.ok(pages[1].endsWith('&page=2'));
  await assert.rejects(api.remove('assets',3),/403/);
  const env={GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:repository,GITHUB_REF:'refs/heads/main',GITHUB_SHA:commit,
    GH_TOKEN:'fixture',GITHUB_EVENT_NAME:'workflow_dispatch'};
  const hash='0'.repeat(64);
  authorizeWrite(env,hash);
  assert.throws(()=>authorizeWrite(env,''),/official/);
  for (const patch of [{GITHUB_REF:'refs/heads/test'},{GITHUB_REPOSITORY:'a/b'},{GITHUB_EVENT_NAME:'push'},
    {GITHUB_EVENT_NAME:'schedule'},{GITHUB_ACTIONS:'false'}]) assert.throws(()=>authorizeWrite({...env,...patch},hash));
  authorizeWrite({...env,GITHUB_EVENT_NAME:'schedule',AUTO_RETIRE:'true'},hash);
  const flow=parse(await readFile('.github/workflows/release-maintenance.yml','utf8'));
  assert.deepEqual(flow.permissions,{contents:'read'});
  assert.equal(flow.jobs.retire.concurrency,'official-plugins');
  assert.match(flow.jobs.retire.if,/inputs.plan_digest == needs.plan.outputs.digest/);
  assert.match(flow.jobs.retire.if,/DEVKIT_AUTO_RETIRE/);
  assert.ok(!JSON.stringify(flow).includes('SIGNING_KEY'));
});

test('source tags and versions must agree with the immutable release commit',()=>{
  const pins={example:{release:tag(3),version:'2.0.0',sha256:sha256('data')}};
  const lock={schema:3,sequence:3,predecessor:'1'.repeat(64),candidateSha256:'2'.repeat(64),versionsSha256:fingerprint(pins)};
  const r={target_commitish:commit,tag_name:tag(3)};
  const run=(cmd,arg)=>cmd==='show'?JSON.stringify(arg.endsWith('versions.json')?pins:lock):commit;
  assert.equal(sourceProof(r,run).packages.get('example-2.0.0.devkit-plugin'),pins.example.sha256);
  assert.equal(sourceProof(r,()=>''),undefined);
  assert.equal(sourceProof({...r,tag_name:'unknown'},run),undefined);
  pins.example.version='3.0.0';
  assert.throws(()=>sourceProof(r,run),/mismatch/);
});
