// Run the current writer against a released checkout via DEVKIT_HOST_REPO.
// Only the transport and plugin records are simulated. Keep the old reader,
// its URL checks and its V3 verification limits intact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from '../scripts/descriptors.mjs';
import { sha256 } from '../scripts/release-plan.mjs';
import { buildSnapshot, limits, snapshotRefs, sealCatalog } from '../sdk/plugin-catalog-v3.mjs';

const host = resolve(process.env.DEVKIT_HOST_REPO || join(root,'../DevKit'));
const file = name => pathToFileURL(join(host,name));
const { pluginManifest } = await import(file('scripts/plugin-fixture.mjs'));
const { fetchCatalogInventory, validateCatalog, pluginBase } = await import(file('server/plugin-catalog.mjs'));
const source = file('shared/plugin-catalog-v3.mjs');
const reader = await import(source);
// Both 4.0.0 and 4.1.0 ship this exact module. Also run against current main.
const frozen = sha256((await readFile(source,'utf8')).replaceAll('\r\n','\n')) ===
  'a4555ae64e85c7a8ed5eaed4d2db3009e2d52417656150c46688e2472369c596';
const {privateKey,publicKey} = generateKeyPairSync('ed25519');
const encode = value => Buffer.from(JSON.stringify(value));
const name = n => 'capacity-'+String(n).padStart(5,'0');
function item(n,description) {
  const id = name(n);
  const row = pluginManifest('echo','1.0.0',{id,name:id,nameEn:id,description,tools:[id],contributes:{tools:[id]}});
  const filename = id+'-1.0.0.devkit-plugin';
  return {...row,filename,url:pluginBase+filename,size:42,sha256:sha256(filename)};
}

async function check(t,rows) {
  const ordinary = rows.slice(0,40);
  assert.deepEqual(buildSnapshot(ordinary,privateKey),reader.buildSnapshot(ordinary,privateKey));
  if (frozen) assert.throws(()=>reader.buildSnapshot(rows,privateKey),/超出大小限制/);
  const library = sealCatalog(rows,privateKey);
  const snapshot = buildSnapshot(rows,privateKey);
  const refs = snapshotRefs(snapshot);
  const loaded = await fetchCatalogInventory(snapshot.head,publicKey,ref=>encode(snapshot.objects[ref.sha256]));
  const ids = values => values.map(p=>p.id).sort();
  assert.deepEqual(ids(loaded.plugins),ids(rows));
  assert.deepEqual(ids(validateCatalog(library,publicKey)),ids(rows));
  const bytes = encode(snapshot).length;
  assert.ok(bytes<=reader.limits.total && refs.length<=reader.limits.objects);
  assert.ok(refs.every(ref=>ref.size<=reader.limits[ref.type]));
  t.diagnostic(JSON.stringify({frozen,packages:rows.length,objects:refs.length,bytes,offline:encode(library).length}));
  return snapshot;
}

test('4,096 sparse prefixes fit, and small edits after compaction do not repack unrelated pages',async t=>{
  // One logical plugin per three-hex-digit prefix. Its sixteen siblings
  // exceed the 128 KiB split target. The original layout needs 4,129 objects.
  const rows=[], used=new Set();
  for (let n=0;used.size<4096;n++) {
    const prefix=sha256('suyh1/'+name(n)).slice(0,3);
    if (used.has(prefix)) continue;
    used.add(prefix);
    rows.push(item(n,'示例'.repeat(1250)));
  }
  const snapshot=await check(t,rows);
  assert.equal(snapshotRefs(snapshot).length,259);
  const edited=[item(100000,'新增插件'),...rows];
  const next=buildSnapshot(edited,privateKey,2,snapshot);
  const fresh=snapshotRefs(next).filter(ref=>ref.release.startsWith('catalog-v3-2-'));
  assert.equal(fresh.filter(ref=>ref.type==='page').length,1);
  assert.equal(next.head.count,4097);
  assert.deepEqual(buildSnapshot(edited.toReversed(),privateKey,2,snapshot).head,next.head);
});

test('large receipts fit near 64 MiB without relaxing the online or offline limits',async t=>{
  const blank=encode(sealCatalog([item(0,'')],privateKey).receipts[0]).length;
  const rows=Array.from({length:512},(_,i)=>item(i,'x'.repeat(130830-blank)));
  const snapshot=await check(t,rows);
  assert.ok(snapshotRefs(snapshot).length<400);
  // Force a cross-prefix pack. The 256 fully filled pairs fit with only
  // 72 KiB spare in the library, where per-prefix slack would overflow.
  const tight=rows.map(row=>({...row,description:row.description+'x'.repeat(96)}));
  const dense=buildSnapshot(tight,privateKey);
  assert.equal(snapshotRefs(dense).length,259);
  assert.equal(validateCatalog(dense,publicKey).length,tight.length);
  const tooLarge=rows.map(row=>({...row,description:row.description+'x'.repeat(200)}));
  assert.ok(encode(sealCatalog(tooLarge,privateKey)).length<limits.total);
  assert.throws(()=>buildSnapshot(tooLarge,privateKey),/超出大小限制/);
});
