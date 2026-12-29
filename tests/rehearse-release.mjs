// Explicitly run after a full locked build. No remote API, release credentials,
// production signatures or edits to the repository are needed.
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import JSZip from 'jszip';
import { buildSnapshot, libraryName, objectName, snapshotRefs, verifyCatalog } from '../sdk/plugin-catalog-v3.mjs';
import { catalogTag, packageUrl, readJson, root, snapshotTag } from '../scripts/descriptors.mjs';
import { candidatePath, lockPath, versionPath, fingerprint, packageDigest,
  releaseLock, releaseScope, repository, validatePlan } from '../scripts/catalog-release.mjs';
import { encode, headName, signedRelease, stage } from '../scripts/sign-catalog.mjs';
import { prepareVersions,sha256 } from '../scripts/release-plan.mjs';
import { publish,readSnapshot } from '../scripts/publish.mjs';
import { releaseRepository } from './fixtures/release-repository.mjs';

const load = file => readFileSync(join(root,file));
const digest = file => sha256(load(file));

test('the preparation CLI completes in a scratch checkout and leaves the live locks untouched', async t=>{
  const registryState = () => [digest(versionPath),existsSync(join(root,lockPath)) ? digest(lockPath) : null];
  const before = registryState();
  const cwd = await mkdtemp(join(tmpdir(),'devkit-catalog-prepare-'));
  t.after(async()=>{
    await rm(cwd,{recursive:true,force:true,maxRetries:3});
    assert.deepEqual(registryState(),before);
  });
  // Only dependencies, source plugins and built archives are shared read-only.
  // Both registry files and every generated document live in this checkout.
  for (const name of ['scripts','sdk','registry','README.md','README.zh-CN.md'])
    await cp(join(root,name),join(cwd,name),{recursive:true});
  await mkdir(join(cwd,'docs'));
  for (const dir of ['node_modules','plugins','dist'])
    await symlink(join(root,dir),join(cwd,dir),'junction');
  const lockFile = join(cwd,lockPath);
  const prior = existsSync(lockFile) ? await readJson(lockFile) : null;
  const bootstrap = !prior || prior.sequence===1;
  if (bootstrap) await rm(lockFile,{force:true});
  const run = (...args)=>execFileSync(process.execPath,['scripts/catalog-release.mjs',...args],{
    cwd,encoding:'utf8',timeout:180000,maxBuffer:8*1024*1024,windowsHide:true,
    env:{PATH:process.env.PATH,...(process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{})}
  });
  run('--prepare');
  const prepared = await readJson(lockFile);
  const pins = await readJson(join(cwd,versionPath)), candidate = await readJson(join(cwd,candidatePath));
  assert.deepEqual(prepared,bootstrap ? releaseLock(null,pins,candidate.plugins) : prior);
  run('--check');
  assert.equal(sha256(readFileSync(join(cwd,versionPath))),before[0]);
  if (bootstrap) assert.equal(prepared.sequence,1);
  t.diagnostic('Prepared and verified isolated sequence '+prepared.sequence);
});

