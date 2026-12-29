// Only the transport is injected. The unmodified service must trust the same
// signed packages that the isolated ASAR imports. No remote writes or live keys.
import {readFile,rm,mkdtemp} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {catalogUrl,limits,snapshotFiles} from '../sdk/plugin-catalog-v3.mjs';

const [root,packages]=process.argv.slice(2);
const load=name=>import(pathToFileURL(path.join(root,'server',name+'.mjs')));
const {createOfficialPluginStore}=await load('official-plugins');
const catalog=await load('plugin-catalog');
assert.equal(catalog.catalogUrl,catalogUrl);
const read=(phase,file)=>readFile(path.join(packages,phase,file));
const phases = {};
for (const name of ['before','after']) {
  const snapshot = JSON.parse(await read(name, 'snapshot.json'));
  const library = JSON.parse(await read(name, 'plugin-catalog-v3.json'));
  const plugins = catalog.validateCatalog(library);
  const index = rows=>new Map(rows.map(item=>[item.id,item]));
  assert.deepEqual(index(catalog.validateCatalog(snapshot)),index(plugins));
  phases[name] = { plugins, files:snapshotFiles(snapshot) };
}
const {before,after}=phases;
const mock='mock-data';
const original=before.plugins.find(p=>p.id===mock);
const upgrade=after.plugins.find(p=>p.id===mock);
const probe=after.plugins.find(p=>p.id.startsWith('probe-'));
assert.ok(!before.plugins.some(p=>p.id===probe.id));
const downloaded=[];
let source='before',fault;
async function fetchPackage(url,options){
  assert.equal(options.cache,'no-store');
  assert.ok(options.signal instanceof AbortSignal);
  const {files,plugins}=phases[source];
  const scope=url===catalogUrl?'head':files.has(url)?'shard':'archive';
  const item=scope==='archive' && plugins.find(p=>p.url===url);
  assert.ok(item||files.has(url),'Unexpected network endpoint');
  const mode=fault?.scope===scope?fault.mode:'ok';
  downloaded.push([source,item?item.filename:scope,mode]);
  if(mode==='offline')throw Error('isolated offline');
  const data=item?await read(source,item.filename):Buffer.from(files.get(url));
  if(mode==='oversize')return new Response(Buffer.alloc(1+(scope==='head'?limits.head:data.length)));
  if(mode==='damage') {
    if(scope==='head') {
      const forged=JSON.parse(data);
      forged.sequence++;
      return Response.json(forged);
    }
    data[data.length-1]^=1;
  }
  return new Response(data);
}
const directory=await mkdtemp(path.join(tmpdir(),'devkit-delivery-'));
try{
  const store=createOfficialPluginStore({directory,fetchPackage});
  assert.deepEqual(store.snapshot().revisions,{});
  assert.ok((await store.check()).some(row=>row.id===mock&&row.online));
  assert.equal(await store.install(mock,false,true),mock);
  const assertOriginal=()=>{
    assert.equal(store.current(mock)?.sha256,original.sha256);
    assert.equal(store.snapshot().registry.tools[mock],mock);
    assert.ok(store.file(mock,'tool.js'));
  };
  assertOriginal();
  source='after';
  const failures=[];
  async function reject(mode,scope,pattern){
    fault={scope,mode};
    try{
      await assert.rejects(scope==='archive'?store.install(mock,true,true):store.check(),err=>{
        assert.match(err.message,pattern);
        failures.push({scope,mode,reason:err.message});
        return true;
      });
      assertOriginal();
    } finally{ fault=undefined; }
  }
  for(const scope of ['head','shard','archive']){
    await reject('offline',scope,/isolated offline/);
    await reject('oversize',scope,/超出大小/);
    await reject('damage',scope,scope==='head'?/签名/:scope==='shard'?/分片/:/校验/);
    if(scope==='shard'){
      const items=await store.check();
      assert.ok(items.find(row=>row.id===mock)?.updateAvailable);
      assert.ok(items.find(row=>row.id===probe.id)?.online);
      const count = downloaded.length;
      await store.check();
      assert.deepEqual(downloaded.slice(count),[['after','head','ok']]);
      assertOriginal();
    }
  }
  await store.install(probe.id,false,true);
  assert.equal(store.current(probe.id)?.sha256,probe.sha256);
  const audit=[];
  let granted=true;
  const context={surface:'portal',session:()=>({principal:'visitor-1',
    allows:(publisher,id,entry,permission)=>granted&&publisher===probe.publisher&&id===probe.logicalId&&
      entry===probe.actions[0].entry&&permission==='repeat'}),audit:event=>audit.push(event.outcome)};
  const {register}=await import(pathToFileURL(store.file(probe.id,'server/service.mjs')));
  const service=await register().open();
  const run=(revoke=false)=>store.invoke(probe.id,'repeat',{text:'hello'},context,async({input,action})=>{
    const result=await service.request(action.id,input);
    if(revoke)granted=false;
    return result;
  });
  assert.deepEqual(await run(),{output:'hellohello'});
  await assert.rejects(run(true),{status:403});
  await assert.rejects(run(),{status:403});
  assert.deepEqual(audit,['success','denied-or-failed','denied-or-failed']);
  await store.change(probe.id,'disable');
  assert.ok(!store.current(probe.id));
  assert.ok(!store.snapshot().registry.tools[probe.id]);
  await store.change(probe.id,'enable');
  granted=true;
  assert.deepEqual(await run(),{output:'hellohello'});
  await store.install(mock,true,true);
  assert.equal(store.current(mock).sha256,upgrade.sha256);
  assert.equal(store.current(mock).desktop[0].fields.find(f=>f.key==='count').default,'7');
  assert.deepEqual(store.snapshot().revisions,{[mock]:upgrade.sha256,[probe.id]:probe.sha256});
  await store.change(mock,'rollback');
  assertOriginal();
  assert.deepEqual(await run(),{output:'hellohello'});
  await store.change(probe.id,'uninstall');
  assert.ok(!store.snapshot().registry.tools[probe.id]);
  await store.change(mock,'uninstall');
  assert.deepEqual(store.snapshot().revisions,{});
  console.log(JSON.stringify({catalogUrl,transport:'isolated',downloaded,failures,audit,probe:probe.id,
    upgraded:upgrade.sha256,rolledBack:original.sha256,uninstalled:true},null,2));
}finally{await rm(directory,{recursive:true,force:true,maxRetries:4});}
