import { execFileSync } from 'node:child_process';
import { appendFile, mkdir, readFile, copyFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { limits, libraryName, objectName, snapshotRefs, verifyCatalog } from '../sdk/plugin-catalog-v3.mjs';
import { candidatePath, fingerprint, loadPlan, lockPath, packageDigest, verifyHistoryLock, repository, versionPath } from './catalog-release.mjs';
import { catalogTag, readJson, snapshotTag } from './descriptors.mjs';
import { predecessorPath, previousRelease } from './published-baseline.mjs';
import { recoveryRequest } from './recovery-request.mjs';
import { batchLimit, planReleases, sha256 } from './release-plan.mjs';
import { encode, headName, stage } from './sign-catalog.mjs';

const keyPath = 'registry/catalog-key.json';
const previousFile = 'dist/previous-snapshot.json';
const sourceFiles = [lockPath,versionPath,keyPath,predecessorPath,'registry/catalog-history.json'];
const gitCommand = (...args) => execFileSync('git',args,{encoding:'utf8'}).trim();
const gh = (...args) => execFileSync('gh',['api',...args],{encoding:'utf8',stdio:'pipe',maxBuffer:16*1024*1024});
const endpoint = path => 'repos/'+repository+'/'+path;
const api = path => JSON.parse(gh(endpoint(path)));

export function checkSource({request,lock,run,current,git=gitCommand}) {
  const source = run.head_sha;
  if (String(run.id)!==request.run || run.path!=='.github/workflows/plugins.yml' ||
      run.repository?.full_name!==repository || run.head_repository?.full_name!==repository ||
      run.head_branch!=='main' || run.event!=='push' || !/^[a-f0-9]{40}$/.test(source) ||
      run.status!=='completed' || !['failure','cancelled','timed_out','success'].includes(run.conclusion) ||
      request.sequence!==lock.sequence)
    throw Error('Unexpected source run, branch or release sequence');
  git('merge-base','--is-ancestor',source,current);
  // Same content at the endpoints is insufficient if a newer lock was
  // published in the interim and then reverted.
  if (git('log','-1','--format=%H',source+'..'+current,'--',...sourceFiles))
    throw Error('Release inputs changed after the original run');
  git('diff','--exit-code','--quiet',source,current,'--',...sourceFiles);
  if (request.restart) {
    if (run.conclusion==='success') throw Error('Cannot restart a completed release');
    checkReleaseCommit(git,source,lock);
    git('diff','--exit-code','--quiet',source,current,'--','.',':(exclude)docs/**',
      ':(exclude)README.md',':(exclude)README.zh-CN.md');
  }
  return source;
}

function checkReleaseCommit(git,source,lock) {
  // An ordinary push with an unchanged lock never grants signing authority.
  if (git('log','-1','--format=%H',source,'--',lockPath)!==source)
    throw Error('The source commit did not request a release');
  if (lock.sequence>1 && fingerprint(JSON.parse(git('show',source+'^:'+lockPath)))!==lock.predecessor)
    throw Error('The source commit did not advance the reviewed predecessor');
}

export function attestedGroups(jobs) {
  const succeeded = job => job.status==='completed' && job.conclusion==='success';
  const group = /^attest(?: \((\d+)\))?$/;
  const indices = jobs.filter(job=>group.test(job.name)).map(job=>{
    if (!succeeded(job)) throw Error('Original provenance checks did not succeed');
    return Number(job.name.match(group)[1] ?? 0);
  }).sort((a,b)=>a-b);
  if (!indices.length || indices.some((n,i)=>n!==i) ||
      !['build','sign'].every(name=>jobs.some(job=>job.name===name && succeeded(job))))
    throw Error('Original build, signature or provenance checks are incomplete');
  return indices.length;
}

// Never rebuild a partly published sequence. An empty release also counts
// as a change. A failed lookup must not be interpreted as an empty registry.
export function checkRestart({lock,plugins,pins,history=[],previous,tags,fixed}) {
  verifyHistoryLock(lock,history);
  const prior = previous?.plugins ?? [];
  const batches = planReleases(plugins,pins,prior,{history,sequence:lock.sequence});
  const historical = new Set(Object.values(previous?.pins ?? pins).map(pin=>pin.release));
  if (tags.some(tag=>tag===snapshotTag(lock.sequence) || tag.startsWith('catalog-v3-'+lock.sequence+'-') ||
      (batches.has(tag) && !historical.has(tag))))
    throw Error('Immutable release state already exists. Resume the signed run instead.');
  if (!previous) {
    if (lock.sequence!==1 || tags.includes(catalogTag) || fixed) throw Error('Unexpected bootstrap state');
    return;
  }
  if (!tags.includes(catalogTag) || !tags.includes(snapshotTag(lock.sequence-1)) ||
      fixed?.tag_name!==catalogTag || fixed.draft || fixed.prerelease || fixed.assets?.length!==1 ||
      fixed.assets[0].name!==headName || fixed.assets[0].digest!=='sha256:'+sha256(encode(previous.snapshot.head)))
    throw Error('The live catalog is not the authenticated predecessor');
}

// Probe only the namespace this signer could have used. Matching refs catch
// even unexpected shard numbers and empty, orphaned tags. The named release
// lookups also catch published assets whose Git tag has since been removed.
export function verifyRestartState(plan,read=api) {
  const {lock,pins,previous} = plan;
  const prefix = 'catalog-v3-'+lock.sequence+'-';
  const prior = new Set(Object.values(previous?.pins ?? pins).map(pin=>pin.release));
  const tags = [];
  function refs(name) {
    const rows = read('git/matching-refs/tags/'+name);
    if (!Array.isArray(rows) || rows.some(row=>!row?.ref?.startsWith('refs/tags/'+name)))
      throw Error('Incomplete tag lookup: '+name);
    return rows.map(row=>row.ref.slice('refs/tags/'.length));
  }
  function release(name,optional=false) {
    let data;
    try { data = read('releases/tags/'+name); }
    catch (error) {
      if (optional && /\(HTTP 404\)/.test(String(error.stderr))) return;
      throw error;
    }
    if (data?.tag_name!==name || data.draft || data.prerelease) throw Error('Unexpected release: '+name);
    tags.push(name);
    return data;
  }
  const fixed = release(catalogTag,!previous);
  if (previous) release(snapshotTag(lock.sequence-1));
  const unpublished = new Set([snapshotTag(lock.sequence)]);
  if (!previous) unpublished.add(catalogTag);
  for (const {release:tag} of Object.values(pins)) if (!prior.has(tag)) unpublished.add(tag);
  tags.push(...refs(prefix));
  for (const name of unpublished) {
    if (refs(name).includes(name)) tags.push(name);
    if (name!==catalogTag) release(name,true);
  }
  // The V3 builder splits newly uploaded objects at 800 per release.
  for (let n=0;n<Math.ceil(limits.objects/batchLimit);n++) release(prefix+n,true);
  checkRestart({...plan,tags,fixed});
}

async function authorize(request,plan) {
  const current = process.env.GITHUB_SHA;
  if (api('commits/main').sha!==current) throw Error('A newer commit is on main');
  const runPath = 'actions/runs/'+request.run;
  const source = checkSource({request,lock:plan.lock,run:api(runPath),current});
  if (process.env.DEVKIT_BASELINE_FILE) throw Error('Recovery requires the live predecessor');
  const previous = plan.lock.sequence>1 ? await previousRelease(plan.lock) : null;
  let groups = 0;
  if (request.restart) {
    verifyRestartState({...plan,previous});
  } else {
    const pages = JSON.parse(gh('--paginate','--slurp',endpoint(runPath+'/jobs?filter=latest&per_page=100')));
    groups = attestedGroups(pages.flatMap(page=>page.jobs));
  }
  if (previous) await writeFile(previousFile,encode(previous.snapshot),{flag:'wx'});
  await appendFile(process.env.GITHUB_OUTPUT,'release_commit='+source+'\nattested_groups='+groups+'\n');
}

export function verifiedFiles({lock,plugins,pins,history=[],previous,originalPrevious,snapshot,library,publicKey,groups}) {
  if ((previous?.head.sequence ?? 0)!==lock.sequence-1 || snapshot?.head.sequence!==lock.sequence ||
      library?.type!=='library' || !encode(originalPrevious?.head ?? null).equals(encode(previous?.head ?? null)))
    throw Error('Wrong original signed sequence or predecessor');
  if (originalPrevious) verifyCatalog(originalPrevious,publicKey);
  verifyHistoryLock(lock,history);
  const prior = previous ? verifyCatalog(previous,publicKey).plugins : [];
  planReleases(plugins,pins,prior,{history,sequence:lock.sequence});
  for (const input of [snapshot,library])
    if (packageDigest(verifyCatalog(input,publicKey).plugins)!==lock.candidateSha256)
      throw Error('Original signatures do not cover the release candidate');
  const files = new Map([[headName,sha256(encode(snapshot.head))],[libraryName,sha256(encode(library))]]);
  const retained = new Map(previous ? snapshotRefs(previous).map(ref=>[ref.sha256,ref.release]) : []);
  for (const ref of snapshotRefs(snapshot)) {
    if (ref.release.startsWith('catalog-v3-'+lock.sequence+'-')) files.set(objectName(ref),ref.sha256);
    else if (retained.get(ref.sha256)!==ref.release) throw Error('Unknown historical catalog object');
  }
  const before = new Map(prior.map(p=>[p.id,p.sha256]));
  if (previous) for (const item of plugins)
    if (item.sha256!==before.get(item.id)) files.set(item.filename,item.sha256);
  if (groups!==Math.ceil(files.size/400)) throw Error('Incomplete original provenance groups');
  return files;
}

async function compareBuild(plan,official) {
  if (!(await readFile(candidatePath)).equals(await readFile(official+'catalog-candidate.json')))
    throw Error('The candidate bytes differ from the original build');
  for (const item of plan.plugins)
    if (sha256(await readFile(official+item.filename))!==item.sha256 ||
        sha256(await readFile('dist/'+item.filename))!==item.sha256)
      throw Error('Original or rebuilt package mismatch: '+item.filename);
}

async function restore(plan) {
  const signed = '.original/signed/';
  await compareBuild(plan,'.original/official/');
  const files = verifiedFiles({...plan,publicKey:(await readJson(keyPath)).publicKey,
    previous:plan.lock.sequence>1 ? await readJson(previousFile) : null,
    originalPrevious:plan.lock.sequence>1 ? await readJson(signed+'previous-snapshot.json') : null,
    snapshot:await readJson(signed+'signed-snapshot.json'),library:await readJson(signed+'release/'+libraryName),
    groups:Number(process.env.ATTESTED_GROUPS)});
  await mkdir(stage);
  for (const [name,digest] of files) {
    const file = signed+'release/'+name;
    if (sha256(await readFile(file))!==digest) throw Error('Original signed file mismatch: '+name);
    await copyFile(file,stage+'/'+name);
  }
  await copyFile(signed+'signed-snapshot.json','dist/signed-snapshot.json');
}

// A reader repair can be reviewed in the direct child of an unsigned
// release. Never reuse this path once signing has started or a release exists.
export function checkFailedBaseline({run,jobs,artifacts,source}) {
  const sign=jobs.find(j=>j.name==='sign');
  const step=name=>sign?.steps?.find(s=>s.name===name)?.conclusion;
  if (run.head_sha!==source || run.conclusion!=='failure' || run.run_attempt!==1 ||
      !jobs.some(j=>j.name==='build' && j.conclusion==='success') || sign?.conclusion!=='failure' ||
      step('Check main and authenticate the previous V3 snapshot')!=='failure' ||
      step('Sign and verify the new snapshot')!=='skipped' ||
      jobs.some(j=>/^(attest|publish)/.test(j.name) && j.conclusion!=='skipped') ||
      artifacts.length!==1 || artifacts[0].name!=='official-plugins' || artifacts[0].expired)
    throw Error('Expected an original build that stopped before signing');
}

async function checkRetry(plan) {
  const {RETRY_RUN:id,BEFORE:source,GITHUB_SHA:current}=process.env;
  if (process.env.GITHUB_ACTIONS!=='true' || process.env.GITHUB_EVENT_NAME!=='push' || process.env.GITHUB_REF!=='refs/heads/main' ||
      process.env.GITHUB_REPOSITORY!==repository || process.env.DEVKIT_BASELINE_FILE ||
      !/^[1-9]\d*$/.test(id) || !/^[a-f0-9]{40}$/.test(current) || api('commits/main').sha!==current ||
      gitCommand('show','-s','--format=%P',current)!==source ||
      gitCommand('show','-s','--format=%(trailers:key=Retry-Unsigned-Catalog,valueonly)',current)!==plan.lock.sequence+' '+id)
    throw Error('Expected an explicit retry on the current main commit');
  const runPath='actions/runs/'+id;
  const run=api(runPath);
  checkSource({request:{run:id,sequence:plan.lock.sequence},lock:plan.lock,run,current});
  checkFailedBaseline({run,source,jobs:api(runPath+'/jobs?per_page=100').jobs,
    artifacts:api(runPath+'/artifacts?per_page=100').artifacts});
  checkReleaseCommit(gitCommand,source,plan.lock);
  gitCommand('diff','--exit-code','--quiet',source,current,'--','.',':(exclude)docs/**',':(exclude)tests/**',
    ':(exclude)scripts/published-baseline.mjs',':(exclude)scripts/publish.mjs',
    ':(exclude)scripts/catalog-release.mjs',':(exclude)scripts/recover-release.mjs',
    ':(exclude).github/workflows/plugins.yml');
  const previous=await previousRelease(plan.lock);
  verifyRestartState({...plan,previous});
  const dir=await mkdtemp(join(tmpdir(),'original-plugins-'));
  try {
    execFileSync('gh',['run','download',id,'--repo',repository,'--name','official-plugins','--dir',dir]);
    await compareBuild(plan,dir+'/');
  } finally { await rm(dir,{recursive:true,force:true}); }
  console.log('Verified unsigned source run',id,'and all original packages',plan.plugins.length);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const request = recoveryRequest(process.env,repository);
  const plan = await loadPlan();
  if (process.argv[2]==='--check-retry' && !request) await checkRetry(plan);
  else if (!request || request.sequence!==plan.lock.sequence) throw Error('Recovery was not requested for this lock');
  else if (process.argv[2]==='--authorize') await authorize(request,plan);
  else if (process.argv[2]==='--restore' && !request.restart) await restore(plan);
  else throw Error('Invalid recovery command');
}
