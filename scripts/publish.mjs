import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import {
  catalogUrl, fetchSnapshot, limits, libraryName, objectName, objectUrl, snapshotRefs,
  verifyCatalog, verifyHead,
} from '../sdk/plugin-catalog-v3.mjs';
import { batchNotes, releaseNotes } from './downloads.mjs';
import { catalogTag, snapshotTag, readJson, libraryUrl } from './descriptors.mjs';
import { loadPlan, packageDigest, verifyHistoryLock, repository, validatePlan } from './catalog-release.mjs';
import { encode, headName, officialPush, stage } from './sign-catalog.mjs';
import { missingAssets, planReleases, sha256 } from './release-plan.mjs';

const checksum = bytes => 'sha256:' + sha256(bytes);
const title = 'Plugin downloads by category / 官方插件分类下载';
const archiveUrl = sequence => libraryUrl(sequence).replace(libraryName,headName);

async function download(url, max) {
  const res = await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(60000)});
  if (!res.ok || Number(res.headers.get('content-length')) > max)
    throw Error('Cannot read release asset: ' + url + ' (' + res.status + ')');
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    if ((size += chunk.length) > max) throw Error('Oversized release asset: ' + url);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks,size);
}

export async function readSnapshot(url, publicKey, get = download) {
  const head = JSON.parse(await get(url,limits.head));
  return fetchSnapshot(head, publicKey, ref=>get(objectUrl(ref),ref.size));
}

function releaseAPI(gh,commit) {
  const api = endpoint => JSON.parse(gh('api','repos/'+repository+'/'+endpoint));
  function current() {
    if (api('commits/main').sha !== commit) throw Error('A newer commit is on main');
  }
  function release(tag) {
    try {
      const info = api('releases/tags/'+tag);
      if (info.draft || info.prerelease || info.tag_name !== tag) throw Error('Unexpected release: '+tag);
      const assets = JSON.parse(gh('api','--paginate','--slurp',
        'repos/'+repository+'/releases/'+info.id+'/assets?per_page=100')).flat();
      return {...info,assets};
    } catch (error) {
      if (!/HTTP 404/.test(String(error.stderr))) throw error;
    }
  }
  function mutate(...args) {
    current();
    gh('release', ...args);
  }
  function fixed(publicKey) {
    const data = release(catalogTag);
    if (data?.assets.some(a=>a.name!==headName) || data?.assets.length>1)
      throw Error('Unexpected asset at fixed catalog endpoint');
    const asset = data?.assets[0];
    if (!asset) return {data};
    const bytes = gh('api','repos/'+repository+'/releases/assets/'+asset.id,
      '-H','Accept: application/octet-stream');
    if (bytes.length > limits.head || checksum(bytes) !== asset.digest) throw Error('Catalog head digest mismatch');
    return {data,asset,head:verifyHead(JSON.parse(bytes),publicKey)};
  }
  return { current, release, mutate, fixed };
}

function groupFiles(snapshot, library) {
  const groups = new Map();
  for (const ref of snapshotRefs(snapshot)) {
    if (!groups.has(ref.release)) groups.set(ref.release,[]);
    groups.get(ref.release).push({filename:objectName(ref),sha256:ref.sha256});
  }
  groups.set(snapshotTag(snapshot.head.sequence), [
    {filename:headName,sha256:sha256(encode(snapshot.head))},
    {filename:libraryName,sha256:sha256(encode(library))},
  ]);
  return groups;
}

function missingObjects(tag,items,assets,historical) {
  const known = new Map(items.map(i=>[i.filename,i.sha256]));
  for (const asset of assets) {
    if (!known.has(asset.name) && historical) continue;
    if (asset.digest !== 'sha256:'+known.get(asset.name)) throw Error('Unexpected catalog object in '+tag);
    known.delete(asset.name);
  }
  if (historical && known.size) throw Error('Missing historical catalog objects: '+tag);
  return items.filter(item=>known.has(item.filename));
}

function verifyBytes(item,bytes,packages) {
  if (packages && (!bytes?.length || item.size !== bytes.length)) throw Error('Package size mismatch: '+item.filename);
  if (!(bytes instanceof Uint8Array) || sha256(bytes) !== item.sha256) throw Error('Checksum mismatch: '+item.filename);
}

