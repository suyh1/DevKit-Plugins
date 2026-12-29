import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { appendFile,writeFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { lockPath,readJson,catalogTag,snapshotTag } from './descriptors.mjs';
import { checkLock,fingerprint,readHistory,repository } from './catalog-release.mjs';
import { download } from './published-baseline.mjs';
import { identity,retentionPlan } from './retention.mjs';
import { verifySnapshotAssets } from './release-inventory.mjs';

const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:32*1024*1024}).trim();
const gh=(...args)=>execFileSync('gh',args,{maxBuffer:4*1024*1024});
const requireThat=(ok,message)=>{if (!ok) throw Error(message);};
const sha=/^[a-f0-9]{40}$/;
const digest=/^[a-f0-9]{64}$/;

// Only tags created at the actual source of a published V3 archive belong
// to the collector. Keep the source tags when a Release record is retired.
export function sourceProof(r,run=git) {
  const commit=r.target_commitish;
  if (!sha.test(commit) || !/^(plugins-\d{8}-[a-f0-9]{12}|catalog-v3-[1-9]\d{0,15}-\d{1,4}|catalog-v3-snapshot-[1-9]\d{0,15})$/.test(r.tag_name)) return;
  const target=tag=>run('rev-parse','--verify','refs/tags/'+tag+'^{commit}');
  if (target(r.tag_name)!==commit) return;
  run('merge-base','--is-ancestor',commit,'HEAD');
  const lock=JSON.parse(run('show',commit+':'+lockPath));
  checkLock(lock);
  if (target(snapshotTag(lock.sequence))!==commit) return;
  const pins=JSON.parse(run('show',commit+':registry/versions.json'));
  requireThat(fingerprint(pins)===lock.versionsSha256,'Source lock mismatch');
  const packages=new Map();
  for(const [id,pin] of Object.entries(pins)) if (pin.release===r.tag_name)
    packages.set(id+'-'+pin.version+'.devkit-plugin',pin.sha256);
  return {commit,sequence:lock.sequence,packages};
}

export function github(token,request=fetch) {
  let calls=0;
  const api=async (relative,method='GET')=>{
    calls++;
    const response=await request('https://api.github.com/repos/'+repository+'/'+relative,{
      method,redirect:'error',signal:AbortSignal.timeout(60000),
      headers:{Accept:'application/vnd.github+json',...(token ? {Authorization:'Bearer '+token}: {})}
    });
    if (response.status!==(method==='GET' ? 200 : 204))
      throw Error('GitHub '+method+' '+relative+' failed ('+response.status+')');
    if (method==='GET') return response.json();
  };
  async function list() {
    const rows=[];
    for(let page=1;;page++) {
      const batch=await api('releases?per_page=100&page='+page);
      requireThat(Array.isArray(batch) && batch.length<=100,'Bad GitHub release page');
      rows.push(...batch);
      if (batch.length<100) return rows;
    }
  }
  return {list,calls:()=>calls,main:async()=> (await api('commits/main')).sha,
    fixed:()=>api('releases/tags/'+catalogTag),release:id=>api('releases/'+id),
    remove:(kind,id)=>api('releases/'+(kind==='assets'?'assets/':'')+id,'DELETE')};
}
export function authorizeWrite(env,approval) {
  requireThat(env.GITHUB_ACTIONS==='true' && env.GITHUB_REPOSITORY===repository &&
    env.GITHUB_REF==='refs/heads/main' && sha.test(env.GITHUB_SHA) && env.GH_TOKEN &&
    digest.test(approval) && (env.GITHUB_EVENT_NAME==='workflow_dispatch' ||
      (env.GITHUB_EVENT_NAME==='schedule' && env.AUTO_RETIRE==='true')),
    'Only a confirmed official main maintenance job may retire assets');
}

