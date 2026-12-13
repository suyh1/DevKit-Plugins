// Exercise the public store in an already extracted service. No rebuild or edits to the host.
import { createHash, generateKeyPairSync, sign, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {pack} from '../sdk/package.mjs';

const [root]=process.argv.slice(2);
const modulePath=name=>path.join(root,name+'.mjs');
const storeModule='server/official-plugins',contract='shared/plugin-contract-v2';
const hash=async name=>createHash('sha256').update(await readFile(modulePath(name))).digest('hex');
const hashes=async()=>({store:await hash(storeModule),contract:await hash(contract)});
const before=await hashes();
const {configureOfficialPlugins}=await import(pathToFileURL(modulePath(storeModule)));
const {filterCatalog}=await import(pathToFileURL(modulePath(contract)));
const {validateCatalog,supportedPlugin}=await import(pathToFileURL(modulePath('server/plugin-catalog')));
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const dir=await mkdtemp(path.join(tmpdir(),'devkit-catalog-evolution-'));
const steps=[];
try {
  const store=configureOfficialPlugins(path.join(dir,'profile'),{publicKey,fetchPackage:()=>assert.fail('No network')});
  const id='trial-'+randomUUID().replaceAll('-','');
  const original='trial.repeat',secondary='trial.echo',merged='trial.unified';
  const manifest={id,logicalId:id,publisher:'suyh1',format:2,kind:'tool',tools:[id],apiVersion:3,capability:'tool-worker-v1',
    name:'复写验证',nameEn:'Repeat',description:'复写输入',descriptionEn:'Repeat input',icon:'code',domains:['text'],
    primaryEntry:'tools/'+id,contributes:{tools:[id]},outcome:'复写文本',platforms:['all'],
    permissions:[{id:'repeat',label:'复写',risk:'write'}],actions:[{id:'repeat',permission:'repeat',scope:'own',
      entry:'tools/'+id,write:true,surfaces:['portal'],maxBytes:100}]};
  const create=async (version,category,zh,en,extra={})=>{
    const pkg={...manifest,version,category,categoryName:zh,categoryEn:en,taxonomyVersion:category===merged?'3.0':'2.1',
      translations:{categories:{[category]:[zh,en]},...(category===merged?{categoryAliases:{[merged]:[original,secondary]}}:{})},...extra};
    const folder=await mkdtemp(path.join(dir,'offline-'));
    const archive=await pack(folder,pkg,{'tool.js':'export default t=>t.repeat(2)'});
    const item={...pkg,...archive,url:'https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/'+archive.filename};
    const data={schema:2,plugins:[item]};
    await writeFile(path.join(folder,'official-plugins.json'),JSON.stringify({...data,signature:sign(null,Buffer.from(JSON.stringify(data)),privateKey).toString('base64')}));
    const file=path.join(folder,item.filename);
    const [verified]=validateCatalog(JSON.parse(await readFile(path.join(folder,'official-plugins.json'))),publicKey);
    assert.equal(createHash('sha256').update(await readFile(file)).digest('hex'),verified.sha256);
    assert.equal(supportedPlugin(verified),item.apiVersion===3);
    return {item,file};
  };
  const initial=await create('1.0.0',original,'复写','Repeat');
  const rename=await create('1.1.0',original,'重复文本','Repeat text');
  const merge=await create('2.0.0',merged,'重复与回声','Repeat and echo');
  const unsupported=await create('3.0.0',merged,'重复与回声','Repeat and echo',{capability:'tool-worker-v99',apiVersion:99});
  let registry;
  const check=async (op,{item},filters)=>{
    const active=store.current(id);
    assert.equal(active.sha256,item.sha256);
    assert.equal(active.categoryName,item.categoryName);
    assert.deepEqual(active.translations.categories[active.category],[item.categoryName,item.categoryEn]);
    assert.deepEqual(active.permissions,manifest.permissions);
    registry??=store.snapshot().registry;
    assert.deepEqual(store.snapshot().registry,registry);
    for(const category of filters){
      const results=filterCatalog([active],{categories:[category]});
      assert.equal(results.length,1);
      assert.equal(results[0].key,'suyh1/'+id);
      assert.equal(results[0].matches[0].path,'tools/'+id);
    }
    assert.equal(filterCatalog([active],{categories:['trial.other']}).length,0);
    const outcomes=[];
    await assert.rejects(store.invoke(id,'repeat','sample',{surface:'portal',
      session:()=>({principal:'reader',allows:()=>false}),audit:e=>outcomes.push(e.outcome)},()=>assert.fail('unauthorized execution')),/未获授权/);
    assert.deepEqual(outcomes,['denied-or-failed']);
    const tool=await import(pathToFileURL(store.publicFile(id,'tool.js')));
    assert.equal(tool.default('test'),'testtest');
    steps.push({op,id,category:item.category,label:item.categoryName,filters,hash:item.sha256,outcomes});
  };
  for (const [op,pkg] of [['install',initial],['rename',rename],['merge',merge]]) {
    if (op==='rename') {
      await store.withPlugin(id, async () => {
        for (const change of [()=>store.importFile(pkg.file),()=>store.change(id,'uninstall'),()=>store.change(id,'disable')])
          await assert.rejects(change(),/正在处理任务/);
        const fn=await import(pathToFileURL(store.publicFile(id,'tool.js')));
        assert.equal(fn.default('active'),'activeactive');
      });
      const duplicate={schema:2,plugins:[initial.item,initial.item]};
      const proof={...duplicate,signature:sign(null,Buffer.from(JSON.stringify(duplicate)),privateKey).toString('base64')};
      assert.throws(()=>validateCatalog(proof,publicKey),/duplicate platform|重复/);
      const bytes=await readFile(pkg.file);
      const corrupted=Buffer.from(bytes);
      corrupted[0]^=1;
      await writeFile(pkg.file,corrupted);
      await assert.rejects(store.importFile(pkg.file),/校验失败/);
      assert.equal(store.current(id).sha256,initial.item.sha256);
      await writeFile(pkg.file,bytes);
      steps.push({op:'runtime',busyRejected:['upgrade','uninstall','disable'],duplicateRejected:true,
        damagedRejected:true,originalRetained:initial.item.sha256});
    }
    await store.importFile(pkg.file);
    await check(op,pkg,pkg===merge?[merged,original,secondary]:[original]);
  }
  await assert.rejects(store.importFile(unsupported.file),error=>{
    steps.push({op:'reject',capability:unsupported.item.capability,signedAndVerified:true,error:error.message,
      requiredVersionShown:error.message.includes('99')});
    return /插件接口 v99/.test(error.message);
  });
  await check('previous still active',merge,[merged,original,secondary]);
  await store.change(id,'rollback');
  await check('rollback',rename,[original]);
  await store.change(id,'uninstall');
  await assert.rejects(store.importFile(unsupported.file));
  assert.equal(store.current(id),undefined);
  assert.deepEqual(store.snapshot().revisions,{});
  const after=await hashes();
  assert.deepEqual(after,before);
  console.log(JSON.stringify({before,steps,unsupportedColdInstall:'rejected',after},null,2));
} finally {await rm(dir,{recursive:true,force:true,maxRetries:3})}

