// Use an extracted, read-only standalone service built from the same commit as the desktop.
import { upgradeFixtures, exerciseArchive, exerciseMock } from './upgrade-fixtures.mjs';
import assert from 'node:assert/strict';
import {generateKeyPairSync, sign, randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import JSZip from 'jszip';
import lifecycle from './frozen-lifecycle.cjs';
import {digest,pack} from '../sdk/package.mjs';

const [runtime,...artifacts] = process.argv.slice(2).filter(arg=>!['--appearance','--portal'].includes(arg));
if (!runtime || artifacts.length < 3) throw Error('Expected extracted service, setup, app.asar and service ZIP');
const server = path.resolve(runtime,'server/official-plugins.mjs');
const hashes = async () => Promise.all([...artifacts,server].map(async f=>({name:path.basename(f),sha256:digest(await readFile(f))})));
const before = await hashes();
const {configureOfficialPlugins} = await import(pathToFileURL(server));
const temp = await mkdtemp(path.join(os.tmpdir(),'devkit-independent-'));
try {
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const store = configureOfficialPlugins(path.join(temp,'profile'),{catalogFile:undefined,publicKey,
    fetchPackage:()=>assert.fail('No network allowed')});
  assert.deepEqual(store.list(),[]);
  const id = 'proof-'+randomUUID().replaceAll('-','');
  const fresh = {id,logicalId:id,publisher:'suyh1',format:2,kind:'tool',tools:[id],apiVersion:3,capability:'tool-worker-v1',
    name:'文本复写',nameEn:'Repeat text',description:'按次数复写输入',descriptionEn:'Repeat input',icon:'code',
    category:'trial.repeat',categoryName:'复写',categoryEn:'Repeat',taxonomyVersion:'2.0',domains:['text'],
    primaryEntry:'tools/'+id,contributes:{tools:[id]},outcome:'复写文本',platforms:['all'],
    desktop:[{group:'tools',id,commands:['复写'],action:'复写输入',fields:[{key:'times',label:'次数',default:'2',min:1,max:4}]}]};
  const installs=[];
  async function install(manifest, files) {
    const attempt=await mkdtemp(path.join(temp,'attempt-'));
    const archive=await pack(attempt,manifest,files);
    const {entry,entryEn,input,inputEn,output,outputEn,...summary}=manifest;
    const item={...summary,...archive,url:'https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/'+archive.filename};
    const proof={schema:2,plugins:[item]};
    const signature=sign(null,Buffer.from(JSON.stringify(proof)),privateKey).toString('base64');
    await writeFile(path.join(attempt,'official-plugins.json'),JSON.stringify({...proof,signature}));
    await store.importFile(path.join(attempt,archive.filename));
    assert.equal(store.current(item.id).sha256,archive.sha256);
    installs.push({id:item.id,version:item.version,sha256:archive.sha256});
  }
  await install({...fresh,version:'1.0.0'},{'tool.js':'export default (text,times)=>text.repeat(times)'});
  assert.equal(store.snapshot().registry.tools[id],id);
  const tool=await import(pathToFileURL(store.publicFile(id,'tool.js')));
  assert.equal(tool.default('hi',2),'hihi');
  // The desktop verifies its prebuilt trust root. Re-sign the same archive hash for this isolated store.
  let probe;
  if(process.env.DEVKIT_PROBE_PACKAGES){
    const dir=process.env.DEVKIT_PROBE_PACKAGES;
    const source=JSON.parse(await readFile(path.join(dir,'official-plugins.json')));
    probe=source.plugins.find(item=>item.id.startsWith('probe-'));
    const bytes=await readFile(path.join(dir,probe.filename));
    assert.equal(digest(bytes),probe.sha256);
    const attempt=await mkdtemp(path.join(temp,'probe-'));
    const data={schema:2,plugins:[probe]};
    await writeFile(path.join(attempt,'official-plugins.json'),JSON.stringify({...data,
      signature:sign(null,Buffer.from(JSON.stringify(data)),privateKey).toString('base64')}));
    await writeFile(path.join(attempt,probe.filename),bytes);
    await store.importFile(path.join(attempt,probe.filename));
    assert.equal(store.current(probe.id).sha256,probe.sha256);
    installs.push({id:probe.id,version:probe.version,sha256:probe.sha256});
  }
  const out=await upgradeFixtures(temp);
  const upgrades=JSON.parse(await readFile(path.join(out,'dev-plugins.json')));
  let audit,portal;
  const data=JSON.parse(await readFile('dist/official-plugins.json'));
  for (const key of ['mock-data','project-archive','image-tools']) {
    const item=data.plugins.find(p=>p.id===key);
    const bytes=await readFile(path.join('dist',item.filename));
    assert.equal(digest(bytes),item.sha256);
    const zip=await JSZip.loadAsync(bytes,{checkCRC32:true});
    const manifest=JSON.parse(await zip.file('plugin.json').async('string'));
    const files={};
    for (const [name,file] of Object.entries(zip.files)) if (name!=='plugin.json') files[name]=await file.async('nodebuffer');
    await install(manifest,files);
    const original=store.current(key);
    const upgrade=upgrades.plugins.find(item=>item.id===key);
    const candidate=await JSZip.loadAsync(await readFile(path.join(out,upgrade.filename)),{checkCRC32:true});
    const next=JSON.parse(await candidate.file('plugin.json').async('string'));
    const assets={};
    for(const [name,entry] of Object.entries(candidate.files)) if(name!=='plugin.json') assets[name]=await entry.async('nodebuffer');
    await install(next,assets);
    if(key==='mock-data') await exerciseMock(store);
    else if(key==='image-tools'){
      const format=store.current(key).desktop[0].fields.find(f=>f.key==='format');
      assert.ok(format.entries.some(([value])=>value==='png'));
      assert.ok(format.entries.some(([value])=>value==='avif'));
      assert.ok(store.current(key).desktop[0].description.includes('PNG'));
    } else {
      audit=await exerciseArchive(store,temp);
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
    const packages=data.plugins.filter(p=>['theme','ui'].includes(p.kind));
    const webUpdates=new Map();
    for(const item of packages) {
      const bytes=await readFile(path.join('dist',item.filename));
      assert.equal(digest(bytes),item.sha256);
      const zip=await JSZip.loadAsync(bytes,{checkCRC32:true});
      const manifest=JSON.parse(await zip.file('plugin.json').async('string'));
      const files={};
      for(const [name,file] of Object.entries(zip.files)) if(name!=='plugin.json')files[name]=await file.async('nodebuffer');
      const key=item.id;
      const registered=()=>store.snapshot().extensions?.find(e=>e.provider===key);
      await install(manifest,files);
      const original=store.current(key);
      assert.ok(registered());
      const next={...manifest,version:'9.0.0',description:'临时升级测试'};
      const ext=registered();
      const file=ext.tokensVersion ? manifest.contributes.themes[0].light : manifest.contributes.ui[0].layout;
      const updated=JSON.parse(files[file]);
      const bad=ext.tokensVersion ? {...updated,bg:'url(https://invalid.example)'} : {...updated,component:'unregistered'};
      await assert.rejects(install(next,{...files,[file]:JSON.stringify(bad)}));
      assert.deepEqual(registered(),ext);
      if(ext.tokensVersion) updated['panel-radius']='17px';
      else if(updated.component==='toolLinks')updated.limit=2;
      if(ext.tokensVersion) {
        webUpdates.set(key,{
          upgrade:()=>install(next,{...files,[file]:JSON.stringify(updated)}),
          restore:()=>install(manifest,files)
        });
      }
      await install(next,{...files,[file]:JSON.stringify(updated)});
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
  let catalog;
  const preview=configureOfficialPlugins(path.join(temp,'catalog-profile'),{catalogFile:undefined,publicKey,
    fetchPackage:async url=>{
      assert.ok(url.endsWith('/official-plugins.json'));
      return new Response(catalog);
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
  async function classify(version,category,name,aliases) {
    const manifest={...fresh,version,category,name,categoryName:name,categoryEn:category,tags:['example'],
      translations:{categoryAliases:{[category]:aliases}},
      permissions:[{id:'repeat',label:'复写',risk:'write'}],actions:[{id:'repeat',permission:'repeat',scope:'own',
        entry:fresh.primaryEntry,write:true,surfaces:['portal'],maxBytes:100}]};
    const archive=await pack(temp,manifest,{'tool.js':'export default (text,times)=>text.repeat(times)'});
    const item={...manifest,...archive,url:'https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/'+archive.filename};
    const data={schema:2,plugins:[item]};
    catalog=JSON.stringify({...data,signature:sign(null,Buffer.from(JSON.stringify(data)),privateKey).toString('base64')});
    return item;
  }
  const initial=await classify('1.0.0','trial.repeat','复写',['trial.old']);
  await preview.check();
  await preview.importFile(path.join(temp,initial.filename));
  const registration=preview.snapshot().registry;
  await checkDenied();
  const updated=await classify('1.0.1','trial.renamed','文本复制',['trial.old','trial.repeat','trial.merged']);
  const [offer]=await preview.check();
  assert.equal(offer.category,updated.category);
  assert.equal(preview.current(id).category,initial.category);
  assert.deepEqual(preview.snapshot().registry,registration);
  await checkDenied();
  await preview.change(id,'disable');
  await preview.check();
  assert.equal(preview.current(id),undefined);
  await preview.importFile(path.join(temp,updated.filename));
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
  const taxonomy={classifications,outcomes,disabledOnRefresh:true,rollback:initial.sha256};
  const matrix=[];
  if (process.env.DEVKIT_MATRIX_PACKAGES) {
    const root=process.env.DEVKIT_MATRIX_PACKAGES;
    const {key}=JSON.parse(await readFile(path.join(root,'trust.json')));
    const {createOfficialPluginStore}=await import(pathToFileURL(server));
    const isolated=createOfficialPluginStore({directory:path.join(temp,'matrix'),publicKey:key,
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
