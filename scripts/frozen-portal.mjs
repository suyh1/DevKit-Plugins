import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

export async function exercisePortal(runtime, plugins, temp, probe) {
  const load = name => import(pathToFileURL(path.resolve(runtime, 'server', name + '.mjs')));
  const { createProjectHost } = await load('project-host');
  const { createPluginServices } = await load('plugin-services');
  const { createProjectStore } = await load('project-store');
  const directory = path.join(temp,'portal');
  const source = path.join(temp,'guest-project');
  await mkdir(source);
  const original = path.join(source,'original.txt');
  await writeFile(original,'original');
  const pluginServices = createPluginServices({plugins,directory,managers:{lan:()=>null,profile:true}});
  const store = await createProjectStore(directory);
  try {
  const host = await createProjectHost(store, path.join(runtime, 'dist'), {pluginServices});
  const listener = createServer();
  listener.listen(0,'127.0.0.1');
  await once(listener,'listening');
  const port = listener.address().port;
  await new Promise(resolve=>listener.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  const password = randomUUID();
  const section = 'project-archive';
  const panel=probe && probe.id+'-panel';
  const entryKey=panel && [probe.publisher,probe.logicalId,'workspaces',panel].join('/');
  const rights = allowed => ({...host.status().services,...(panel && {[panel]:{enabled:true,repeat:allowed}}),[section]:{enabled:true,create:true,download:true,'delete-own':allowed}});
  const publish = (allowed,legacy=false) => {
    const visitors=['alice','bob',...(panel ? ['limited'] : [])].map(name=>{
      const services=name==='limited' ? {...rights(false),[panel]:{enabled:false,repeat:false}} : rights(name==='bob'||allowed);
      // Before the upgrade the visitor could create and download, but the
      // delete permission did not exist. Revocation below sends explicit false.
      if(legacy && name==='alice')services[section]={enabled:true,create:true,download:true};
      return {name,password:host.status().running ? undefined : password,services};
    });
    const alice=visitors.find(v=>v.name==='alice').services[section];
    assert.equal(Object.hasOwn(alice,'delete-own'),!legacy);
    if(!legacy)assert.equal(alice['delete-own'],allowed);
    return host.start({host:'127.0.0.1',port,allowDefault:false,services:rights(true),visitors});
  };
  const report=[];
  async function render(cookie,mode) {
    const output=process.env.DEVKIT_PORTAL_EVIDENCE;
    if(!output) return;
    const profile=path.join(temp,'browser-'+mode);
    await mkdir(profile);
    await mkdir(output,{recursive:true});
    const env={...process.env,DEVKIT_PORTAL_CASE:JSON.stringify({origin,cookie,mode,output,profile,panel,entryKey})};
    delete env.ELECTRON_RUN_AS_NODE;
    const child=spawn(process.env.DEVKIT_TEST_ELECTRON,[path.join(import.meta.dirname,'frozen-portal-ui.cjs')],{
      env,windowsHide:true,stdio:['ignore','ignore','inherit'],timeout:60000
    });
    const [code]=await once(child,'exit');
    assert.equal(code,0,mode+' portal UI');
    report.push([mode,'1360 and 390']);
    if(panel && ['hidden','granted'].includes(mode))
      report.push(['C08',entryKey,mode,'deep links and command palette']);
  }
  const post = (url,body,cookie='') => fetch(origin+'/api/'+url,{method:'POST',headers:{cookie,origin,'content-type':'application/json'},body:JSON.stringify(body)});
  async function login(visitor,expected) {
    const response = await post('projects/login',{visitor,password});
    const access=await response.json();
    assert.equal(response.status,200,access.error);
    assert.equal(access.services[section].create,true);
    assert.equal(access.services[section].download,true);
    assert.equal(access.services[section]['delete-own'],expected);
    const cookie=response.headers.get('set-cookie').split(';')[0];
    const snapshot=await (await fetch(origin+'/api/official-plugins',{headers:{cookie}})).json();
    const row=snapshot.registry.sharing[section];
    for(const items of [row.permissions,row.guide.permissions])
      assert.equal(items.some(p=>p.key==='delete-own'),expected);
    if(panel && visitor==='limited'){
      assert.ok(!snapshot.registry.sharing[panel]);
      assert.ok(!snapshot.registry.workspaces[panel]);
      assert.ok(!snapshot.registry.entries[entryKey]);
      assert.ok(!snapshot.revisions[probe.id]);
      const res=await post(panel+'/repeat',{text:'test'},cookie);
      assert.equal(res.status,404);
      report.push([panel,'hidden',res.status]);
      return cookie;
    }
    if(panel){
      const entry=snapshot.registry.sharing[panel];
      assert.deepEqual(snapshot.registry.entries[entryKey],{route:panel,provider:probe.id});
      assert.equal(entry.guide.summary,'将原文连续输出两次。');
      assert.equal(entry.permissions.some(p=>p.key==='repeat'),expected);
      const result=await post(panel+'/repeat',{text:'sample'},cookie);
      assert.equal(result.status,expected?200:403);
      if(expected)assert.deepEqual(await result.json(),{output:'samplesample'});
      report.push([panel,expected?'granted':'denied',result.status]);
    }
    return cookie;
  }
  async function request(cookie,action,body,status=200) {
    const res=await post(section+'/'+action,body,cookie);
    const result=action==='download' && res.ok ? Buffer.from(await res.arrayBuffer()) : await res.json();
    assert.equal(res.status,status,action+' '+(result.error??res.status));
    if(action!=='status') report.push([action,status]);
    return result;
  }
  try {
    const {data:root} = await pluginServices.desktop(section,'add-root',{path:source},{});
    if(panel){
      assert.deepEqual(await pluginServices.command(panel,['abc']),{output:'abcabc'});
      report.push([panel,'command','abcabc']);
    }
    await publish(false,true);
    let alice=await login('alice',false);
    const bob=await login('bob',true);
    if(panel)await render(await login('limited',false),'hidden');
    const {id}=await request(alice,'start',{rootId:root.id,mode:'current',excludes:[],format:'zip',requestId:randomUUID()});
    let job;
    for(let i=0;i<100;i++) {
      job=await request(alice,'status',{id});
      if(job.status==='完成') break;
      await delay(50);
    }
    assert.equal(job.status,'完成',job.error);
    const product={id,name:job.products[0].name};
    await render(alice,'denied');
    await request(alice,'remove-output',product,403);
    assert.equal((await request(alice,'download',product)).readUInt32LE(0),0x04034b50);
    report.push(['V02','missing delete-own','create and download allowed','remove denied']);
    await publish(true);
    await request(alice,'remove-output',product,401);
    alice=await login('alice',true);
    await render(alice,'granted');
    const denied=await post(section+'/remove-output',product,bob);
    assert.ok([403,404].includes(denied.status),'other owner '+denied.status);
    report.push(['other-owner',denied.status]);
    await request(alice,'remove-output',{...product,path:original},403);
    await publish(false);
    await request(alice,'remove-output',product,401);
    if(panel)assert.equal((await post(panel+'/repeat',{text:'abc'},alice)).status,401);
    await request(await login('alice',false),'remove-output',product,403);
    report.push(['V02','explicit delete-own=false','prior session invalid','remove denied']);
    await publish(true);
    alice=await login('alice',true);
    assert.deepEqual(await request(alice,'remove-output',product),{removed:true});
    if(process.env.DEVKIT_PORTAL_EVIDENCE){
      const second=await request(alice,'start',{rootId:root.id,mode:'current',excludes:[],format:'zip',requestId:randomUUID()});
      let ready;
      for(let i=0;i<100;i++) {
        ready=await request(alice,'status',{id:second.id});
        if(ready.status==='完成')break;
        await delay(50);
      }
      assert.equal(ready.status,'完成');
      await render(alice,'confirm');
      const unavailable=await post(section+'/download',{id:second.id,name:ready.products[0].name},alice);
      assert.ok([403,404].includes(unavailable.status),'removed product '+unavailable.status);
      report.push(['confirmed-delete',unavailable.status]);
    }
    assert.equal(await readFile(original,'utf8'),'original');
    return report;
  } finally { await host.stop(); }
  } finally {
    try { await pluginServices.close(); } finally { await store.close(); }
  }
}
