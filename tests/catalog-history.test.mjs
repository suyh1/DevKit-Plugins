import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { buildSnapshot, verifyCatalog } from '../sdk/plugin-catalog-v3.mjs';
import { checkHistory, prepareHistory } from '../scripts/catalog-history.mjs';
import { fingerprint, packageDigest, releaseLock, releaseScope, repository } from '../scripts/catalog-release.mjs';
import { packageUrl } from '../scripts/descriptors.mjs';
import { prepareVersions, planReleases, sha256 } from '../scripts/release-plan.mjs';
import { signedRelease } from '../scripts/sign-catalog.mjs';

const date=new Date(2026,11,15);
const systems=['linux-x64','win32-x64'];
const request=(action,logicalId='delta')=>({
  action,publisher:'sample',logicalId,reason:'Replace unsupported builds',dependencies:'Consumers moved to another provider'
});
const withdraw=request('withdraw'), relist=request('relist');
function plugin(logicalId,version='1.0.0',system='all') {
  const id=system==='all' ? logicalId : logicalId+'-'+system;
  const filename=id+'-'+version+'.devkit-plugin';
  return {id,publisher:'sample',logicalId,version,platforms:[system],filename,sha256:sha256(filename)};
}
const variants=(version,platforms=systems)=>platforms.map(p=>plugin('delta',version,p));
const stable=plugin('stable');
function draft(previous,items,requests=[]) {
  const {pins,batches}=prepareVersions(previous,items,date,requests);
  const plugins=items.map(p=>({...p,url:packageUrl(pins[p.id].release,p.filename)}));
  return {pins,batches,plugins};
}
const initial=draft({},[stable,...variants('1.9.0')]);
const off=draft(initial.pins,[stable],[withdraw]);
const history=prepareHistory([],2,initial.plugins,off.plugins,[withdraw]);
const back=draft(off.pins,[stable,...variants('1.10.0')],[relist]);
const restored=prepareHistory(history,4,off.plugins,back.plugins,[relist]);

test('signed withdrawal, unchanged sequence and relist bind the ordered history to the exact predecessor',()=>{
  const keys=generateKeyPairSync('ed25519');
  // Start at a synthetic sequence two so the fixed production bootstrap is never replaced.
  const previous={schema:3,sequence:2,predecessor:'a'.repeat(64),
    versionsSha256:fingerprint(initial.pins),candidateSha256:packageDigest(initial.plugins)};
  const snapshot=buildSnapshot(initial.plugins,keys.privateKey,previous.sequence);
  const removed=prepareHistory([],3,initial.plugins,off.plugins,[withdraw]);
  const removal=releaseLock(previous,off.pins,off.plugins,removed);
  const hidden=signedRelease({...keys,...off,previous:snapshot,lock:removal,history:removed});
  assert.deepEqual(verifyCatalog(hidden.library,keys.publicKey).plugins,off.plugins);
  const repair=releaseLock(removal,off.pins,off.plugins,removed);
  const unchanged=signedRelease({...keys,...off,previous:hidden.snapshot,lock:repair,history:removed});
  assert.equal(repair.historySha256,removal.historySha256);
  const ledger=prepareHistory(removed,5,off.plugins,back.plugins,[relist]);
  const lock=releaseLock(repair,back.pins,back.plugins,ledger);
  const sign=history=>signedRelease({...keys,...back,previous:unchanged.snapshot,lock,history});
  const reopened=sign(ledger);
  const digest=snapshot=>packageDigest(verifyCatalog(snapshot,keys.publicKey).plugins);
  assert.equal(digest(reopened.snapshot),lock.candidateSha256);
  assert.equal(digest(reopened.library),lock.candidateSha256);
  assert.equal(digest(snapshot),previous.candidateSha256);
  const edited=structuredClone(ledger);
  edited[0].actions[0].reason='Different rationale';
  for (const invalid of [edited,[],ledger.slice(1),[...ledger].reverse()]) {
    assert.throws(()=>sign(invalid),/history/);
    assert.throws(()=>releaseLock(lock,back.pins,back.plugins,invalid),/history/);
  }
  assert.throws(()=>releaseLock(repair,back.pins,back.plugins,edited),/history/);
  const scope=previous=>releaseScope({event:'push',repositoryName:repository,ref:'refs/heads/main',
    previous,next:lock,versionsChanged:true});
  assert.equal(scope(repair),true);
  assert.throws(()=>scope({...repair,historySha256:fingerprint(edited.slice(0,1))}),/predecessor/);
});

