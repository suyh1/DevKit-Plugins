import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSnapshot, libraryName, objectName, snapshotRefs } from '../sdk/plugin-catalog-v3.mjs';
import { fingerprint, packageDigest, releaseLock, repository, unsignedRetry } from '../scripts/catalog-release.mjs';
import { catalogTag, catalogUrl, libraryUrl, packageUrl, root, snapshotTag } from '../scripts/descriptors.mjs';
import { publish } from '../scripts/publish.mjs';
import { attestedGroups, checkRestart, verifyRestartState, checkSource, verifiedFiles, checkFailedBaseline } from '../scripts/recover-release.mjs';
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

function fixture(sameVersion=false) {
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
  const {plugins,pins}=prepare(sameVersion?'1.0.0':'1.1.0',before.pins);
  const lock=releaseLock(before.lock,pins,plugins);
  const plan={lock,plugins,pins,previous:before.snapshot};
  const {snapshot,library}=signedRelease({...plan,...keys});
  const options={...plan,snapshot,library,publicKey:keys.publicKey,load,gh:repo.gh,get:repo.get,commit:current,releaseCommit:source};
  files.set(stage+'/'+headName,encode(snapshot.head));
  files.set(stage+'/'+libraryName,encode(library));
  for (const ref of snapshotRefs(snapshot)) files.set(stage+'/'+objectName(ref),encode(snapshot.objects[ref.sha256]));
  for (const p of plugins) files.set(stage+'/'+p.filename,load('dist/'+p.filename));
  return {options,repo,before,files,privateKey:keys.privateKey,verified:{...options,groups:1,originalPrevious:before.snapshot}};
}

for (const sameVersion of [true,false]) {
  test('fresh CLI processes read the predecessor, sign and publish '+(sameVersion?'a catalog-only advance':'an upgrade'),async t=>{
    const cwd=await mkdtemp(join(tmpdir(),'catalog-cli-'));
    t.after(()=>rm(cwd,{recursive:true,force:true}));
    const {options,before,files,privateKey}=fixture(sameVersion);
    const {lock,pins,plugins,snapshot,library}=options;
    const save=(name,data)=>writeFile(join(cwd,name),Buffer.isBuffer(data)?data:encode(data));
    const read=name=>readFile(join(cwd,name));
    const requests=async()=>JSON.parse(await read('requests.json'));
    await mkdir(join(cwd,'registry'));
    await mkdir(join(cwd,'dist'));
    await save('registry/catalog-key.json',{publicKey:options.publicKey.export({type:'spki',format:'pem'})});
    await save('registry/catalog-release.json',lock);
    await save('registry/catalog-predecessor.json',before.lock);
    await save('registry/versions.json',pins);
    await save('dist/catalog-candidate.json',{schema:3,type:'candidate',plugins});
    for (const p of plugins) await save('dist/'+p.filename,files.get('dist/'+p.filename));
    await save('origin.json',{plugins:before.plugins,assets:[
      [catalogTag,headName,before.snapshot.head],
      [snapshotTag(before.lock.sequence),headName,before.snapshot.head],
      ...snapshotRefs(before.snapshot).map(ref=>[ref.release,objectName(ref),before.snapshot.objects[ref.sha256]]),
    ]});
    // The actual entry points must finish module evaluation and produce the
    // next job's files. Importing their functions in this test cannot prove it.
    const preload=new URL('./fixtures/release-cli.mjs',import.meta.url).href;
    const cli=(name,...args)=>execFileSync(process.execPath,['--import',preload,join(root,'scripts',name+'.mjs'),...args],{
      cwd,encoding:'utf8',stdio:'pipe',timeout:20000,env:{
        ...(process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{}),
        GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:repository,GITHUB_EVENT_NAME:'push',
        GITHUB_REF:'refs/heads/main',GITHUB_SHA:current,
        ...(name==='sign-catalog'?{DEVKIT_CATALOG_SIGNING_KEY:privateKey.export({type:'pkcs8',format:'pem'})}:{}),
      },
    });
    cli('publish','--baseline');
    assert.deepEqual(await read('dist/previous-snapshot.json'),encode(before.snapshot));
    const baseline=await requests();
    assert.equal(baseline.reads[0],libraryUrl(before.lock.sequence).replace(libraryName,headName));
    assert.deepEqual(baseline.writes,[]);
    cli('sign-catalog');
    assert.deepEqual(await requests(),{writes:[],reads:[]});
    assert.deepEqual(await read('dist/signed-snapshot.json'),encode(snapshot));
    assert.deepEqual(await read(stage+'/'+libraryName),encode(library));
    const staged=[headName,libraryName];
    if (!sameVersion) staged.push(plugins[0].filename,...snapshotRefs(snapshot).map(objectName));
    assert.deepEqual((await readdir(join(cwd,stage))).sort(),staged.sort());
    assert.match(cli('publish'),/Verified V3 sequence 3 packages 1/);
    const {writes,reads}=await requests();
    assert.ok(writes.some(([op,tag])=>op==='upload' && tag===snapshotTag(lock.sequence)));
    assert.ok(writes.some(([op,tag])=>op==='upload' && tag===catalogTag));
    assert.ok(reads.includes(catalogUrl));
    assert.equal(reads.filter(url=>url===libraryUrl(lock.sequence)).length,2);
    assert.equal(reads.filter(url=>url===plugins[0].url).length,sameVersion?0:2);
  });
}

