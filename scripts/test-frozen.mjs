// Use an extracted, read-only standalone service built from the same commit as the desktop.
import { exerciseArchive, exerciseMock } from './upgrade-fixtures.mjs';
import assert from 'node:assert/strict';
import {signedFixture} from './service-fixtures.mjs';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import JSZip from 'jszip';
import lifecycle from './frozen-lifecycle.cjs';
import fixtureItems from './fixture-items.cjs';
import {snapshotFiles} from '../sdk/plugin-catalog-v3.mjs';
import {digest} from '../sdk/package.mjs';

const [runtime,...artifacts] = process.argv.slice(2).filter(arg=>!['--appearance','--portal'].includes(arg));
if (!runtime || artifacts.length < 3) throw Error('Expected extracted service, setup, app.asar and service ZIP');
const server = path.resolve(runtime,'server/official-plugins.mjs');
const hashes = async () => Promise.all([...artifacts,server].map(async f=>({name:path.basename(f),sha256:digest(await readFile(f))})));
const before = await hashes();
const {configureOfficialPlugins} = await import(pathToFileURL(server));
const temp = await mkdtemp(path.join(os.tmpdir(),'devkit-independent-'));
try {
  const root=process.env.DEVKIT_MATRIX_PACKAGES;
  const fixture=(dir,id)=>signedFixture(root,dir,id ? item=>item.id===id : undefined);
  const store=configureOfficialPlugins(path.join(temp,'profile'),{fetchPackage:()=>assert.fail('No network allowed')});
  const installs=[];
  async function install(dir,key){
    const {file,item}=await fixture(dir,key);
    assert.equal(digest(await readFile(file)),item.sha256);
    assert.equal(await store.importFile(file),item.id);
    assert.equal(store.current(item.id).sha256,item.sha256);
    installs.push({id:item.id,version:item.version,sha256:item.sha256});
    return item;
  }
  assert.deepEqual(store.list(),[]);
  const {id}=await install('proof');
  assert.equal(store.snapshot().registry.tools[id],id);
  const tool=await import(pathToFileURL(store.publicFile(id,'tool.js')));
  assert.equal(tool.default('hi',2),'hihi');
  const sample=await signedFixture(root,'after',item=>item.id.startsWith('probe-'));
  const probe=await install('after',sample.item.id);
  let audit,portal;
  const data=fixtureItems(JSON.parse(await readFile(path.join(root,'before','plugin-catalog-v3.json'))));
  for(const key of ['mock-data','project-archive','image-tools']){
    await install('before',key);
    const original=store.current(key);
    await install('after',key);
    if(key==='mock-data') await exerciseMock(store);
    else if(key==='image-tools'){
      const format=store.current(key).desktop[0].fields.find(f=>f.key==='format');
      assert.ok(format.entries.some(([value])=>value==='png'));
      assert.ok(format.entries.some(([value])=>value==='avif'));
      assert.ok(store.current(key).desktop[0].description.includes('PNG'));
    } else {
      const {atomicFile}=await import(pathToFileURL(path.resolve(runtime,'server/atomic-file.mjs')));
      audit=await exerciseArchive(store,temp,atomicFile);
      if(process.argv.includes('--portal')) portal=await (await import('./frozen-portal.mjs')).exercisePortal(runtime,store,temp,probe);
    }
    assert.equal(store.current(id).version,'1.0.0');
    await store.change(key,'disable');
    assert.equal(store.current(key),undefined);
    assert.ok(!store.snapshot().desktop.some(e=>e.provider===key));
    await store.change(key,'enable');
    await store.change(key,'rollback');
    assert.equal(store.current(key).sha256,original.sha256);
    await store.change(key,'uninstall');
    assert.equal(store.current(key),undefined);
  }
  const visual=[];
  let browserThemes;
  if(process.argv.includes('--appearance')) {
    const packages=data.filter(p=>['theme','ui'].includes(p.kind));
    const webUpdates=new Map();
    for(const item of packages) {
      const bytes=await readFile(path.join(root,'before',item.filename));
      assert.equal(digest(bytes),item.sha256);
      const zip=await JSZip.loadAsync(bytes,{checkCRC32:true});
      const manifest=JSON.parse(await zip.file('plugin.json').async('string'));
      const files={};
      for(const [name,file] of Object.entries(zip.files)) if(name!=='plugin.json')files[name]=await file.async('nodebuffer');
      const key=item.id;
      const registered=()=>store.snapshot().extensions?.find(e=>e.provider===key);
      await install('before',key);
      const original=store.current(key);
      assert.ok(registered());
      const next={...manifest,version:'9.0.0',description:'临时升级测试'};
      const ext=registered();
      const file=ext.tokensVersion ? manifest.contributes.themes[0].light : manifest.contributes.ui[0].layout;
      const updated=JSON.parse(files[file]);
      const invalid=await fixture('invalid/'+key,key);
      assert.equal(invalid.item.version,next.version);
      await assert.rejects(store.importFile(invalid.file));
      assert.deepEqual(registered(),ext);
      if(ext.tokensVersion) updated['panel-radius']='17px';
      else if(updated.component==='toolLinks')updated.limit=2;
      if(ext.tokensVersion) {
        webUpdates.set(key,{
          upgrade:()=>install('visual/'+key,key),
          restore:()=>install('before',key)
        });
      }
      await install('visual/'+key,key);
      assert.equal(registered().description,next.description);
      if(ext.tokensVersion)assert.equal(registered().light['panel-radius'],'17px');
      else assert.deepEqual(registered().layout,updated);
      await store.change(key,'disable');
      assert.equal(registered(),undefined);
      await store.change(key,'enable');
      assert.ok(registered());
      await store.change(key,'rollback');
      assert.equal(store.current(key).sha256,original.sha256);
      assert.deepEqual(registered(),ext);
      visual.push({id:key,version:original.version,invalidRejected:true,upgrade:next.version,rollback:original.sha256});
    }
    assert.equal(visual.length,19);
    assert.equal(store.snapshot().extensions.length,visual.length);
    if(process.env.DEVKIT_PORTAL_EVIDENCE) {
      const {webAppearance}=await import('./web-appearance.mjs');
      browserThemes=await webAppearance(runtime,store,temp,webUpdates);
    }
    for(const {id} of visual) {
      await store.change(id,'uninstall');
      assert.equal(store.current(id),undefined);
      assert.ok(!store.snapshot().extensions?.some(e=>e.provider===id));
    }
  }
  if(probe) {
    await store.change(probe.id,'disable');
    assert.ok(!store.snapshot().registry.workspaces[probe.id+'-panel']);
    await store.change(probe.id,'enable');
    assert.equal(store.snapshot().registry.workspaces[probe.id+'-panel'],probe.id);
    await store.change(probe.id,'uninstall');
    assert.ok(!store.snapshot().registry.tools[probe.id]);
  }
  await store.change(id,'uninstall');
  assert.deepEqual(store.list(),[]);
  // C07 and C10 use an isolated, signed catalog with no public network.
  // Keep the same package identity while changing only its display metadata.
  const taxonomyFiles=async item=>snapshotFiles(JSON.parse(await readFile(path.join(root,'taxonomy',item.version,'snapshot.json'))));
  let catalog;
  const preview=configureOfficialPlugins(path.join(temp,'catalog-profile'),{catalogFile:undefined,
    fetchPackage:async url=>{
      assert.ok(catalog.has(url),'Unexpected catalog request ' + url);
      return new Response(catalog.get(url));
    }});
  let invoked=false;
  const outcomes=[];
  async function checkDenied() {
    await assert.rejects(preview.invoke(id,'repeat','data',{surface:'portal',
      session:()=>({principal:'reader',allows:()=>false}),audit:event=>outcomes.push(event.outcome)},
      ()=>{invoked=true}),/未获授权/);
    assert.equal(invoked,false);
  }
  const classifications=[];
  const first=await fixture('taxonomy/1.0.0',id),initial=first.item;
  catalog=await taxonomyFiles(initial);
  await preview.check();
  await preview.importFile(first.file);
  const registration=preview.snapshot().registry;
  await checkDenied();
  const second=await fixture('taxonomy/1.0.1',id),updated=second.item;
  assert.notEqual(updated.category,initial.category);
  assert.notEqual(updated.name,initial.name);
  assert.notDeepEqual(updated.tags,initial.tags);
  assert.deepEqual(updated.actions,initial.actions);
  assert.deepEqual(updated.permissions,initial.permissions);
  const metadata=[initial,updated].map(({version,category,tags,name})=>({version,category,tags,name}));
  catalog=await taxonomyFiles(updated);
  const [offer]=await preview.check();
  assert.equal(offer.category,updated.category);
  assert.equal(preview.current(id).category,initial.category);
  assert.deepEqual(preview.snapshot().registry,registration);
  await checkDenied();
  await preview.change(id,'disable');
  await preview.check();
  assert.equal(preview.current(id),undefined);
  await preview.importFile(second.file);
  assert.equal(preview.current(id),undefined);
  await preview.change(id,'enable');
  assert.deepEqual(preview.snapshot().registry,registration);
  const {filterCatalog}=await import(pathToFileURL(path.resolve(runtime,'shared/plugin-contract-v2.mjs')));
  for(const category of ['trial.renamed','trial.repeat','trial.old','trial.merged']){
    const matches=filterCatalog([preview.current(id)],{categories:[category]});
    assert.equal(matches[0].key,'suyh1/'+id);
    classifications.push({category,key:matches[0].matches[0].key});
  }
  await checkDenied();
  await preview.change(id,'rollback');
  assert.equal(preview.current(id).sha256,initial.sha256);
  await checkDenied();
  await preview.change(id,'uninstall');
  assert.deepEqual(preview.snapshot().revisions,{});
  const taxonomy={classifications,metadata,outcomes,disabledOnRefresh:true,rollback:initial.sha256};
  const matrix=[];
  if (process.env.DEVKIT_MATRIX_PACKAGES) {
    const {catalogKey}=await import(pathToFileURL(path.resolve(runtime,'server/plugin-catalog.mjs')));
    assert.equal(catalogKey.trim(),JSON.parse(await readFile(path.join(root,'trust.json'))).key.trim());
    const {createOfficialPluginStore}=await import(pathToFileURL(server));
    const isolated=createOfficialPluginStore({directory:path.join(temp,'matrix'),
      fetchPackage:()=>assert.fail('No network allowed')});
    await lifecycle(root,{
      snapshot:isolated.snapshot,
      install:file=>isolated.importFile(file),
      change:(action,item)=>isolated.change(item.id??item,action,typeof item==='string'?undefined:item),
    },result=>matrix.push(result));
  }
  const after=await hashes();
  assert.deepEqual(after,before);
  console.log(JSON.stringify({before,installs,audit,portal,visual,browserThemes,taxonomy,matrix,after},null,2));
} finally { await rm(temp,{recursive:true,force:true}); }