test('withdrawal can shrink a locked catalog without creating a batch and retains the entire historical group',()=>{
  assert.deepEqual(off.batches,[]);
  assert.deepEqual(off.pins,{stable:initial.pins.stable});
  assert.deepEqual(prepareVersions(initial.pins,[stable],date).pins,initial.pins);
  assert.deepEqual(prepareVersions(initial.pins,[stable],date,[relist]).pins,initial.pins);
  assert.throws(()=>planReleases(off.plugins,off.pins,initial.plugins),/Unreviewed plugin removal/);
  assert.throws(()=>planReleases(off.plugins,off.pins,initial.plugins,{history}),/history/);
  assert.equal(planReleases(off.plugins,off.pins,initial.plugins,{history,sequence:2}).size,1);
  const packages=initial.plugins.slice(1).map(({id,version,sha256,url,platforms})=>({id,version,sha256,url,platforms}));
  assert.deepEqual(history,[{sequence:2,actions:[{...withdraw,packages}]}]);
  assert.deepEqual(prepareHistory([],2,[...initial.plugins].reverse(),off.plugins,[withdraw]),history);
  assert.deepEqual(prepareHistory(history,3,off.plugins,off.plugins),history);
  assert.equal(planReleases(back.plugins,back.pins,off.plugins,{history:restored,sequence:4}).size,2);
  assert.equal(history.length,1);
  assert.deepEqual(restored[0],history[0]);
});

test('only exact, reasoned actions can remove or restore a complete logical group',()=>{
  const prepare=requests=>prepareHistory([],2,initial.plugins,off.plugins,requests);
  for (const invalid of [{...withdraw,action:'remove'},{...withdraw,dependencies:' '},
    {...withdraw,reason:''},{...withdraw,packages:[]},{...withdraw,logicalId:'missing'},
    {...withdraw,publisher:'sample/other'},undefined]) assert.throws(()=>prepare([invalid]));
  assert.throws(()=>prepare([withdraw,withdraw]),/Duplicate/);
  assert.throws(()=>prepare([withdraw,relist]),/Duplicate/);
  assert.throws(()=>prepareVersions(initial.pins,[stable],date,[{...withdraw,reason:null}]),/reason/);
  assert.throws(()=>prepareHistory([],2,initial.plugins,initial.plugins,[withdraw]),/does not match/);
  assert.throws(()=>prepareHistory([],2,initial.plugins,initial.plugins.slice(0,2),[withdraw]),/variant/);
  assert.throws(()=>prepareHistory([],2,initial.plugins,[],[withdraw]),/Unreviewed plugin removal: sample\/stable/);
  assert.throws(()=>prepareHistory([],2,off.plugins,back.plugins,[relist]),/does not match/);
  assert.throws(()=>prepareHistory(history,2,off.plugins,off.plugins),/published history/);
});

test('the release planner rejects owner and target drift even without earlier history',()=>{
  for (const patch of [{publisher:'other'},{logicalId:'different'},{platforms:['darwin-arm64']}]) {
    const changed=initial.plugins.map((p,i)=>i===1 ? {...p,...patch} : p);
    assert.throws(()=>planReleases(changed,initial.pins,initial.plugins),/identity or platforms/);
  }
  assert.throws(()=>checkHistory([],2,back.plugins,initial.plugins),/Older/);
  assert.throws(()=>checkHistory([],2,initial.plugins,
    initial.plugins.map(p=>({...p,sha256:sha256('changed')}))),/Published package changed/);
  assert.throws(()=>checkHistory([],2,initial.plugins,[...initial.plugins,plugin('delta','1.9.0','linux-arm64')]),/variants/);
});

