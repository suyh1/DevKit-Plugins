import {it,expect,afterEach} from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createRename,validPath,open,guest} from './service/index.mjs';
import {directoryId,openNative,fileStamp} from './service/native.mjs';
import {beginRecord,replay,readRecord} from './service/records.mjs';
import {key,permitted} from './names.mjs';
import meta from './plugin.json';
import policy from './service/actions.json';

let cleanup: (() => Promise<void>)[]=[];
afterEach(async()=>{for(const fn of cleanup.splice(0).reverse()) await fn();});
const stat = (p:string)=>fs.lstat(p,{bigint:true});
const list = (rows:any[])=>rows.filter(r=>r.status==='ready').map(r=>r.id);
async function sandbox(names:string[]=['a.txt','b.txt']){
  const folder=await fs.realpath(await fs.mkdtemp(path.join(tmpdir(),'devkit-rename-')));
  const store=path.join(folder,'config'), root=path.join(folder,'目录 空格');
  cleanup.push(()=>fs.rm(folder,{recursive:true,force:true}));
  await fs.mkdir(store);
  await fs.mkdir(root);
  const file=(name:string)=>path.join(root,name);
  const write=(name:string,body=name)=>fs.writeFile(file(name),body);
  const read=(name:string)=>fs.readFile(file(name),'utf8');
  for (const name of names) await write(name);
  const manager=createRename(store);
  cleanup.push(()=>manager.close());
  const ctx={owner:4,authorize(){},dialog:{
    showOpenDialog:async()=>({filePaths:[root]}),showSaveDialog:async()=>({filePath:path.join(folder,'回执.jsonl')})
  }};
  let grant='';
  const call=async(action:string, input:any={},context=ctx)=>{
    const result=await manager.desktop(action,{grant,...input},context);
    if (result?.grant) grant=result.grant;
    return result;
  };
  const plan=(rows:any[], options={start:'1',width:'2'})=>call('preview',{ids:list(rows),options});
  const apply=(p:any,ids=list(p.rows))=>call('apply',{ids,plan:p.plan});
  return {root,folder,file,store,read,write,ctx,call,plan,apply};
}
it('requires explicit edit permissions for all shared file operations',()=>{
  expect(meta.contributes.workspaces).toEqual(['batch-rename']);
  for(const rule of Object.values(policy['workspaces/batch-rename'])) expect(rule).toMatchObject({ surfaces:expect.arrayContaining(['portal']), permission:'edit' });
  expect(permitted('..')).toBe(false);
  expect(permitted('COM¹.txt')).toBe(false);
  expect(permitted('C:\\folder')).toBe(false);
  expect(key('é')).toBe(key('e\u0301'));
  expect(validPath('x'.repeat(251),'file.pdf','win32')).toBe(false);
  expect(validPath('x'.repeat(1015),'éééé','darwin')).toBe(false);
  expect(validPath('x'.repeat(4000),'文'.repeat(32),'linux')).toBe(false);
});
it('keeps the exclusive OS operation even if a competing writer wins after preview',async({skip})=>{
  const {root,read,file,write}=await sandbox();
  const info={root,directory:directoryId(await stat(root))};
  const request={...info,from:'a.txt',to:'重名.txt',expected:fileStamp(await stat(file('a.txt')))};
  let helper;
  try{helper=openNative()} catch{skip();return;}
  cleanup.push(async()=>helper.close());
  if(await helper.request(info)!=='ready') {skip();return;}
  await write(request.to,'外部文件');
  expect(await helper.request(request)).toMatch(/occupied|locked/);
  expect(await read(request.to)).toBe('外部文件');
  expect(await read(request.from)).toBe('a.txt');
  await write(request.from,'原文件发生变化');
  expect(await helper.request({...request,to:'new.txt'})).toBe('changed');
  expect(await read(request.from)).toBe('原文件发生变化');
},25000);
it('processes only selected rows using frozen numbers and restores verified identities after fresh authorization',async({skip})=>{
  const {call,plan,apply,read,file}=await sandbox(['a.txt',"汉 字'$&.txt"]);
  const view=await call('choose');
  if(view.notice){skip();return;}
  const p=await plan(view.rows);
  expect(p.rows.map((r:any)=>r.to)).toEqual(['a-01.txt',"汉 字'$&-02.txt"]);
  expect(await read('a.txt')).toBe('a.txt');
  await expect(apply({...p,plan:'stale'})).rejects.toThrow('预演');
  const r=await apply(p,[1]);
  expect(r.rows.map((x:any)=>x.status)).toEqual(['done']);
  expect(await read("汉 字'$&-02.txt")).toBe("汉 字'$&.txt");
  expect(await read('a.txt')).toBe('a.txt');
  await expect(apply(p)).rejects.toThrow('预演');
  await call('release');
  await expect(call('record',{record:r.record})).rejects.toThrow('授权');
  expect((await call('choose')).history[0].id).toBe(r.record);
  const undo=await call('undo',{record:r.record});
  expect((await apply(undo)).rows[0].status).toBe('done');
  expect(await read("汉 字'$&.txt")).toBe("汉 字'$&.txt");
  await expect(stat(file("汉 字'$&-02.txt"))).rejects.toMatchObject({code:'ENOENT'});
},35000);
it('skips changed identities and occupied names, retries only unfinished rows, and cannot undo over replacements',async({skip})=>{
  const {call,plan,apply,file,read,write}=await sandbox(['a.txt','b.txt','c.txt']);
  const view=await call('choose');
  if(view.notice){skip();return;}
  const p=await plan(view.rows);
  await write('a-01.txt','新文件');
  await write('c.txt','内容发生变化');
  const r=await apply(p);
  expect(r.rows.map((x:any)=>x.status)).toEqual(['skipped','done','skipped']);
  expect(await read('a-01.txt')).toBe('新文件');
  expect(await read('a.txt')).toBe('a.txt');
  expect(await read('c.txt')).toBe('内容发生变化');
  await fs.unlink(file('a-01.txt'));
  const retry=await call('retry',{record:r.record});
  expect(retry.rows.map((x:any)=>x.from)).toEqual(['a.txt','c.txt']);
  expect(retry.rows.map((x:any)=>x.status)).toEqual(['ready','blocked']);
  const second=await apply(retry);
  expect(second.rows[0].to).toBe('a-01.txt');
  await write('b.txt','后来文件');
  const blocked=await call('undo',{record:r.record});
  expect(blocked.rows).toHaveLength(1);
  expect(blocked.rows[0].status).toBe('blocked');
  expect(await read('b.txt')).toBe('后来文件');
  await fs.rename(file('a-01.txt'),file('original.txt'));
  await write('a-01.txt','X.txt');
  const replaced=await call('undo',{record:second.record});
  expect(replaced.rows[0].status).toBe('blocked');
  await expect(apply(replaced,[0])).rejects.toThrow('选择');
  expect(await read('a-01.txt')).toBe('X.txt');
  expect(await read('original.txt')).toBe('a.txt');
},35000);
it('rejects changed grants, reserved names, equivalent names, links, directories and invalid row sets',async()=>{
  const {root,file,ctx,call,folder}=await sandbox();
  await fs.mkdir(file('目录'));
  await fs.link(file('b.txt'),file('硬链接'));
  await fs.symlink(path.join(folder,'config'),file('目录链接'),'junction');
  const view=await call('choose');
  expect(list(view.rows)).toHaveLength(1);
  await expect(call('preview',{ids:[0,0],options:{start:'1'}})).rejects.toThrow('重复');
  await expect(call('preview',{ids:[-1],options:{start:'1'}})).rejects.toThrow('选择');
  for (const replace of ['A','B','COM3','../filename','x'.repeat(255)]) {
    const p=await call('preview',{ids:list(view.rows),options:{find:'a',replace}});
    expect(p.rows[0].status).toBe('blocked');
  }
  await expect(call('refresh',{}, {...ctx,owner:9})).rejects.toThrow('授权');
  await expect(call('refresh',{}, {...ctx,authorize(){throw Error('撤销')}})).rejects.toThrow('撤销');
  await fs.rename(root,path.join(folder,'原目录'));
  await fs.mkdir(root);
  await expect(call('refresh')).rejects.toThrow('授权目录');
},25000);
it('persists intents before writes, excludes ambiguous results from both actions, exports unknown versions without overwriting',async()=>{
  const {root,store,call,file}=await sandbox();
  const grant={root,directory:directoryId(await stat(root))};
  const rows=[];
  for(const from of ['a.txt','b.txt']){
    const s=await stat(file(from));
    rows.push({from,to:'new-'+from,stamp:fileStamp(s),change:String(s.ctimeNs)});
  }
  const journal=await beginRecord(store,grant,'rename',rows);
  await journal.append({id:0,status:'intent'});
  await journal.close();
  const raw=await readRecord(store,grant,journal.id);
  expect(replay(Buffer.concat([raw,Buffer.from('{"id":0')]),grant).rows.map((r:any)=>r.status)).toEqual(['uncertain','pending']);
  const view=await call('choose');
  const record=view.history[0].id;
  await expect(call('undo',{record})).rejects.toThrow('没有');
  expect((await call('retry',{record})).rows.map((r:any)=>r.from)).toEqual(['b.txt']);
  const subdir=path.join(store,'batch-rename');
  const json=path.join(subdir,(await fs.readdir(subdir))[0],record);
  const unknown=raw.toString().replace('"version":1','"version":7');
  await fs.writeFile(json,unknown);
  for(const action of ['record','retry','undo']) await expect(call(action,{record})).rejects.toThrow('只能导出');
  await expect(call('record',{record:'../other'})).rejects.toThrow('找不到');
  const exported=await call('export',{record});
  expect(await fs.readFile(exported,'utf8')).toBe(unknown);
  await expect(call('export',{record})).rejects.toThrow('未占用');
},25000);
it('stops after the current operation without attempting subsequent files',async({skip})=>{
  const {call,plan,apply,read}=await sandbox();
  const view=await call('choose');
  if(view.notice){skip();return;}
  const p=await plan(view.rows);
  const pending=apply(p);
  await expect(call('refresh')).rejects.toThrow('正在处理');
  expect((await call('stop')).stopped).toBe(true);
  const r=await pending;
  expect(r.complete).toBe(false);
  expect(r.rows.map((x:any)=>x.status)).toEqual(['pending','pending']);
  expect(await read('a.txt')).toBe('a.txt');
  expect(await read('b.txt')).toBe('b.txt');
  expect((await call('retry',{record:r.record})).rows).toHaveLength(2);
},25000);

