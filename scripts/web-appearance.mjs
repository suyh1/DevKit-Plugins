import {spawn} from 'node:child_process';
import {randomUUID,generateKeyPairSync,sign} from 'node:crypto';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdir,readFile,mkdtemp,writeFile,copyFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

async function port() {
  const listener=createServer();
  listener.listen(0,'127.0.0.1');
  await once(listener,'listening');
  const value=listener.address().port;
  await new Promise(resolve=>listener.close(resolve));
  return value;
}
export async function webAppearance(runtime,plugins,temp,updates) {
  const output=process.env.DEVKIT_PORTAL_EVIDENCE;
  assert.ok(output && process.env.DEVKIT_TEST_ELECTRON);
  await mkdir(output,{recursive:true});
  const load=name=>import(pathToFileURL(path.resolve(runtime,'server',name+'.mjs')));
  const {createProjectHost}=await load('project-host');
  const {createProjectStore}=await load('project-store');
  const {createCollabStore}=await load('collab-store');
  const {createTransferLinks}=await load('transfer-links');
  const {runPluginCommand}=await load('plugin-commands');
  const dir=path.join(temp,'web-appearance'),dist=path.join(runtime,'dist');
  const projects=await createProjectStore(dir);
  let host,inbox,links,child;
  try {
    host=await createProjectHost(projects,dist,{});
    inbox=await createCollabStore(dir);
    links=await createTransferLinks(dir,dist,inbox,plugins,{loopback:true});
    const themes=()=>plugins.snapshot().extensions.filter(e=>e.tokensVersion);
    const list=themes();
    assert.equal(list.length,11);
    assert.ok(list.every(e=>!e.sharedWith.length));
    const access=async scope=>{
      for(const theme of list)await runPluginCommand(plugins,['theme-access',theme.provider,theme.id,scope]);
    };
    await assert.rejects(plugins.shareTheme({id:list[0].provider,entry:list[0].id,revision:'wrong',surfaces:['portal']}));
    await assert.rejects(plugins.shareTheme({id:list[0].provider,entry:list[0].id,revision:list[0].revision,surfaces:['desktop']}));
    const password=randomUUID(),visitor='reader', p=await port();
    const services={...host.status().services,projects:{enabled:true}};
    await host.start({host:'127.0.0.1',port:p,allowDefault:false,services,visitors:[{name:visitor,password,services}]});
    const origin='http://127.0.0.1:'+p;
    const response=await fetch(origin+'/api/projects/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({visitor,password})});
    assert.equal(response.status,200,await response.text());
    const cookie=response.headers.get('set-cookie').split(';')[0];
    const guest=async()=>((await (await fetch(origin+'/api/official-plugins',{headers:{cookie}})).json()).extensions??[]);
    const [quick]=await links.save([await port()]);
    const transfer=quick.addresses[0];
    assert.match(transfer,/^http:\/\/127\.0\.0\.1:\d+$/);
    assert.deepEqual(await guest(),[]);
    await access('transfer');
    assert.deepEqual(await guest(),[]);
    await access('both');
    const available=await guest();
    assert.equal(available.length,11);
    for(const item of available){
      assert.deepEqual(item.surfaces,['portal']);
      assert.equal(item.revision,undefined);
      assert.equal(item.provider,'');
    }
    const profile=await mkdtemp(path.join(temp,'web-profile-'));
    const env={...process.env, DEVKIT_WEB_CASE:JSON.stringify({origin,cookie,transfer,profile,output,live:Boolean(updates),themes:list.map(e=>({id:e.id,bg:[e.light.bg,e.dark.bg]}))})};
    delete env.ELECTRON_RUN_AS_NODE;
    child=spawn(process.env.DEVKIT_TEST_ELECTRON,[path.join(import.meta.dirname,'web-appearance.cjs')],{env,windowsHide:true,stdio:['ignore','ignore','inherit','ipc'],timeout:180000});
    const exit=once(child,'exit');
    const report=await Promise.race([once(child,'message').then(([msg])=>msg),exit.then(([code])=>{throw Error('Web test exited early '+code)})]);
    assert.equal(report.cases,144);
    const stage=async command=>{
      const received=once(child,'message');
      child.send(command);
      const [ack]=await Promise.race([received,exit.then(([code])=>{throw Error('Web phase '+command+' exited '+code)})]);
      assert.equal(ack,command);
    };
    for (const [i,keep] of [[1,'transfer'],[3,'portal']]) {
      const theme=list[i];
      await plugins.shareTheme({id:theme.provider,entry:theme.localId??theme.id,revision:theme.revision,surfaces:[keep]});
    }
    await stage('partial');
    report.pairs={portal:[list[0].id,list[1].id],transfer:[list[2].id,list[3].id],refresh:true,selectiveRevocation:true};
    await access('none');
    assert.deepEqual(await guest(),[]);
    if(updates){
      await stage('revoked');
      await access('both');
      await stage('original');
      for(const {provider} of list){
        await updates.get(provider).upgrade();
        assert.equal(plugins.current(provider).version,'9.0.0');
      }
      assert.deepEqual(await guest(),[]);
      await stage('reauthorize');
      await access('both');
      await stage('upgraded');
      for(const {provider} of list) await plugins.change(provider,'uninstall');
      assert.deepEqual(await guest(),[]);
      await stage('removed');
      report.live=list.map(e=>({id:e.id,surfaces:['portal','transfer'],original:e.light['panel-radius'],
        upgraded:'17px',newConsent:true,uninstalled:true}));
      for(const {provider} of list)await updates.get(provider).restore();
      child.send('done');
    }else child.send('revoked');
    assert.equal((await exit)[0],0);
    return {...report,revoked:true};
  } finally {
    const errors=[];
    for(const close of [
      ()=>{if(child?.exitCode===null)child.kill();},
      ()=>links?.close(), ()=>inbox?.close(), ()=>host?.stop(), ()=>projects.close(),
    ]) {
      try { await close(); } catch(error) { errors.push(error); }
    }
    if(errors.length)throw new AggregateError(errors,'网页主题测试未能释放全部资源');
    await assert.rejects(readFile(path.join(dir,'.lock')),{code:'ENOENT'});
  }
}
if(import.meta.main){
  const runtime=process.env.DEVKIT_HOST_REPO;
  const tmp=await mkdtemp(path.join(tmpdir(),'appearance-'));
  try {
    const {privateKey,publicKey}=generateKeyPairSync('ed25519');
    const {configureOfficialPlugins}=await import(pathToFileURL(path.join(runtime,'server/official-plugins.mjs')));
    const store=configureOfficialPlugins(path.join(tmp,'store'),{publicKey,fetchPackage:()=>assert.fail()});
    const {plugins}=JSON.parse(await readFile('dist/official-plugins.json'));
    const data={schema:2,plugins:plugins.filter(p=>p.kind==='theme')};
    const proof={...data,signature:sign(null,Buffer.from(JSON.stringify(data)),privateKey).toString('base64')};
    await writeFile(path.join(tmp,'official-plugins.json'),JSON.stringify(proof));
    for(const item of data.plugins) {
      const file=path.join(tmp,item.filename);
      await copyFile(path.join('dist',item.filename),file);
      await store.importFile(file);
    }
    console.log(await webAppearance(runtime,store,tmp));
  }finally{await rm(tmp,{recursive:true,force:true,maxRetries:3})}
}