async function verifyFiles(load, folder, items, packages = false) {
  for (const item of items) verifyBytes(item,await load(folder+'/'+item.filename),packages);
}

async function confirmPublic(snapshot, library, publicKey, get, current, changes) {
  const url = current ? catalogUrl : archiveUrl(snapshot.head.sequence);
  const fresh = await readSnapshot(url,publicKey,get);
  if (checksum(encode(fresh.head)) !== checksum(encode(snapshot.head)))
    throw Error('Published head is not the expected sequence and digest');
  const offline = await get(libraryUrl(snapshot.head.sequence),limits.total);
  if (checksum(offline)!==checksum(encode(library))) throw Error('Published offline signatures differ');
  verifyCatalog(JSON.parse(offline),publicKey);
  // The build inspected each manifest and payload. Require the exact locked
  // bytes at the signed public URL, including uploads completed on a prior run.
  for (let i=0;i<changes.length;i+=4) {
    const results = await Promise.allSettled(changes.slice(i,i+4).map(async item=>{
      verifyBytes(item,await get(item.url,item.size),true);
    }));
    const failed = results.find(result=>result.status==='rejected');
    if (failed) throw failed.reason;
  }
}

// Nothing is uploaded until the complete release plan, historical references,
// signatures and local packages have passed verification. Never sign on retry
// using a different predecessor, and never restore a lower sequence.
export async function publish({ gh,commit,releaseCommit=commit,plugins,pins,lock,history=[],snapshot,library,previous,publicKey,
  load=readFile,get=retryDownload }) {
  validatePlan(lock,pins,{schema:3,type:'candidate',plugins});
  const repo = releaseAPI(gh,commit);
  repo.current();
  if (snapshot?.head?.sequence !== lock.sequence || library?.type !== 'library' ||
      (previous?.head?.sequence ?? 0) !== lock.sequence-1) throw Error('Unexpected catalog sequence');
  for (const input of [snapshot,library]) {
    if (packageDigest(verifyCatalog(input,publicKey).plugins)!==lock.candidateSha256)
      throw Error('Signed packages do not match the release lock');
  }
  verifyHistoryLock(lock,history);
  const prior = previous ? verifyCatalog(previous,publicKey).plugins : [];
  // Sequence one is the reviewed bootstrap of already released packages.
  const byId = new Map(prior.map(item=>[item.id,item]));
  const changes = previous ? plugins.filter(item=>{
    const old = byId.get(item.id);
    return !old || old.version!==item.version || old.sha256!==item.sha256 || old.url!==item.url;
  }) : [];
  const notes = releaseNotes(plugins,lock.sequence,releaseCommit);
  const oldTags = new Set(prior.map(item=>new URL(item.url).pathname.split('/').at(-2)));
  const previousRefs = new Map(previous ? snapshotRefs(previous).map(ref=>[ref.sha256,ref.release]) : []);
  const currentPrefix = 'catalog-v3-'+lock.sequence+'-';
  for (const ref of snapshotRefs(snapshot))
    if (!ref.release.startsWith(currentPrefix) && previousRefs.get(ref.sha256) !== ref.release)
      throw Error('Unrecognized historical catalog reference');
  const before = repo.fixed(publicKey);
  const desired = checksum(encode(snapshot.head));
  const published = before.asset?.digest === desired;
  if (!published && before.head && (!previous || before.asset.digest!==checksum(encode(previous.head))))
    throw Error('Conflicting published sequence or predecessor');
  if (previous && !before.data) throw Error('Missing fixed V3 release');
  const pending = [];
  for (const [tag,items] of planReleases(plugins,pins,prior,{history,sequence:lock.sequence})) {
    const existing = repo.release(tag);
    const historical = !previous || oldTags.has(tag);
    const missing = missingAssets(tag,items,existing?.assets ?? [],{historical});
    await verifyFiles(load,'dist',items,true);
    if (missing.length) {
      await verifyFiles(load,stage,missing,true);
      pending.push({tag,items,missing,existing,packages:true});
    }
  }
  const archive = snapshotTag(lock.sequence);
  for (const [tag,items] of groupFiles(snapshot,library)) {
    const existing = repo.release(tag);
    const historical = tag!==archive && !tag.startsWith(currentPrefix);
    if (!historical) await verifyFiles(load,stage,items);
    const missing = missingObjects(tag,items,existing?.assets ?? [],historical);
    if (missing.length) pending.push({tag,items,missing,existing});
    if (previous && !before.head && tag===archive && missing.length)
      throw Error('Missing fixed head without a completed immutable replacement');
  }

  for (const {tag,items,missing,existing,packages} of pending) {
    const label = packages ? items.length+' plugin packages / '+items.length+' 个插件包' : tag;
    // Create the release first. If an upload fails, the next run can safely
    // resume only the missing members of this exact immutable set.
    if (!existing) repo.mutate('create',tag,'--latest=false','--target',releaseCommit,
      '--title',label,'--notes',packages ? batchNotes(items,lock.sequence,releaseCommit) : 'DevKit · V3');
    for (let i=0;i<missing.length;i+=100)
      repo.mutate('upload',tag,...missing.slice(i,i+100).map(item=>stage+'/'+item.filename));
    const uploaded = repo.release(tag)?.assets ?? [];
    const left = packages ? missingAssets(tag,items,uploaded) : missingObjects(tag,items,uploaded,false);
    if (left.length) throw Error('Incomplete upload: '+tag);
  }

  await confirmPublic(snapshot,library,publicKey,get,false,changes);
  const now = repo.fixed(publicKey);
  if (now.asset?.id!==before.asset?.id || now.data?.id!==before.data?.id)
    throw Error('Catalog changed during publication');
  const headFile = stage+'/'+headName;
  if (!published) {
    try {
      if (!now.data) repo.mutate('create',catalogTag,headFile,'--latest','--target',releaseCommit,'--title',title,'--notes',notes);
      else repo.mutate('upload',catalogTag,...(now.asset ? ['--clobber'] : []),headFile);
    } catch (error) {
      // A successful upload can lose its response. A missing head is repaired
      // only by retrying this same signed snapshot, not a lower sequence.
      if (repo.fixed(publicKey).asset?.digest!==desired) throw error;
    }
  }
  const after = repo.fixed(publicKey);
  if (after.asset?.digest!==desired) throw Error('Published catalog head digest mismatch');
  if (after.data.name!==title || after.data.body?.trim()!==notes.trim())
    repo.mutate('edit',catalogTag,'--latest','--title',title,'--notes',notes);
  await confirmPublic(snapshot,library,publicKey,get,true,changes);
  console.log('Verified V3 sequence',lock.sequence,'packages',plugins.length,'root',snapshot.head.root.sha256);
}

