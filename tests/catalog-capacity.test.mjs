import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { test } from 'node:test';
import { buildSnapshot, limits, snapshotRefs, verifyCatalog } from '../sdk/plugin-catalog-v3.mjs';
import { previewCatalog } from '../scripts/catalog.mjs';
import { checkCatalogCapacity, catalogCapacity, capacityReport } from '../scripts/catalog-capacity.mjs';
import { fingerprint, packageDigest, releaseLock } from '../scripts/catalog-release.mjs';
import { developmentTag, packageUrl } from '../scripts/descriptors.mjs';
import { batchLimit, prepareVersions, sha256 } from '../scripts/release-plan.mjs';
import { signedRelease } from '../scripts/sign-catalog.mjs';

const keys=generateKeyPairSync('ed25519');
const bytes=value=>Buffer.byteLength(JSON.stringify(value));
const item=(logicalId,target='all')=>{
  const id=target==='all' ? logicalId : logicalId+'-'+target;
  const filename=id+'-1.0.0.devkit-plugin';
  return {publisher:'sample',id,logicalId,version:'1.0.0',filename,sha256:sha256(filename),
    platforms:[target],url:packageUrl(developmentTag,filename),contributes:{tools:['example']}};
};
function measured(plugins) {
  const snapshot=buildSnapshot(plugins,keys.privateKey);
  const {receipts}=verifyCatalog(snapshot,keys.publicKey);
  const library={schema:3,type:'library',receipts};
  return {snapshot,library,metrics:catalogCapacity(snapshot,library)};
}

test('full build preview and official signer count the same compact bytes, including reused pages and all variants',()=>{
  const variants=['win32-x64','linux-x64'].map(target=>({...item('ink',target),guide:'绘图示例'.repeat(96)}));
  const items=[{...item('paper'),contributes:{tools:['sample-'.repeat(30)]}},...variants];
  const {pins}=prepareVersions({},items,new Date(2026,11,12));
  const plugins=items.map(p=>({...p,url:packageUrl(pins[p.id].release,p.filename)}));
  const previous=buildSnapshot(plugins,keys.privateKey,2);
  const before={schema:3,sequence:2,predecessor:'a'.repeat(64),
    versionsSha256:fingerprint(pins),candidateSha256:packageDigest(plugins)};
  const lock=releaseLock(before,pins,plugins);
  const {snapshot,library}=signedRelease({...keys,plugins,pins,lock,previous});
  const metrics=catalogCapacity(snapshot,library);
  assert.equal(snapshot.head.root.release,previous.head.root.release);
  assert.deepEqual(previewCatalog(plugins),metrics);
  assert.equal(metrics.count,3);
  assert.equal(metrics.total,bytes(snapshot));
  assert.equal(metrics.offline,bytes(library));
  assert.equal(metrics.head,bytes(snapshot.head));
  assert.equal(metrics.page,bytes(snapshot.objects[snapshot.head.root.sha256]));
  assert.equal(metrics.receipt,bytes(library.receipts.find(r=>r.plugins.length===2)));
  assert.deepEqual([metrics.index,metrics.children,metrics.depth],[0,0,0]);
  assert.deepEqual([metrics.groups,metrics.objects,metrics.batch,metrics.batches,metrics.pending],[2,1,3,1,0]);
  assert.deepEqual(metrics.largest,{group:'sample/ink',variants:2,field:'guide',
    bytes:variants.reduce((n,p)=>n+bytes({guide:p.guide})-2,0),
    offlinePercent:Number((100*metrics.receipt/metrics.offline).toFixed(2))});
  assert.deepEqual(metrics.contributes,{group:'sample/paper',bytes:bytes(items[0].contributes)});
  assert.match(capacityReport(metrics).summary,/sample\/ink.*guide/);
});