test('a repaired reader can retry only its direct unsigned predecessor and exact release intent',()=>{
  const {options:{lock},before}=fixture();
  assert.equal(unsignedRetry('3 123',lock,lock,source,source),'123');
  for (const value of ['2 123','3','3 123\n3 123','3 01','3 123x'])
    assert.throws(()=>unsignedRetry(value,lock,lock,source,source));
  assert.throws(()=>unsignedRetry('3 123',before.lock,lock,source,source));
  assert.throws(()=>unsignedRetry('3 123',lock,lock,current,source));
  const sign={name:'sign',conclusion:'failure',steps:[
    {name:'Check main and authenticate the previous V3 snapshot',conclusion:'failure'},
    {name:'Sign and verify the new snapshot',conclusion:'skipped'}]};
  const check={run:{...run,run_attempt:1},source,jobs:[jobs[0],sign],artifacts:[{name:'official-plugins',expired:false}]};
  checkFailedBaseline(check);
  for (const override of [{source:current},{run:{...check.run,run_attempt:2}},
    {jobs:[sign]},{jobs:[...check.jobs,...jobs.slice(2)]},{jobs:[jobs[0],{...sign,steps:[]}]},
    {jobs:[jobs[0],{...sign,steps:[sign.steps[0],{...sign.steps[1],conclusion:'failure'}]}]},
    {artifacts:[...check.artifacts,{name:'signed-v3'}]},{artifacts:[{name:'official-plugins',expired:true}]}])
    assert.throws(()=>checkFailedBaseline({...check,...override}),/before signing/);
});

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

test('unsigned recovery checks only the pending namespace and rejects unlisted partial state',()=>{
  const {options,before}=fixture();
  const plan={...options,previous:before};
  const fixed={tag_name:catalogTag,assets:[{name:headName,digest:'sha256:'+sha256(encode(before.snapshot.head))}]};
  const calls=[];
  const read=(path,refs=[],releases=[])=>{
    calls.push(path);
    if (path.startsWith('git/matching-refs/tags/'))
      return refs.filter(tag=>tag.startsWith(path.split('/').at(-1))).map(tag=>({ref:'refs/tags/'+tag}));
    assert.ok(path.startsWith('releases/tags/'));
    const tag_name=path.split('/').at(-1);
    if (tag_name===catalogTag) return fixed;
    if (tag_name===snapshotTag(2) || releases.includes(tag_name)) return {tag_name};
    throw Object.assign(Error('not found'),{stderr:'gh: Not Found (HTTP 404)'});
  };
  verifyRestartState(plan,read);
  assert.ok(calls.length<20);
  assert.ok(calls.every(path=>!path.includes(before.pins.demo.release)));
  for (const conflict of [snapshotTag(3),'catalog-v3-3-9999',options.pins.demo.release])
    assert.throws(()=>verifyRestartState(plan,path=>read(path,[conflict])),/Immutable/);
  for (const conflict of [snapshotTag(3),'catalog-v3-3-5',options.pins.demo.release])
    assert.throws(()=>verifyRestartState(plan,path=>read(path,[],[conflict])),/Immutable/);
  const prefix='git/matching-refs/tags/catalog-v3-3-';
  for (const damaged of [null,{},[{ref:'refs/tags/mismatch'}]])
    assert.throws(()=>verifyRestartState(plan,path=>path===prefix?damaged:read(path)),/lookup/);
  for (const blocked of [prefix,'releases/tags/'+snapshotTag(3),'releases/tags/'+options.pins.demo.release])
    assert.throws(()=>verifyRestartState(plan,path=>{
      if (path===blocked) throw Object.assign(Error('rate limit'),{stderr:'gh: (HTTP 403)'});
      return read(path);
    }),/rate limit/);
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