test('V3 locked build, publication, interrupted update and same-content repair',async t=>{
  const inputs = [candidatePath,versionPath,'registry/catalog-key.json'];
  const before = inputs.map(digest);
  t.after(()=>assert.deepEqual(inputs.map(digest),before));
  const production = (await readJson('registry/catalog-key.json')).publicKey;
  const keys = generateKeyPairSync('ed25519');
  const files = new Map();
  const read = file=>files.get(file)??load(file);
  const repo = releaseRepository(read);
  const versions = await readJson(versionPath);
  const candidate = await readJson(candidatePath);
  const plugins = candidate.plugins;
  assert.ok(plugins.length>0);
  assert.equal(plugins.length,Object.keys(versions).length);
  const locked = await readJson(lockPath).catch(error=>{
    if (error.code!=='ENOENT') throw error;
    return null;
  });
  const lock = locked ?? releaseLock(null,versions,plugins);
  validatePlan(lock,versions,candidate);
  if (lock.sequence===1) {
    assert.ok(releaseScope({event:'push',repositoryName:repository,ref:'refs/heads/main',
      previous:null,next:lock,versionsChanged:false}));
  }
  for (const p of plugins) {
    const bytes = load('dist/'+p.filename);
    assert.equal(sha256(bytes),p.sha256);
    repo.add(versions[p.id].release,p.filename,bytes);
  }
  // Later releases start from a fully verified in-memory predecessor, without
  // pinning this test to a fixed package count or contacting a remote host.
  let previous=null;
  if (lock.sequence>1) {
    previous=buildSnapshot(plugins,keys.privateKey,lock.sequence-1);
    repo.add(catalogTag,headName,encode(previous.head));
    for (const ref of snapshotRefs(previous)) repo.add(ref.release,objectName(ref),encode(previous.objects[ref.sha256]));
  }

  const options = {gh:repo.gh,commit:repo.commit,load:read,get:repo.get,publicKey:keys.publicKey};
  function plan(plugins,pins,lock) {
    const config = {plugins,pins,lock,previous};
    const {snapshot,library} = signedRelease({...config,...keys});
    assert.throws(()=>verifyCatalog(snapshot,production),/签名/);
    assert.deepEqual(verifyCatalog(library,keys.publicKey).plugins.map(p=>p.id).sort(),plugins.map(p=>p.id).sort());
    files.set(stage+'/'+headName,encode(snapshot.head));
    files.set(stage+'/'+libraryName,encode(library));
    for (const ref of snapshotRefs(snapshot)) {
      if (ref.release.startsWith('catalog-v3-'+lock.sequence+'-'))
        files.set(stage+'/'+objectName(ref),encode(snapshot.objects[ref.sha256]));
    }
    return {...options,...config,snapshot,library};
  }
  async function deliver(config) {
    repo.writes.length=0;
    await publish(config);
    const {snapshot,library}=config;
    const writes=repo.writes.slice();
    const row = snapshotTag(snapshot.head.sequence);
    assert.deepEqual(repo.download(row,libraryName),encode(library));
    assert.deepEqual(repo.download(row,headName),encode(snapshot.head));
    const live=await readSnapshot('https://github.com/suyh1/DevKit-Plugins/releases/download/'+catalogTag+'/'+headName,
      keys.publicKey,repo.get);
    assert.deepEqual(live.head,snapshot.head);
    assert.equal(packageDigest(verifyCatalog(live,keys.publicKey).plugins),config.lock.candidateSha256);
    repo.writes.length=0;
    await publish(config);
    assert.deepEqual(repo.writes,[]);
    previous=snapshot;
    t.diagnostic(JSON.stringify({sequence:snapshot.head.sequence,packages:config.plugins.length,
      objects:snapshotRefs(snapshot).length,headBytes:encode(snapshot.head).length,
      offlineBytes:encode(library).length,changes:writes.length,retryWrites:0}));
    return writes;
  }
  const first=plan(plugins,versions,lock);
  const firstWrites=await deliver(first);
  assert.ok(firstWrites.every(([,name])=>!name.startsWith('plugins-')));
  const item=plugins.find(p=>p.kind==='tool' && p.platforms[0]==='all');
  const archive=await JSZip.loadAsync(load('dist/'+item.filename),{checkCRC32:true});
  const manifest=JSON.parse(await archive.file('plugin.json').async('string'));
  const parts=item.version.split('.').map(Number);
  parts[2]++;
  const version=parts.join('.');
  archive.file('plugin.json',JSON.stringify({...manifest,version}),{date:new Date('2000-01-01T00:00:00Z')});
  const bytes=await archive.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
  const filename=item.id+'-'+version+'.devkit-plugin';
  const updated={...item,version,filename,size:bytes.length,sha256:sha256(bytes)};
  const changes=plugins.map(p=>p.id===item.id?updated:p);
  const {pins,batches}=prepareVersions(versions,changes);
  assert.equal(batches.length,1);
  updated.url=packageUrl(batches[0],filename);
  for (const folder of ['dist',stage]) files.set(folder+'/'+filename,bytes);
  const nextLock=releaseLock(lock,pins,changes);
  assert.equal(nextLock.predecessor,fingerprint(lock));
  const update=plan(changes,pins,nextLock);
  if (snapshotRefs(previous).length>2)
    assert.ok(snapshotRefs(update.snapshot).some(ref=>!ref.release.startsWith('catalog-v3-'+nextLock.sequence+'-')));
  await assert.rejects(publish({...update,gh(command,action,name,...args) {
    if (command==='release' && action==='upload' && name===batches[0]) throw Error('Interrupted upload');
    return repo.gh(command,action,name,...args);
  }}),/Interrupted upload/);
  assert.deepEqual(repo.download(catalogTag,headName),encode(previous.head));
  const delta=await deliver(update);
  assert.deepEqual(delta.filter(([,name])=>name.startsWith('plugins-')),[['upload',batches[0]]]);
  const repair=plan(changes,pins,releaseLock(nextLock,pins,changes));
  assert.deepEqual(repair.snapshot.head.root,previous.head.root);
  const repairWrites=await deliver(repair);
  assert.ok(repairWrites.every(([,name])=>[catalogTag,snapshotTag(repair.lock.sequence)].includes(name)));
  await assert.rejects(publish(first),/Conflicting/);
});