test('indexed snapshots count every object, index level and child, keeping unassigned packages out of release batches',()=>{
  // Two receipts cannot fit under the split target, forcing a second level.
  const guide='x'.repeat(limits.page/4);
  const plugins=Array.from({length:limits.children+1},(_,i)=>({...item('demo-'+i),guide}));
  const {snapshot,metrics}=measured(plugins);
  const refs=snapshotRefs(snapshot);
  assert.equal(metrics.objects,refs.length);
  assert.equal(metrics.depth,2);
  assert.equal(metrics.children,limits.children);
  assert.equal(metrics.pending,plugins.length);
  assert.equal(metrics.batch,0);
  assert.equal(metrics.batches,0);
  for (const kind of ['index','page'])
    assert.equal(metrics[kind],Math.max(...refs.filter(p=>p.type===kind).map(ref=>bytes(snapshot.objects[ref.sha256]))));
  assert.match(capacityReport(metrics).warnings.join('\n'),/children 128\/128/);
});

test('every metric shows the actual figure and limit and warns from exactly 70 percent',()=>{
  const {metrics}=measured([item('sample')]);
  const budgets={...limits,offline:limits.total,batch:batchLimit};
  for (const [name,limit] of Object.entries(budgets)) {
    const threshold=Math.ceil(limit*7/10);
    const lower=capacityReport({...metrics,[name]:threshold-1});
    assert.deepEqual(lower.warnings,[]);
    const {warnings,summary}=capacityReport({...metrics,[name]:threshold});
    assert.equal(warnings.length,1);
    const usage=name+' '+threshold+'/'+limit;
    assert.ok(warnings[0].includes(usage) && warnings[0].includes('70%'));
    assert.ok(summary.includes(usage));
  }
});

test('equal-sized groups and batches report the same owners in either receipt order',()=>{
  const tags=['plugins-20261212-aaaaaaaaaaaa','plugins-20261212-bbbbbbbbbbbb'];
  const plugins=['ink','pen','art','pad'].map((id,i)=>{
    const plugin=item(id);
    return {...plugin,url:packageUrl(tags[i%2],plugin.filename)};
  });
  const {snapshot,library,metrics}=measured([...plugins,item('x')]);
  const reversed={...library,receipts:[...library.receipts].reverse()};
  assert.deepEqual(catalogCapacity(snapshot,reversed),metrics);
  assert.deepEqual([metrics.batchTag,metrics.batch,metrics.batches,metrics.pending],[tags[0],2,2,1]);
  assert.equal(metrics.largest.group,'sample/art');
  assert.equal(metrics.contributes.group,'sample/art');
});

test('both paths diagnose an oversized logical group down to the last UTF-8 byte before signing',()=>{
  const plugins=[item('paint','linux-x64'),{...item('paint','win32-x64'),guide:'画'}];
  const padding=limits.receipt-measured(plugins).metrics.receipt;
  plugins[1].guide+='p'.repeat(padding);
  checkCatalogCapacity(plugins);
  assert.equal(measured(plugins).metrics.receipt,limits.receipt);
  plugins[1].guide+='x';
  for (const check of [()=>previewCatalog(plugins),()=>signedRelease({plugins})]) {
    assert.throws(check,/sample\/paint \(2 packages\) 196609\/196608 bytes.*Largest field guide.*at least 1 byte\..*cannot be split/);
  }
});

test('package overflow explains why adding a batch cannot make 10,001 physical packages fit',()=>{
  const plugins=Array.from({length:limits.count+1},(_,i)=>item('demo-'+i));
  checkCatalogCapacity(plugins.slice(0,limits.count));
  for (const check of [()=>previewCatalog(plugins),()=>signedRelease({plugins})])
    assert.throws(check,/10001\/10000.*platform variant.*withdrawals.*Splitting batches/);
});

test('the offline limit includes every signed envelope, comma and library field',()=>{
  const guide='x'.repeat(limits.receipt-1024);
  const sample={...item('demo-100'),guide};
  const perReceipt=measured([sample]).metrics.receipt;
  const plugins=Array.from({length:350},(_,i)=>({...item('demo-'+(100+i)),guide}));
  const expected=bytes({schema:3,type:'library',receipts:[]})+(perReceipt+1)*plugins.length-1;
  assert.throws(()=>checkCatalogCapacity(plugins),new RegExp('Offline catalog '+expected+'/'+limits.total));
});
