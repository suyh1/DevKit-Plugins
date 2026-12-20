// node --expose-gc scripts/bench-services.mjs
// Run after fetching the baseline commit. All databases and boards are fixtures.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';
import * as atomic from '../tests/host-fixture/atomic-file.mjs';
import * as records from '../plugins/mock-data/server/collab-record.mjs';
import { queryPreview } from '../plugins/db-workbench/service/sql-rows.mjs';
import { sseBlocks } from '../plugins/protocol-lab/service/sse.mjs';

const baseline = 'fd675b7ca23731d19737fba9fdf50cdfe5eefd98';
const root = path.resolve(import.meta.dirname,'..');
const before = file => execFileSync('git', ['show',baseline+':'+file], { cwd:root, windowsHide:true, encoding:'utf8' });
const load = source => import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const legacy = await load(before('plugins/db-workbench/service/sql-rows.mjs'));
const temp = await mkdtemp(path.join(tmpdir(),'devkit-service-bench-'));
async function service(id, old, bindings = {}) {
  const compiled = await build({
    absWorkingDir:root, entryPoints:['plugins/'+id+'/service/index.mjs'], platform:'node', format:'cjs',
    target:'node24', bundle:true, write:false, external:['devkit:service'],
    plugins:old?[{name:'baseline',setup(build) {
      build.onLoad({filter:/\.mjs$/}, ({path:file}) => ({
        contents:before(path.relative(root,file).replaceAll('\\','/')), loader:'js',
      }));
    }}]:[],
  });
  const mod = await load('export function register(api) { const module={exports:{}}; ' +
    'const require = key => key === "devkit:service" ? api : process.getBuiltinModule(key);\n' +
    compiled.outputFiles[0].text + '\nreturn module.exports; }');
  return mod.register({...atomic,...records,...bindings});
}

const median = values => +values.sort((a,b)=>a-b)[Math.floor(values.length/2)].toFixed(3);
async function compare(name, run) {
  const samples = [[],[]], heap = [[],[]];
  for (let trial=0;trial<=5;trial++) {
    for(const side of trial%2 ? [0,1] : [1,0]) {
      global.gc?.();
      const start = process.memoryUsage().heapUsed;
      const t = performance.now();
      const result = await run(side);
      const elapsed = performance.now()-t;
      const delta = process.memoryUsage().heapUsed-start;
      assert.ok(result);
      if (trial) { samples[side].push(elapsed); heap[side].push(delta / 1048576); }
    }
  }
  console.log(name, { medianMs:samples.map(median), ...(name.includes('CSV') && {heapDeltaMiB:heap.map(median)}) });
}

