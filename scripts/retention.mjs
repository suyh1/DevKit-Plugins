// The collector is independent of normal publication. It never needs a
// signing key. Reachability is by (tag, filename), not by age or hash alone.
import { catalogUrl, fetchInventory, libraryName, limits, objectName, objectUrl, snapshotRefs, verifyCatalog } from '../sdk/plugin-catalog-v3.mjs';
import { catalogTag, libraryUrl, packageUrl, snapshotTag } from './descriptors.mjs';
import { fingerprint, packageDigest, repository, verifyHistoryLock } from './catalog-release.mjs';
import { verifyBaseline } from './published-baseline.mjs';
import { sha256 } from './release-plan.mjs';
import { catalogCapacity, capacityReport } from './catalog-capacity.mjs';

const day = 86400000;
const headName = 'catalog-head.json';
const archivePattern = /^catalog-v3-snapshot-([1-9]\d{0,15})$/;
const shardPattern = /^catalog-v3-([1-9]\d{0,15})-\d{1,4}$/;
const packagePattern = /^plugins-\d{8}-[a-f0-9]{12}$/;
const hashPattern = /^[a-f0-9]{64}$/;
const actor = 'github-actions[bot]';
const positive = n => Number.isSafeInteger(n) && n>0;
const need = (value,message) => { if (!value) throw Error(message); };
const unique = (values) => new Set(values).size === values.length;
const byName = (a,b) => a.name<b.name ? -1 : a.name>b.name ? 1 : 0;
const logical = p=>p.publisher+'/'+p.logicalId;
const pathKey = (tag,name)=>tag+'/'+name;
const validDigest = digest => typeof digest==='string' && /^sha256:[a-f0-9]{64}$/.test(digest);
const assetIdentity = a => ({id:a.id,name:a.name,size:a.size,digest:a.digest,updated:a.updated_at,
  state:a.state,owner:a.uploader?.login});
export function identity(r) {
  return {id:r.id,tag:r.tag_name,commit:r.target_commitish,published:r.published_at,
    updated:r.updated_at,draft:r.draft,prerelease:r.prerelease,immutable:r.immutable,
    owner:r.author?.login,assets:r.assets.map(assetIdentity).sort(byName)};
}
function validatePolicy(p) {
  need(p && positive(p.keepSequences) && p.keepSequences>=30 && positive(p.keepDays) && p.keepDays>=90 &&
    positive(p.withdrawnDays) && p.withdrawnDays>=180 && positive(p.maxOperations) && p.maxOperations<=40 &&
    Array.isArray(p.milestones) && p.milestones.every(positive) && unique(p.milestones) &&
    [1,2].every(n=>p.milestones.includes(n)),'Unsafe retention policy');
}
function publicRelease(r) {
  return r?.draft===false && r.prerelease===false && Number.isFinite(Date.parse(r.published_at));
}
function managed(r,cutoff) {
  return publicRelease(r) && r.immutable===false && r.author?.login===actor &&
    /^[a-f0-9]{40}$/.test(r.target_commitish) && Date.parse(r.published_at)<=cutoff &&
    r.assets.every(a=>a.uploader?.login===actor && a.state==='uploaded' && validDigest(a.digest) &&
      Date.parse(a.updated_at)<=cutoff);
}
function inventory(releases) {
  const tags=new Map(), files=new Map(), ids=new Set(), assets=new Set();
  for (const r of releases) {
    need(positive(r.id) && !ids.has(r.id) && typeof r.tag_name==='string' && !tags.has(r.tag_name) &&
      Array.isArray(r.assets),'Ambiguous release inventory');
    ids.add(r.id);
    tags.set(r.tag_name,r);
    for (const a of r.assets) {
      const key=pathKey(r.tag_name,a.name);
      need(positive(a.id) && !assets.has(a.id) && !files.has(key) &&
        Number.isSafeInteger(a.size) && a.size>=0,'Ambiguous asset inventory: '+key);
      assets.add(a.id);
      files.set(key,a);
    }
  }
  return {tags,files};
}

