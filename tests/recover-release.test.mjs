import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSnapshot, libraryName, objectName, snapshotRefs } from '../sdk/plugin-catalog-v3.mjs';
import { fingerprint, packageDigest, releaseLock, repository } from '../scripts/catalog-release.mjs';
import { catalogTag, packageUrl, root, snapshotTag } from '../scripts/descriptors.mjs';
import { publish } from '../scripts/publish.mjs';
import { attestedGroups, checkRestart, checkSource, verifiedFiles } from '../scripts/recover-release.mjs';
import { recoveryRequest } from '../scripts/recovery-request.mjs';
import { prepareVersions, sha256 } from '../scripts/release-plan.mjs';
import { encode, headName, officialPush, signedRelease, stage } from '../scripts/sign-catalog.mjs';
import { releaseRepository } from './fixtures/release-repository.mjs';

const current='a'.repeat(40), source='b'.repeat(40);
const env={GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:repository,GITHUB_EVENT_NAME:'workflow_dispatch',
  GITHUB_REF:'refs/heads/main',GITHUB_SHA:current,RECOVER_RUN_ID:'123',RECOVER_SEQUENCE:'3'};
const request=recoveryRequest(env,repository);
const run={id:123,head_sha:source,path:'.github/workflows/plugins.yml',status:'completed',conclusion:'failure',
  head_branch:'main',event:'push',repository:{full_name:repository},head_repository:{full_name:repository}};
const jobs=['build','sign','attest (0)'].map(name=>({name,status:'completed',conclusion:'success'}));

function fixture() {
  const files=new Map(), load=key=>files.get(key), repo=releaseRepository(load);
  const keys=generateKeyPairSync('ed25519');
  function prepare(version,prior={}) {
    const id='demo',filename=id+'-'+version+'.devkit-plugin';
    const data=encode({id,version});
    const item={id,logicalId:id,publisher:'sample',name:id,nameEn:id,category:'task.lookup',
      filename,version,sha256:sha256(data),size:data.length};
    const {pins}=prepareVersions(prior,[item],new Date(2026,11,12));
    files.set('dist/'+filename,data);
    return {pins,plugins:[{...item,url:packageUrl(pins.demo.release,filename)}]};
  }
  const before=prepare('1.0.0');
  before.lock={schema:3,sequence:2,predecessor:'0'.repeat(64),versionsSha256:fingerprint(before.pins),
    candidateSha256:packageDigest(before.plugins)};
  before.snapshot=buildSnapshot(before.plugins,keys.privateKey,2);
  repo.add(catalogTag,headName,encode(before.snapshot.head));
  const {plugins,pins}=prepare('1.1.0',before.pins);
  const lock=releaseLock(before.lock,pins,plugins);
  const plan={lock,plugins,pins,previous:before.snapshot};
  const {snapshot,library}=signedRelease({...plan,...keys});
  const options={...plan,snapshot,library,publicKey:keys.publicKey,load,gh:repo.gh,get:repo.get,commit:current,releaseCommit:source};
  files.set(stage+'/'+headName,encode(snapshot.head));
  files.set(stage+'/'+libraryName,encode(library));
  for (const ref of snapshotRefs(snapshot)) files.set(stage+'/'+objectName(ref),encode(snapshot.objects[ref.sha256]));
  for (const p of plugins) files.set(stage+'/'+p.filename,load('dist/'+p.filename));
  return {options,repo,before,files,verified:{...options,groups:1,originalPrevious:before.snapshot}};
}

test('manual dispatch requires an exact pair on official main and cannot silently sign',()=>{
  assert.equal(recoveryRequest({...env,RECOVER_RUN_ID:'',RECOVER_SEQUENCE:''},repository),null);
  for (const change of [{RECOVER_RUN_ID:''},{RECOVER_SEQUENCE:'03'},{GITHUB_REF:'refs/heads/other'},
    {GITHUB_REPOSITORY:'fork/plugins'},{GITHUB_ACTIONS:'false'},{RESTART_UNSIGNED:'yes'}])
    assert.throws(()=>recoveryRequest({...env,...change},repository),/Recovery/);
  assert.throws(()=>officialPush({publication:true,env}),/official main/);
  const approved={...env,RELEASE_COMMIT:source};
  officialPush({publication:true,env:approved});
  assert.throws(()=>officialPush({env:approved}),/official main/);
  officialPush({env:{...approved,RESTART_UNSIGNED:'true'}});
});

test('unrelated commits are allowed but changed inputs, missing attestations or an unrelated run stop recovery',()=>{
  const {options:{lock},before}=fixture();
  const config={request,lock,run,current,git:(...args)=>{
    if (args[0]==='merge-base') assert.deepEqual(args,['merge-base','--is-ancestor',source,current]);
    if (args[0]==='diff') for (const key of ['versions','catalog-key','catalog-release','catalog-history','catalog-predecessor'])
      assert.ok(args.includes('registry/'+key+'.json'));
    return '';
  }};
  assert.equal(checkSource(config),source);
  assert.throws(()=>checkSource({...config,git:op=>op==='log'?'other':''}),/inputs changed/);
  for (const change of [{event:'pull_request'},{path:'other.yml'},{head_branch:'fork'},{id:321},
    {status:'in_progress'},{head_repository:{full_name:'fork/plugins'}}])
    assert.throws(()=>checkSource({...config,run:{...run,...change}}),/Unexpected/);
  const restart={...config,request:{...request,restart:true}};
  assert.throws(()=>checkSource(restart),/did not request/);
  assert.equal(checkSource({...restart,git:(op,...args)=>op==='show'?JSON.stringify(before.lock):
    op==='log' && args.includes(source)?source:''}),source);
  assert.equal(attestedGroups(jobs),1);
  for (const state of ['failure','cancelled','skipped'])
    for (const job of jobs)
      assert.throws(()=>attestedGroups(jobs.map(j=>j===job?{...j,conclusion:state}:j)));
  assert.throws(()=>attestedGroups(jobs.slice(0,2)));
  assert.throws(()=>attestedGroups([...jobs,{...jobs[2],name:'attest (2)'}]));
});

