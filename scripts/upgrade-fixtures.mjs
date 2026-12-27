// Isolated, unpublished acceptance packages. Only find files created in this run.
import {cp,readFile,writeFile,symlink,mkdir,open,realpath} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {buffer} from 'node:stream/consumers';
import path from 'node:path';
import assert from 'node:assert/strict';
import {ZipFile} from 'yazl';
import {ZipWriter,SplitDataWriter} from '@zip.js/zip.js';
import {root} from './descriptors.mjs';

export async function upgradeFixtures(temp) {
  const cwd=path.join(temp,'plugins-src');
  for (const name of ['package.json','registry','scripts','sdk','tool-ui','plugins/project-archive','plugins/mock-data',
    'plugins/image-tools','plugins/mermaid','plugins/project-todos','plugins/task-search','plugins/ssh-node'])
    await cp(path.join(root,name),path.join(cwd,name),{recursive:true});
  await symlink(path.join(root,'node_modules'),path.join(cwd,'node_modules'),'junction');
  async function update(file,...changes) {
    const target=path.join(cwd,'plugins',file);
    let text=(await readFile(target,'utf8')).replaceAll('\r\n','\n');
    for(const [from,to] of changes) {
      assert.ok(text.includes(from),'Fixture changed: '+file+' '+from);
      text=text.replace(from,to);
    }
    await writeFile(target,text);
  }
  for(const key of ['mock-data','project-archive','image-tools']) {
    const target=path.join(cwd,'plugins',key,'plugin.json');
    const p=JSON.parse(await readFile(target));
    p.version='9.0.0';
    if(key==='image-tools') {
      p.desktop[0].fields[0].entries.push(['png','PNG'],['avif','AVIF']);
      p.desktop[0].fields[1].hideWhen={key:'format',value:'png'};
      p.desktop[0].description='PNG 无损导出单个版本，WebP、JPEG 和 AVIF 对照目标质量。部分平台不支持 AVIF。';
      p.output='WebP、JPEG、PNG 或 AVIF 图片';
      p.outputEn='WebP, JPEG, PNG or AVIF image';
    } else if(key==='mock-data') {
      const count=p.desktop[0].fields.find(f=>f.key==='count');
      Object.assign(count,{default:'7',max:37});
      p.desktop[0].description='生成 1 至 37 条记录，默认 7 条。';
      p.input='输入 JSON 示例或 Schema，默认 7 条，最多 37 条。';
      p.inputEn='Use a JSON example or schema. Default 7, maximum 37.';
    } else {
      p.permissions.push({id:'delete-own',label:'删除自己的打包成品',risk:'destructive',detail:'仅删除自己的临时成品。'});
      p.actions=[{id:'remove-output',permission:'delete-own',scope:'own',write:true,entry:'workspaces/project-archive',
        surfaces:['desktop','portal'],maxBytes:512}];
      p.desktop[0].commands.push('删除我的打包成品');
      p.desktop[0].guide.permissions.push({key:'delete-own',detail:'仅能删除本人已完成且无人下载的临时成品。'});
    }
    await writeFile(target,JSON.stringify(p));
  }
  await update('image-tools/tool.ts',["['webp', 'jpeg']","['webp', 'jpeg', 'png', 'avif']"],
    ['const levels = [...new Set', "const levels = ext === 'png' ? [chosen] : [...new Set"],
    ["name: 'quality-' + q", "name: ext === 'png' ? 'lossless.png' : 'quality-' + q"]);
  await update('mock-data/tool.ts',['options.count ?? 10','options.count ?? 7'],['count > 1000','count > 37'],['1–1,000','1–37']);
  await update('project-archive/server/project-archive.mjs',
    ['const desktop = {', "const desktop = { 'delete-own': true,"],
    ['const jobs = new Map(),','const downloads = new Map();\n  const jobs = new Map(),'],
    ["if (action === 'status')", `if (action === 'remove-output') {
      if (!ctx['delete-own'] || !uuid.test(v.id) || Object.keys(v).some(k=>!['id','name'].includes(k))) denied();
      const j=findJob(v.id,ctx);
      if (ctx.owner !== j.owner || !j.finished || j.status !== '完成' || j.remoteId || j.products.length !== 1 ||
          j.products[0].name !== v.name || downloads.has(j.id)) denied();
      validateSession(ctx);
      // discard accepts a server-owned job, never a requested file or export directory.
      await discard(j);
      return {removed:true};
    }
    if (action === 'status')`],
    ['const signals = [rootsLifetime',`downloads.set(j.id,(downloads.get(j.id)??0)+1);
      stream.once('close',()=>{
        const count=downloads.get(j.id)-1;
        if(count) downloads.set(j.id,count); else downloads.delete(j.id);
      });
      const signals = [rootsLifetime`]);
  await update('project-archive/src/ArchiveResults.tsx',
    ['  download,','  removeOwn, download,'],['  download: boolean;', '  removeOwn: boolean; download: boolean;'],
    ['                {download &&',`                {removeOwn && job.status==='完成' && job.products.length===1 &&
                  <button disabled={busy} onClick={()=>action('remove-output',job.id,p.name)}>删除临时成品</button>}
                {download &&`]);
  await update('project-archive/src/ProjectArchive.tsx',
    ['download={download}',"download={download} removeOwn={admin || !!access?.['delete-own']}"],
    ["if (type === 'download') {",`if(type==='remove-output') {
              void act(async()=>{
                if (!await confirm({title:'删除自己的打包成品？',detail:'主机临时成品目录中的 '+name+' 将被删除。已另存的副本不受影响。',confirm:'删除',cancel:'取消'})) return;
                await remoteRequest('project-archive',type,{id,name});
                await refresh();
              });
              return;
            }
            if (type === 'download') {`]);
  const out=path.join(temp,'test-packages');
  execFileSync(process.execPath,['scripts/build.mjs','--dev-output',out,'mock-data','project-archive','image-tools'],{cwd,windowsHide:true});
  return out;
}