// Bound resident page data even when the archive has many distinct roots.
// Each signed reference is still checked against its exact public location.
function reader(tags, files, get) {
  const cache=new Map();
  let bytes=0, downloads=0;
  function check(tag,name,hash,size) {
    const a=files.get(pathKey(tag,name));
    need(publicRelease(tags.get(tag)) && a?.state==='uploaded' && validDigest(a.digest) &&
      (!hash || a.digest==='sha256:'+hash) && (!size || a.size===size),
      'Missing or changed asset: '+tag+'/'+name);
    return a;
  }
  async function read(tag,name,url,max,hash) {
    const a=check(tag,name,hash);
    need(a.size>0 && a.size<=max,'Invalid size: '+url);
    if (hash && cache.has(hash)) return cache.get(hash);
    const data=await get(url,max);
    downloads++;
    need(data.length===a.size && 'sha256:'+sha256(data)===a.digest,'Download mismatch: '+url);
    if (hash) {
      while (bytes+data.length>limits.total) {
        const key=cache.keys().next().value;
        bytes-=cache.get(key).length;
        cache.delete(key);
      }
      bytes+=data.length;
      cache.set(hash,data);
    }
    return data;
  }
  return {read,check,downloads:()=>downloads};
}

export async function retentionPlan({releases,policy,lock,history=[],publicKey,commit,get,origin,
  now=Date.now(),checkLive}) {
  validatePolicy(policy);
  verifyHistoryLock(lock,history);
  need(Number.isFinite(now) && /^[a-f0-9]{40}$/.test(commit),'Invalid maintenance context');
  const {tags,files}=inventory(releases);
  const io=reader(tags,files,get);
  const fixed=tags.get(catalogTag);
  need(fixed?.assets.length===1,'Unexpected fixed release');
  const fixedBytes=await io.read(catalogTag,headName,catalogUrl,limits.head);
  const headHash=sha256(fixedBytes);
  const current=lock.sequence;
  const archives=[];
  for (const [tag,r] of tags) {
    const match=tag.match(archivePattern);
    if (match) {
      const sequence=Number(match[1]);
      need(positive(sequence) && sequence<=current && publicRelease(r),'Pending or invalid snapshot: '+tag);
      archives.push({sequence,r});
    } else if (tag.startsWith('catalog-v3-')) {
      const shard=tag.match(shardPattern);
      need(shard && Number(shard[1])<=current && publicRelease(r),'Pending or unknown object release: '+tag);
    }
  }
  archives.sort((a,b)=>b.sequence-a.sequence);
  const required=new Set(policy.milestones);
  for(let i=0;i<Math.min(current,policy.keepSequences);i++) required.add(current-i);
  for(const n of required) need(tags.has(snapshotTag(n)),'Missing protected snapshot: '+n);
  const live=new Set(), rollbacks=new Map(), withdrawn=new Set(), decisions=[];
  const cutoff=now-policy.keepDays*day;
  let nextTime=now, capacity, checks, expiring=0, prior;
  // Use the next still observable publication as a conservative upper
  // bound on the withdrawal date, even across already retired sequences.
  for(const {sequence,r} of archives) {
    const published=Date.parse(r.published_at);
    need(published<=nextTime,'Out-of-order publication date');
    const tag=r.tag_name;
    const url=libraryUrl(sequence);
    const headBytes=await io.read(tag,headName,url.replace(libraryName,headName),limits.head);
    const head=JSON.parse(headBytes);
    need(head.sequence===sequence && (sequence!==current || sha256(headBytes)===headHash),
      'Snapshot differs from published sequence: '+tag);
    const {source,plugins,receipts}=await fetchInventory(head,publicKey,ref=>
      io.read(ref.release,objectName(ref),objectUrl(ref),ref.size,ref.sha256));
    const library=JSON.parse(await io.read(tag,libraryName,url,limits.total));
    need(library.type==='library' && packageDigest(verifyCatalog(library,publicKey).plugins)===packageDigest(plugins),
      'Offline archive does not match online catalog: '+tag);
    const refs=snapshotRefs(source);
    const keys=[];
    for (const ref of refs) {
      need(Number(ref.release.match(shardPattern)?.[1])<=sequence,'Future object reference');
      keys.push(pathKey(ref.release,objectName(ref)));
    }
    for (const p of plugins) {
      const batch=p.url?.split('/').at(-2);
      need(packagePattern.test(batch) && p.filename===p.id+'-'+p.version+'.devkit-plugin' &&
        p.url===packageUrl(batch,p.filename) && hashPattern.test(p.sha256) && positive(p.size),
        'Invalid signed package location');
      io.check(batch,p.filename,p.sha256,p.size);
      keys.push(pathKey(batch,p.filename));
    }
    need(unique(keys),'Duplicate reference in '+tag);
    if (sequence===current) {
      verifyBaseline(lock,source,publicKey);
      capacity=catalogCapacity(source,library);
      checks=await checkLive?.(source,publicKey);
      for (const {plugins:[p]} of receipts) rollbacks.set(logical(p),{version:p.version});
    }
    if (sequence===current-1)
      prior={count:plugins.length,objects:refs.length,total:Buffer.byteLength(JSON.stringify(source))};
    const reasons=new Set();
    if (policy.milestones.includes(sequence)) reasons.add('milestone');
    if (sequence===current) reasons.add('live');
    if (required.has(sequence)) reasons.add('protected');
    if (published>cutoff) reasons.add('young');
    if (!managed(r,cutoff) || r.assets.length!==2) reasons.add('protected-release');
    for (const {plugins:[p]} of receipts) {
      const key=logical(p), currentGroup=rollbacks.get(key);
      if (currentGroup) {
        if (!currentGroup.previous && p.version!==currentGroup.version) {
          currentGroup.previous=sequence;
          reasons.add('rollback');
        }
      } else if (!withdrawn.has(key)) {
        withdrawn.add(key);
        if (nextTime>now-policy.withdrawnDays*day) reasons.add('withdrawal');
      }
    }
    // Leave room for freed objects on every pass. Unselected archives
    // remain roots during this pass, including all of their dependencies.
    if (!reasons.size) {
      const proof=await origin(r);
      if (proof?.sequence!==sequence || proof.commit!==r.target_commitish)
        reasons.add('unverified-source');
    }
    if (!reasons.size && expiring>=Math.ceil(policy.maxOperations/2)) reasons.add('deferred');
    if (reasons.size) for (const key of keys) live.add(key);
    else expiring++;
    decisions.push({sequence,reasons:[...reasons],references:keys.length});
    nextTime=published;
  }
  const operations=[];
  function remove(r,kind,assets) {
    operations.push({kind,tag:r.tag_name,id:r.id,before:fingerprint(identity(r)),
      bytes:assets.reduce((n,a)=>n+a.size,0),assets:assets.map(assetIdentity).sort(byName)});
  }
  // Remove an expired archive before reclaiming its files. A crash can
  // leave spare files only. Origin proofs come from retained Git tags,
  // independent of the existence of expired Release records.
  for(const {sequence,reasons} of decisions) if (!reasons.length) {
    const r=tags.get(snapshotTag(sequence));
    remove(r,'archive',r.assets);
  }
  let deferred=0, available=policy.maxOperations-operations.length;
  for(const tag of [...tags.keys()].sort()) {
    const r=tags.get(tag);
    if (!(shardPattern.test(tag) || packagePattern.test(tag)) || !managed(r,cutoff) ||
        !r.assets.length || r.assets.every(a=>live.has(pathKey(tag,a.name)))) continue;
    if (Date.parse(r.published_at)<=Date.parse(tags.get(snapshotTag(2)).published_at)) continue;
    const provenance=await origin(r);
    if (!provenance || !positive(provenance.sequence) || provenance.sequence<=2 || provenance.sequence>current ||
      provenance.commit!==r.target_commitish || required.has(provenance.sequence)) continue;
    const eligible=r.assets.filter(a=>{
      if (live.has(pathKey(tag,a.name))) return false;
      const shard=tag.match(shardPattern);
      if (shard) return Number(shard[1])===provenance.sequence && a.name===a.digest.slice(7)+'.json';
      return provenance.packages.get(a.name)===a.digest.slice(7);
    });
    if (!eligible.length) continue;
    if (!available) {deferred+=eligible.length; continue;}
    if (eligible.length===r.assets.length) {
      remove(r,'batch',eligible);
      available--;
    } else {
      const chosen=eligible.sort(byName).slice(0,available);
      remove(r,'assets',chosen);
      deferred+=eligible.length-chosen.length;
      available-=chosen.length;
    }
  }
  const plan={schema:1,repository,commit,sequence:current,headHash,policy,operations,
    inventory:fingerprint([...tags.values()].map(identity).sort((a,b)=>a.id-b.id))};
  const bytes=[...files.values()].reduce((n,a)=>n+a.size,0);
  return {plan,digest:fingerprint(plan),decisions,capacity,warnings:capacityReport(capacity).warnings,checks,
    stats:{releases:tags.size,assets:files.size,bytes,snapshots:archives.length,downloads:io.downloads(),
      referencedFiles:live.size,rollbackGroups:[...rollbacks.values()].filter(x=>x.previous).length,
      expired:expiring,deletes:policy.maxOperations-available,deferred,
      reclaimable:operations.reduce((n,x)=>n+x.bytes,0),physicalSlots:limits.count-capacity.count,
      snapshotBytesLeft:limits.total-capacity.total,offlineBytesLeft:limits.total-capacity.offline,
      sincePrevious:prior && {packages:capacity.count-prior.count,objects:capacity.objects-prior.objects,
        snapshotBytes:capacity.total-prior.total},
      historicalQueries:Math.ceil((capacity.count+capacity.objects)/40)}};
}