// Rebuild rather than accepting a saved list of database IDs. Concurrency
// with publication is excluded by Actions. Check for manual edits as well.
export async function applyRetention({audit,approval,api}) {
  const {plan,digest:computed}=await audit();
  requireThat(digest.test(approval) && computed===approval && fingerprint(plan)===approval &&
    plan.repository===repository,'Stale retention plan');
  for (const op of plan.operations) {
    let expected=op.before;
    for (const asset of op.kind==='assets' ? op.assets : [null]) {
      requireThat(await api.main()===plan.commit,'Main changed');
      const fixed=await api.fixed();
      requireThat(fixed.tag_name===catalogTag && fixed.assets.length===1 &&
        fixed.assets[0].name==='catalog-head.json' && fixed.assets[0].digest==='sha256:'+plan.headHash,'Catalog changed');
      const current=identity(await api.release(op.id));
      requireThat(current.tag===op.tag && current.id===op.id && current.tag!==catalogTag &&
        fingerprint(current)===expected,'Release changed: '+op.tag);
      if (asset) {
        requireThat(current.assets.some(a=>fingerprint(a)===fingerprint(asset)),'Asset changed');
        current.assets=current.assets.filter(a=>a.id!==asset.id);
      }
      await api.remove(op.kind,asset?.id ?? op.id);
      console.log('Retired',op.kind,op.tag,asset?.name ?? op.id);
      if (asset) {
        const after=identity(await api.release(op.id));
        current.updated=after.updated;
        expected=fingerprint(current);
        requireThat(fingerprint(after)===expected,'Unexpected asset state after deletion');
      }
    }
  }
  const remaining=await api.list();
  for (const op of plan.operations) {
    const r=remaining.find(entry=>entry.id===op.id || entry.tag_name===op.tag);
    requireThat(op.kind==='assets' ?
      r?.id===op.id && op.assets.every(a=>!r.assets.some(current=>current.id===a.id || current.name===a.name)) :
      !r,'Deletion not confirmed: '+op.tag);
  }
  const fresh=await audit();
  requireThat(fresh.plan.headHash===plan.headHash && fresh.plan.commit===plan.commit,'Post-check failed');
  return fresh;
}
async function main() {
  const mode=process.argv[2] ?? '--plan';
  requireThat(['--plan','--apply'].includes(mode) && process.argv.length<=3,'Expected --plan or --apply');
  const env=process.env;
  if (mode==='--apply') authorizeWrite(env,env.PLAN_DIGEST);
  const api=github(env.GH_TOKEN);
  const commit=git('rev-parse','HEAD');
  if (env.GITHUB_ACTIONS==='true') requireThat(commit===env.GITHUB_SHA,'Unexpected checkout');
  const audit=async ()=>{
    const policy=await readJson('registry/retention.json');
    const lock=await readJson(lockPath);
    const {publicKey}=await readJson('registry/catalog-key.json');
    requireThat(await api.main()===commit,'Use the current main commit');
    const releases=await api.list();
    const report=await retentionPlan({releases,commit,policy,lock,publicKey,history:await readHistory(),
      origin:sourceProof,checkLive:env.GITHUB_ACTIONS==='true' ? (s,k)=>verifySnapshotAssets(gh,s,k) : undefined,
      get:async (url,max)=>{
        try {return await download(url,max);}
        catch {await pause(1500); return download(url,max);}
      }});
    requireThat(await api.main()===commit,'Main changed during audit');
    if (mode==='--apply') requireThat(fingerprint((await api.list()).map(identity).sort((a,b)=>a.id-b.id))===
      report.plan.inventory,'Inventory changed during maintenance');
    return report;
  };
  const report=mode==='--plan' ? await audit() : await applyRetention({audit,api,approval:env.PLAN_DIGEST});
  report.stats.restRequests=api.calls();
  const output=JSON.stringify(report,null,2)+'\n';
  if (env.RETENTION_REPORT) await writeFile(env.RETENTION_REPORT,output,{flag:'wx'});
  else process.stdout.write(output);
  if (env.GITHUB_OUTPUT) await appendFile(env.GITHUB_OUTPUT,'digest='+report.digest+'\ndeletes='+report.stats.deletes+'\n');
  if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY,
    '## V3 '+mode+' · '+report.plan.sequence+'\n\nPlan SHA-256 `'+report.digest+'`\n\n```json\n'+
      JSON.stringify({stats:report.stats,inventoryCheck:report.checks,warnings:report.warnings},null,2)+'\n```\n');
  console.error(mode,report.digest,report.stats,report.checks);
  for (const warning of report.warnings) console.warn('::warning::'+warning);
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) await main();