export async function exerciseMock(store) {
  const id='mock-data';
  const count=store.current(id).desktop[0].fields.find(f=>f.key==='count');
  assert.equal(count.default,'7');assert.equal(count.max,37);
  let response;
  globalThis.self={postMessage:value=>{ response=value; }};
  try {
    await import(pathToFileURL(store.publicFile(id,'tool.js')));
    for (const n of [undefined,37,38]) {
      await self.onmessage({data:{id,input:'{"name":"A"}',options:{count:n}}});
      if(n===38) assert.match(response.error,/37/);
      else assert.equal(JSON.parse(response.output).length,n??7);
    }
  } finally { delete globalThis.self; }
}

export async function exerciseArchive(store,temp,atomicFile) {
  const id='project-archive';
  const {createProjectArchive}=await import(pathToFileURL(store.file(id,'server/project-archive.mjs')));
  const source=path.join(temp,'app'),config=path.join(temp,'config');
  await mkdir(source);await mkdir(config);
  const file=path.join(source,'original.txt');
  await writeFile(file,'owned');
  const manager=await createProjectArchive(config,null,{
    configGroup:async (dir,name)=>{const f=path.join(dir,name);await mkdir(f,{recursive:true});return f},
    isInside:(dir,f)=>f===dir||f.startsWith(dir+path.sep),atomicFile,openSharedFile:async f=>({handle:await open(f)}),
    localFileTimestamp:()=> '20261213093000',zip:{ZipFile,ZipWriter,SplitDataWriter}
  });
  try {
    const root=await manager.request('add-root',{path:await realpath(source)});
    const make=async owner=>{
      const access={owner,create:true,download:true};
      const {id}=await manager.request('start',{rootId:root.id,mode:'current',excludes:[],format:'zip',requestId:randomUUID()},access);
      await manager.completion(id);
      const job=await manager.request('status',{id},access);
      assert.equal(job.status,'完成',job.error);
      return {id,name:job.products[0].name};
    };
    const first=await make('session:A'),second=await make('session:B');
    assert.equal(first.name,second.name);
    let owner='session:A',allowed=false;
    const audit=[];
    const remove=(value,late=false)=>store.invoke(id,'remove-output',value,{surface:'portal',
      session:()=>({principal:owner,allows:(_publisher,_plugin,_entry,p)=>allowed && p==='delete-own'}),
      audit:row=>audit.push(row.outcome)},({principal,input,authorize})=>{
        if (late) allowed=false;
        return manager.request('remove-output',input,{owner:principal,'delete-own':true,authorize});
      });
    await assert.rejects(remove(first));
    allowed=true;
    await assert.rejects(remove(second));
    await assert.rejects(remove({...first,path:file}));
    await assert.rejects(remove({...first,id:randomUUID()}));
    await assert.rejects(remove(first,true));
    allowed=true;
    const download=await manager.download(first,{owner,download:true});
    await assert.rejects(remove(first));
    assert.equal((await buffer(download.stream)).readUInt32LE(0),0x04034b50);
    assert.deepEqual(await remove(first),{removed:true});
    await assert.rejects(remove(first));
    owner='session:B';
    assert.equal((await buffer((await manager.download(second,{owner,download:true})).stream)).readUInt32LE(0),0x04034b50);
    assert.equal(await readFile(file,'utf8'),'owned');
    assert.equal(audit.filter(x=>x==='success').length,1);
    return audit;
  } finally { await manager.close(); }
}