test('a withdrawn identity retains its full version floor, physical IDs and platform bindings',()=>{
  const restore=items=>prepareHistory(history,4,off.plugins,draft(off.pins,[stable,...items]).plugins,[relist]);
  for (const v of ['1.0.0','1.9.0']) assert.throws(()=>restore(variants(v)),/Older/);
  assert.throws(()=>restore(variants('2.0.0',systems.slice(0,1))),/variants/);
  assert.throws(()=>restore(variants('2.0.0',[...systems,'linux-arm64'])),/variants/);
  assert.throws(()=>restore(variants('2.0.0',['darwin-arm64','linux-arm64'])),/variant/);
  assert.throws(()=>restore(variants('2.0.0').map((p,i)=>({...p,platforms:[systems[1-i]]}))),/platforms/);
  assert.throws(()=>prepareHistory(history,4,off.plugins,back.plugins),/Unreviewed plugin relist/);
  const reused=back.plugins.map(p=>p.logicalId==='delta' ? {...p,logicalId:'other'} : p);
  assert.throws(()=>checkHistory(history,4,off.plugins,reused),/identity/);
  assert.throws(()=>checkHistory(history,4,back.plugins,back.plugins),/disagrees/);
  assert.throws(()=>checkHistory(restored,5,off.plugins,off.plugins),/disagrees/);
  assert.throws(()=>checkHistory(restored,5,initial.plugins,back.plugins),/Older/);
});

test('later active upgrades may add platforms and become the next retirement floor',()=>{
  const more=[...systems,'linux-arm64'];
  const expanded=draft(back.pins,[stable,...variants('2.0.0',more)]);
  const keep=prepareHistory(restored,5,back.plugins,expanded.plugins);
  assert.deepEqual(keep,restored);
  assert.equal(planReleases(expanded.plugins,expanded.pins,back.plugins,{sequence:5,history:keep}).size,2);
  const retired=prepareHistory(keep,8,expanded.plugins,off.plugins,[withdraw]);
  const again=items=>prepareHistory(retired,9,off.plugins,draft(off.pins,[stable,...items]).plugins,[relist]);
  assert.throws(()=>again(variants('1.11.0',more)),/Older/);
  assert.throws(()=>again(variants('2.0.1')),/variants/);
  assert.equal(again(variants('2.0.1',more)).length,4);
  assert.throws(()=>checkHistory(retired,9,off.plugins,back.plugins),/Unreviewed plugin relist/);
});

test('the entire sparse history is replayed and current records must equal the signed before or after inventory',()=>{
  for (const mutate of [
    rows=>rows.reverse(), rows=>rows[1].sequence=2, rows=>rows[0].sequence=1, rows=>rows[1].sequence=5,
    rows=>rows[0].actions=[], rows=>rows[0].actions[0].reason='  ', rows=>rows[0].actions[0].action='relist',
    rows=>rows[0].actions[0].packages.pop(), rows=>rows[0].actions[0].packages[0].platforms=['linux-arm64'],
    rows=>rows[1].actions[0].packages[0].sha256='9'.repeat(64), rows=>rows[0].actions[0].packages[0].url='wrong',
    rows=>rows[1].actions[0].packages[0].extra=true, rows=>rows[1].actions[0].packages[0].version='1.10.00',
  ]) {
    const copy=structuredClone(restored);
    mutate(copy);
    assert.throws(()=>checkHistory(copy,4,off.plugins,back.plugins));
  }
  const copy=structuredClone(history);
  copy[0].actions[0].packages[0].sha256='f'.repeat(64);
  assert.throws(()=>checkHistory(copy,2,initial.plugins,off.plugins),/altered/);
  assert.throws(()=>checkHistory([...history,{sequence:3,actions:history[0].actions}],4,off.plugins,off.plugins),/Unexpected/);
});

test('required dependencies must survive withdrawal on every consumer platform, optional ones may retire',()=>{
  const offer={id:'paint',version:2}, rule={id:'paint',min:2,max:2};
  const consumer={...stable,platforms:systems,requires:[rule]};
  const provider=variants('1.9.0').map(item=>({...item,provides:[offer]}));
  const prior=draft({},[consumer,...provider]);
  const prepare=items=>prepareHistory([],2,prior.plugins,draft(prior.pins,items,[withdraw]).plugins,[withdraw]);
  assert.throws(()=>prepare([consumer]),/missing dependency paint/);
  const replacement={...plugin('replacement'),platforms:['linux-x64'],provides:[offer]};
  assert.throws(()=>prepare([consumer,replacement]),/win32-x64/);
  assert.throws(()=>prepare([consumer,{...replacement,platforms:['all'],provides:[{...offer,version:3}]}]),/missing/);
  assert.equal(prepare([consumer,{...replacement,platforms:['all']}]).length,1);
  assert.equal(prepare([{...consumer,requires:[{...rule,optional:true}]}]).length,1);
});
