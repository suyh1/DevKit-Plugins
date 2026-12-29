// Exercise the public store in an already extracted service. No rebuild or edits to the host.
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {signedFixture} from './service-fixtures.mjs';

const [root]=process.argv.slice(2);
const modulePath=name=>path.join(root,name+'.mjs');
const storeModule='server/official-plugins',contract='shared/plugin-contract-v2';
const hash=async name=>createHash('sha256').update(await readFile(modulePath(name))).digest('hex');
const hashes=async()=>({store:await hash(storeModule),contract:await hash(contract)});
const before=await hashes();
const {configureOfficialPlugins}=await import(pathToFileURL(modulePath(storeModule)));
const {filterCatalog}=await import(pathToFileURL(modulePath(contract)));
const {validateCatalog,supportedPlugin}=await import(pathToFileURL(modulePath('server/plugin-catalog')));
const library=process.env.DEVKIT_MATRIX_PACKAGES;
const dir=await mkdtemp(path.join(tmpdir(),'devkit-catalog-evolution-'));
const steps=[];
try {
  const store=configureOfficialPlugins(path.join(dir,'profile'),{fetchPackage:()=>assert.fail('No network')});
  const load=async version=>{
    const {item,file,catalog}=await signedFixture(library,'evolution/'+version);
    const folder=await mkdtemp(path.join(dir,'offline-'));
    const copy=path.join(folder,item.filename);
    const [verified]=validateCatalog(JSON.parse(catalog));
    const bytes=await readFile(file);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),verified.sha256);
    assert.equal(supportedPlugin(verified),item.apiVersion===3);
    await writeFile(copy,bytes);
    await writeFile(path.join(folder,'plugin-catalog-v3.json'),catalog);
    return {item,file:copy};
  };
  const original='trial.repeat',secondary='trial.echo',merged='trial.unified';
  const initial=await load('1.0.0'),rename=await load('1.1.0'),merge=await load('2.0.0'),unsupported=await load('3.0.0');
  const id=initial.item.id;
  let registry;
  const check=async (op,{item},filters)=>{
    const active=store.current(id);
    assert.equal(active.sha256,item.sha256);
    assert.equal(active.categoryName,item.categoryName);
    assert.deepEqual(active.translations.categories[active.category],[item.categoryName,item.categoryEn]);
    assert.deepEqual(active.permissions,initial.item.permissions);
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
      const proof=JSON.parse(await readFile(path.join(library,'evolution','duplicate.json')));
      assert.throws(()=>validateCatalog(proof),/duplicate platform|重复/);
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