async function parsers() {
  const text = 'report\n' + 'A'.repeat(3*1024*1024) + '\n';
  const preview = [legacy.queryPreview,queryPreview];
  assert.deepEqual(preview[0](text,true),preview[1](text,true));
  await compare('CSV 3 MiB',i=>preview[i](text,true));
  const block = Buffer.from('data: '+JSON.stringify({content:'a'.repeat(2*1024*1024-30)})+'\n\n');
  const pieces = Array.from({length:Math.ceil(block.length/4096)},(_,i)=>block.subarray(i*4096,i*4096+4096));
  await compare('SSE 2 MiB / 4 KiB chunks',i=>{
    let size=0;
    if (!i) {
      // Original decoder loop, excluding socket IO and frame history in both runs.
      const decoder=new TextDecoder();
      let buf='';
      for (const value of pieces) {
        buf+=decoder.decode(value,{stream:true});
        const blocks=buf.split(/\r?\n\r?\n/);
        buf=blocks.pop()||'';
        for (const part of blocks) if (part.trim()) size+=Buffer.from(part,'utf8').length;
      }
    } else {
      const read=sseBlocks((_,bytes)=>{size+=bytes;});
      pieces.forEach(read);
    }
    assert.equal(size,block.length-2);
    return size;
  });
}
async function tables() {
  const filePath=path.join(temp,'tables.db');
  const db=new DatabaseSync(filePath);
  const tables=Array.from({length:64},(_,i)=>({table:'t'+i}));
  for(const {table} of tables) db.exec('CREATE TABLE '+table+'(id INTEGER PRIMARY KEY, title TEXT UNIQUE, value INTEGER)');
  db.close();
  const run=[];
  for(const old of [true,false]) {
    const api=await service('db-workbench',old);
    const manager=await api.createDbWorkbench(path.join(temp,'db'+old));
    const {connections:[{id}]}=await manager.request('save-connection',{engine:'sqlite',name:'local',filePath});
    run.push(async()=>{
      const result=[];
      if (old) for (const {table} of tables) result.push(await manager.request('table-details',{id,table}));
      else for (let i=0;i<tables.length;i+=8) result.push(...(await manager.request('table-details',{id,tables:tables.slice(i,i+8)})).details);
      return result;
    });
  }
  assert.deepEqual(await run[0](),await run[1]());
  await compare('SQLite 64 tables',i=>run[i]());
}
async function boards() {
  const mark={tool:'pen',width:2,color:'#112233',text:'',points:Array.from({length:200},(_,i)=>[i*7,i*3])};
  const rows=Array.from({length:32},()=>({...records.newRecord(),name:'画布',width:1600,height:900,image:false,
    marks:Array.from({length:500},()=>({...records.newRecord(),author:'主机',...mark}))}));
  const json=JSON.stringify(rows), bytes=[0,0], managers=[];
  for(const old of [true,false]) {
    const i=+!old, directory=path.join(temp,'boards'+i);
    await mkdir(path.join(directory,'collaboration'),{recursive:true});
    await writeFile(path.join(directory,'collaboration/whiteboard.json'),json);
    const api=await service('whiteboard',old,{atomicFile:async(file,data,...args)=>{
      bytes[i]+=Buffer.byteLength(data);
      return atomic.atomicFile(file,data,...args);
    }});
    managers.push(await api.open({directory,section:'whiteboard'}));
  }
  const id=rows[0].id;
  await compare('Whiteboard 32 boards, one stroke including atomic write (after migration)',i=>{
    bytes[i]=0;
    return managers[i].request('mark',{id,mark});
  });
  console.log('Last stroke bytes',bytes);
  for (const manager of managers) {
    assert.equal((await manager.request('read',{id})).marks.length,506);
    await manager.close();
  }
}
async function radar() {
  const metrics=Object.fromEntries('os arch glibc cpus memoryGb diskRoot ulimitNofile node java python nginx containerRuntime git'.split(' ').map(key=>[key,'9999']));
  const hosts=Array.from({length:20},(_,i)=>({id:randomUUID(),name:'host'+i,address:'host'+i,error:'',reachable:true,
    collectedAtMs:Date.now(),metrics,envHashes:{},files:Object.fromEntries(Array.from({length:50},(_,j)=>['f-'+i+'-'+j,'0123456789ab']))}));
  const scans=Array.from({length:20},()=>({id:randomUUID(),profileId:'x',profileName:'x',scannedAt:new Date().toISOString(),hosts}));
  const managers=[],files=[];
  for (const old of [true,false]) {
    const api=await service('fleet-radar',old);
    const directory=path.join(temp,'radar'+old), file=path.join(directory,'fleet-radar/state.json');
    await mkdir(path.dirname(file),{recursive:true});
    await writeFile(file,JSON.stringify({scans}));
    managers.push(await api.createFleetRadar(directory));
    files.push(file);
  }
  const get=async i=>JSON.stringify(await managers[i].request('get',i?{view:'summary'}:{}));
  await compare('Fleet 20 hosts x 50 distinct files x 20 scans, history + JSON',get);
  console.log('History bytes',await Promise.all([0,1].map(async i=>Buffer.byteLength(await get(i)))));
  const original=(await managers[0].request('get')).scans[0];
  const {scan}=await managers[1].request('get',{view:'detail',id:original.id});
  assert.deepEqual(scan,original);
  console.log('Single detail bytes',Buffer.byteLength(JSON.stringify({scan})));
  for(const manager of managers) {
    await manager.request('save-profile',{name:'fixture',hostIds:['offline'],view:'summary'});
    await manager.close();
  }
  console.log('State file bytes',await Promise.all(files.map(async f=>(await stat(f)).size)));
}
try {
  console.log({baseline,node:process.version,platform:process.platform,arch:process.arch,gc:!!global.gc,trials:5});
  await parsers();
  await tables();
  await boards();
  await radar();
} finally { await rm(temp,{recursive:true,force:true,maxRetries:3}); }
