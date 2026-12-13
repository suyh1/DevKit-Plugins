// Use an extracted, read-only standalone service built from the same commit as the desktop.
import { upgradeFixtures, exerciseArchive, exerciseMock } from './upgrade-fixtures.mjs';
import assert from 'node:assert/strict';
import {generateKeyPairSync, sign, randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import JSZip from 'jszip';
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
    const archive=await pack(temp,manifest,files);
    const {entry,entryEn,input,inputEn,output,outputEn,...summary}=manifest;
    const item={...summary,...archive,url:'https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/'+archive.filename};
    const proof={schema:2,plugins:[item]};
    const signature=sign(null,Buffer.from(JSON.stringify(proof)),privateKey).toString('base64');
    await writeFile(path.join(temp,'official-plugins.json'),JSON.stringify({...proof,signature}));
    await store.importFile(path.join(temp,archive.filename));
    assert.equal(store.current(item.id).sha256,archive.sha256);
    installs.push({id:item.id,version:item.version,sha256:archive.sha256});
  }
  await install({...fresh,version:'1.0.0'},{'tool.js':'export default (text,times)=>text.repeat(times)'});
  assert.equal(store.snapshot().registry.tools[id],id);
  const tool=await import(pathToFileURL(store.publicFile(id,'tool.js')));
  assert.equal(tool.default('hi',2),'hihi');
  const out=await upgradeFixtures(temp);
  const upgrades=JSON.parse(await readFile(path.join(out,'dev-plugins.json')));
  let audit,portal;
  const data=JSON.parse(await readFile('dist/official-plugins.json'));
  for (const key of ['mock-data','project-archive']) {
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
    else {
      audit=await exerciseArchive(store,temp);
      if(process.argv.includes('--portal')) portal=await (await import('./frozen-portal.mjs')).exercisePortal(runtime,store,temp);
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
  if(process.argv.includes('--appearance')) {
    const packages=data.plugins.filter(p=>['theme','ui'].includes(p.kind));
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
      else if(updated.component==='recent')updated.limit=2;
      await install(next,{...files,[file]:JSON.stringify(updated)});
      assert.equal(registered().description,next.description);
      if(ext.tokensVersion)assert.equal(registered().light['panel-radius'],'17px');
      await store.change(key,'disable');
      assert.equal(registered(),undefined);
      await store.change(key,'enable');
      assert.ok(registered());
      await store.change(key,'rollback');
      assert.equal(store.current(key).sha256,original.sha256);
      assert.deepEqual(registered(),ext);
      visual.push({id:key,version:original.version,invalidRejected:true,upgrade:next.version,rollback:original.sha256});
    }
    assert.equal(visual.length,13);
    assert.equal(store.snapshot().extensions.length,visual.length);
    for(const {id} of visual) {
      await store.change(id,'uninstall');
      assert.equal(store.current(id),undefined);
      assert.ok(!store.snapshot().extensions?.some(e=>e.provider===id));
    }
  }
  await store.change(id,'uninstall');
  assert.deepEqual(store.list(),[]);
  const after=await hashes();
  assert.deepEqual(after,before);
  console.log(JSON.stringify({before,installs,audit,portal,visual,after},null,2));
} finally { await rm(temp,{recursive:true,force:true}); }