it('names the exported preview and receipt by direction and keeps the selection on cancel',async({skip})=>{
  const {ctx,call,plan,apply}=await sandbox();
  const view=await call('choose');
  if(view.notice){skip();return;}
  const names:string[]=[];
  const cancel={...ctx,dialog:{...ctx.dialog,showSaveDialog:async({defaultPath}:{defaultPath:string})=>{
    names.push(defaultPath);
    return {canceled:true};
  }}};
  const check=async(stage:any)=>{
    expect(await call('export',{plan:stage.plan},cancel)).toBeNull();
    const receipt=await apply(stage);
    expect(await call('export',{record:receipt.record},cancel)).toBeNull();
    expect((await call('record',{record:receipt.record})).complete).toBe(true);
    return receipt.record;
  };
  const record=await check(await plan(view.rows));
  await check(await call('undo',{record}));
  expect(names).toEqual([
    expect.stringMatching(/^文件改名预演-.+\.json$/),expect.stringMatching(/^文件改名回执-.+\.jsonl$/),
    expect.stringMatching(/^文件撤回预演-.+\.json$/),expect.stringMatching(/^文件撤回回执-.+\.jsonl$/),
  ]);
},25000);

it('separates shared rename selections by session and refuses visitor control or protected folders', async () => {
  const {root,store}=await sandbox();
  const manager=await open({directory:store});
  cleanup.push(()=>manager.close());
  const send=(token:string,admin:unknown,edit:boolean, action='choose', input:object={directory:root},visitor='user')=>
    guest(manager,{action,section:'batch-rename',token,services:{'batch-rename':{edit}},
      session:{visitor,remoteAdmin:admin},body:async()=>({...input,remoteAdmin:true}),
      ensureCurrentSession(){},json:(status:number,data:any)=>({status,data})});
  expect((await send('user',false,true)).status).toBe(403);
  expect((await send('user',true,false)).status).toBe(403);
  await expect(send('admin',true,true,'choose',{directory:store})).rejects.toThrow();
  const {data}=await send('admin',true,true);
  expect(data.root).toBe(root);
  await expect(send('other',true,true,'refresh',{grant:data.grant})).rejects.toThrow('授权');
  for (const flag of [false,undefined,'true',1])
    expect((await send('password',flag,true,'choose',{directory:root},'')).status).toBe(403);
  expect((await send('password',true,false,'choose',{directory:root},'')).status).toBe(403);
  expect((await send('',true,true,'choose',{directory:root},'')).status).toBe(403);
  const password=await send('password',true,true,'choose',{directory:root},'');
  expect(password.data.root).toBe(root);
  await expect(send('second',true,true,'refresh',{grant:password.data.grant},'')).rejects.toThrow('授权');
  await manager.release('password');
  await expect(send('password',true,true,'refresh',{grant:password.data.grant},'')).rejects.toThrow('授权');
  await manager.release('admin');
  await expect(send('admin',true,true,'refresh',{grant:data.grant})).rejects.toThrow('授权');
});