async function retryDownload(url,max) {
  for (let attempt=0;;attempt++) {
    try { return await download(url,max); }
    catch (error) {
      if (attempt===3) throw error;
      await pause(1500*2**attempt);
    }
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  officialPush({publication:true});
  const plan = await loadPlan();
  const {publicKey} = await readJson('registry/catalog-key.json');
  if (process.argv[2]==='--baseline') {
    if (plan.lock.sequence>1) {
      const baseline = await readSnapshot(archiveUrl(plan.lock.sequence-1),publicKey,retryDownload);
      const {verifyBaseline,predecessorPath}=await import('./published-baseline.mjs');
      verifyBaseline(await readJson(predecessorPath),baseline,publicKey);
      await writeFile('dist/previous-snapshot.json',encode(baseline),{flag:'wx'});
    }
  } else {
    await publish({...plan,commit:process.env.GITHUB_SHA,releaseCommit:process.env.RELEASE_COMMIT || process.env.GITHUB_SHA,publicKey,
      gh:(...args)=>execFileSync('gh',args,{maxBuffer:16*1024*1024}),
      previous:plan.lock.sequence>1 ? await readJson('dist/previous-snapshot.json') : null,
      snapshot:await readJson('dist/signed-snapshot.json'),library:await readJson(stage+'/'+libraryName)});
  }
}
