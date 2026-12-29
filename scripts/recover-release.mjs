import { execFileSync } from 'node:child_process';
import { appendFile, mkdir, readFile, copyFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { libraryName, objectName, snapshotRefs, verifyCatalog } from '../sdk/plugin-catalog-v3.mjs';
import { candidatePath, fingerprint, loadPlan, lockPath, packageDigest, verifyHistoryLock, repository, versionPath } from './catalog-release.mjs';
import { catalogTag, readJson, snapshotTag } from './descriptors.mjs';
import { predecessorPath, previousRelease } from './published-baseline.mjs';
import { recoveryRequest } from './recovery-request.mjs';
import { planReleases, sha256 } from './release-plan.mjs';
import { encode, headName, stage } from './sign-catalog.mjs';

const keyPath = 'registry/catalog-key.json';
const previousFile = 'dist/previous-snapshot.json';
const sourceFiles = [lockPath,versionPath,keyPath,predecessorPath,'registry/catalog-history.json'];
const gitCommand = (...args) => execFileSync('git',args,{encoding:'utf8'}).trim();
const gh = (...args) => execFileSync('gh',['api',...args],{encoding:'utf8',maxBuffer:16*1024*1024});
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
    // An ordinary push with an unchanged lock never grants signing authority.
    if (git('log','-1','--format=%H',source,'--',lockPath)!==source)
      throw Error('The source commit did not request a release');
    if (lock.sequence>1 && fingerprint(JSON.parse(git('show',source+'^:'+lockPath)))!==lock.predecessor)
      throw Error('The source commit did not advance the reviewed predecessor');
    git('diff','--exit-code','--quiet',source,current,'--','.',':(exclude)docs/**',
      ':(exclude)README.md',':(exclude)README.zh-CN.md');
  }
  return source;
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

async function authorize(request,plan) {
  const current = process.env.GITHUB_SHA;
  if (api('commits/main').sha!==current) throw Error('A newer commit is on main');
  const runPath = 'actions/runs/'+request.run;
  const source = checkSource({request,lock:plan.lock,run:api(runPath),current});
  if (process.env.DEVKIT_BASELINE_FILE) throw Error('Recovery requires the live predecessor');
  const previous = plan.lock.sequence>1 ? await previousRelease(plan.lock) : null;
  let groups = 0;
  if (request.restart) {
    const tags = gh('--paginate',endpoint('releases?per_page=100'),'--jq','.[].tag_name').trim().split(/\r?\n/);
    checkRestart({...plan,previous,tags,fixed:previous && api('releases/tags/'+catalogTag)});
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

async function restore(plan) {
  const official = '.original/official/', signed = '.original/signed/';
  if (!(await readFile(candidatePath)).equals(await readFile(official+'catalog-candidate.json')))
    throw Error('The candidate bytes differ from the original build');
  for (const item of plan.plugins)
    if (sha256(await readFile(official+item.filename))!==item.sha256 ||
        sha256(await readFile('dist/'+item.filename))!==item.sha256)
      throw Error('Original or rebuilt package mismatch: '+item.filename);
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

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const request = recoveryRequest(process.env,repository);
  const plan = await loadPlan();
  if (!request || request.sequence!==plan.lock.sequence) throw Error('Recovery was not requested for this lock');
  if (process.argv[2]==='--authorize') await authorize(request,plan);
  else if (process.argv[2]==='--restore' && !request.restart) await restore(plan);
  else throw Error('Invalid recovery command');
}