test('restart is possible only before any incremental release or entry change',()=>{
  const {options,before}=fixture();
  const tags=[catalogTag,snapshotTag(2),before.pins.demo.release];
  const fixed={tag_name:catalogTag,assets:[{name:headName,digest:'sha256:'+sha256(encode(before.snapshot.head))}]};
  const state={...options,previous:before,tags,fixed};
  checkRestart(state);
  for (const extra of [snapshotTag(3),'catalog-v3-3-0',options.pins.demo.release])
    assert.throws(()=>checkRestart({...state,tags:[...tags,extra]}),/Immutable/);
  for (const change of [{tags:[]},{fixed:null},{fixed:{...fixed,assets:[]}},{fixed:{...fixed,assets:[{name:headName,digest:'other'}]}}])
    assert.throws(()=>checkRestart({...state,...change}),/predecessor/);
});

test('original artifacts are checked against the full authenticated predecessor, signatures and group count',()=>{
  const {verified,files}=fixture();
  const digests=verifiedFiles(verified);
  for (const [name,digest] of digests) assert.equal(sha256(files.get(stage+'/'+name)),digest);
  assert.throws(()=>verifiedFiles({...verified,groups:2}),/groups/);
  assert.throws(()=>verifiedFiles({...verified,originalPrevious:verified.snapshot}),/predecessor/);
  const bad=structuredClone(verified.library);
  bad.receipts[0].plugins[0].name='wrong';
  assert.throws(()=>verifiedFiles({...verified,library:bad}));
});

for (const failure of ['before uploads','after archive','during head replacement']) {
  test('a later main commit can finish the original signed sequence '+failure, async()=>{
    const {verified,options,repo}=fixture();
    const trip=failure==='before uploads'?options.pins.demo.release:catalogTag;
    await assert.rejects(publish({...options,gh:(op,action,tag,...args)=>{
      if (op==='release' && action==='upload' && tag===trip) {
        if (failure==='during head replacement') repo.releases.get(tag).assets.delete(headName);
        throw Error('interrupted');
      }
      return repo.gh(op,action,tag,...args);
    }}),/interrupted/);
    assert.equal(repo.download(catalogTag,headName)?.length===undefined,failure==='during head replacement');
    await assert.rejects(publish({...options,commit:source}),/newer commit/);
    verifiedFiles({...verified,groups:attestedGroups(jobs)});
    repo.writes.length=0;
    await publish(options);
    assert.deepEqual(repo.download(catalogTag,headName),encode(options.snapshot.head));
    if (trip===catalogTag) assert.ok(repo.writes.every(([,tag])=>tag===catalogTag));
    repo.writes.length=0;
    await publish(options);
    assert.deepEqual(repo.writes,[]);
  });
}

test('the real restore CLI accepts original artifacts, rejects byte changes and does not require a signing key',async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'catalog-restore-'));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  const {options,files,before}=fixture();
  for (const dir of ['scripts','sdk','registry']) await cp(join(root,dir),join(cwd,dir),{recursive:true});
  for (const dir of ['dist','.original/official','.original/signed/release']) await mkdir(join(cwd,dir),{recursive:true});
  const save=(name,data)=>writeFile(join(cwd,name),Buffer.isBuffer(data)?data:encode(data));
  await save('registry/catalog-key.json',{publicKey:options.publicKey.export({type:'spki',format:'pem'})});
  await save('registry/catalog-release.json',options.lock);
  await save('registry/catalog-predecessor.json',before.lock);
  await rm(join(cwd,'registry/catalog-history.json'),{force:true});
  await save('registry/versions.json',options.pins);
  const candidate={schema:3,type:'candidate',plugins:options.plugins};
  for (const folder of ['.original/official','dist']) {
    await save(folder+'/catalog-candidate.json',candidate);
    for (const p of options.plugins) await save(folder+'/'+p.filename,files.get('dist/'+p.filename));
  }
  for (const [name,data] of files)
    if (name.startsWith(stage+'/')) await save('.original/signed/'+name.slice(5),data);
  await save('.original/signed/signed-snapshot.json',options.snapshot);
  for (const folder of ['.original/signed','dist']) await save(folder+'/previous-snapshot.json',options.previous);
  const cli=(name,arg,changes={})=>execFileSync(process.execPath,['scripts/'+name+'.mjs',arg],{
    cwd,encoding:'utf8',stdio:'pipe',env:{PATH:process.env.PATH,...(process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{}),
      ...env,ATTESTED_GROUPS:'1',...changes}
  }).trim();
  assert.equal(cli('catalog-release','--scope'),'release=true');
  assert.equal(cli('catalog-release','--scope',{RECOVER_RUN_ID:'',RECOVER_SEQUENCE:''}),'release=false');
  assert.throws(()=>cli('catalog-release','--scope',{RECOVER_SEQUENCE:'4'}),/sequence/);
  await save('.original/official/catalog-candidate.json',Buffer.from(JSON.stringify(candidate)+'\n'));
  assert.throws(()=>cli('recover-release','--restore'),/candidate bytes/);
  await save('.original/official/catalog-candidate.json',candidate);
  cli('recover-release','--restore');
  for (const [name,data] of files)
    if (name.startsWith(stage+'/')) assert.deepEqual(await readFile(join(cwd,name)),data);
});

