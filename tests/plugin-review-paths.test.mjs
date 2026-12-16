import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {act} from 'react';
import {mountWorkspace} from './workspace-render.mjs';
import {serviceFixture} from './host-fixture/service.mjs';

async function temporary(t) {
 const path=await mkdtemp(join(tmpdir(),'devkit-review-'));
 t.after(()=>rm(path,{recursive:true,force:true}));return path;
}
function controls({container,window}){
 return {
  button(label){return [...container.querySelectorAll('button')].find(b=>b.textContent.includes(label))},
  async click(label){const b=this.button(label);assert.ok(b,label);await act(async()=>b.click())},
  async select(i,value){await act(async()=>{
   const element=container.querySelectorAll('select')[i];
   element.value=value;element.dispatchEvent(new window.Event('change',{bubbles:true}));
  })}
 }
}
test('SQLite schema extraction reads only metadata, respects revocation and preserves the selected file',async t=>{
 const folder=await temporary(t),file=join(folder,'local.sqlite');
 const db=new DatabaseSync(file);
 db.exec("CREATE TABLE orders (id INTEGER NOT NULL,name TEXT DEFAULT 'test');CREATE UNIQUE INDEX idx ON orders(name,id);INSERT INTO orders VALUES(1,'not-in-snapshot')");
 db.close();
 const bytes=await readFile(file);
 const {createDbWorkbench}=await serviceFixture('db-workbench');
 const manager=await createDbWorkbench(folder);t.after(()=>manager.close?.());
 const {connections:[conn]}=await manager.request('save-connection',{engine:'sqlite',name:'test',filePath:file,readOnly:true});
 const req={id:conn.id,table:'orders'};
 const data=await manager.request('table-details',req,{query:true,write:false});
 assert.deepEqual(data.columns[0],['id','INTEGER','是','']);
 assert.deepEqual(data.indexes[0],['idx','是','name, id']);
 assert.doesNotMatch(JSON.stringify(data),/not-in-snapshot|local.sqlite/);
 await assert.rejects(manager.request('table-details',req,{query:false}),/未授予/);
 await assert.rejects(manager.request('table-details',{...req,table:'missing'},{query:true}),/不可见/);
 assert.deepEqual(await readFile(file),bytes);
});
test('compare after permissions change filters stored snapshot sources on the service',async t=>{
 const folder=await temporary(t);
 const {createIncidentBlackbox}=await serviceFixture('incident-blackbox');
 let changed=false;
 const plugins=new Set(['containers']);
 const manager=await createIncidentBlackbox(folder,{
   plugins,
   containers:()=>({request:async()=>({containers:[{id:'docker',name:'private container',state:'running'}]})}),
   monitor:()=>({request:async()=>{
     if(changed)throw Error('monitor unavailable');
     return {monitors:[{id:'x',name:'hidden monitor',state:'up',samples:[{at:new Date().toISOString(),elapsed:13}]}]};
   }}),
   jar:()=>({request:async(action)=>action==='get'?{instances:[{id:'x',name:changed?'new':'old'}]}:action==='statuses'?[{id:'x',state:'running',pid:5}]:{}})
 });
 t.after(()=>manager.close());
 const before=(await manager.request('capture',{title:'one'})).snapshot;
 changed=true;
 const after=(await manager.request('capture',{title:'two'})).snapshot;
 const pair={before:before.id,id:after.id};
 const observed=await manager.request('compare',pair);
 assert.ok(observed.rows.some(x=>x.source==='容器'&&x.before?.name==='private container'));
 assert.ok(observed.rows.some(x=>x.source==='监控'&&x.coverage==='未知'&&x.reason==='样本不足'));
 plugins.delete('containers');
 const reduced=await manager.request('compare',pair);
 assert.doesNotMatch(JSON.stringify(reduced),/private container|容器/);
 const report=await manager.request('compare',pair,{sources:{jar:{enabled:true}}});
 assert.equal(report.rows.length,1);
 assert.equal(report.rows[0].reason,'名称');
 assert.deepEqual(report.summary.map(x=>x.source),['应用服务']);
 assert.doesNotMatch(JSON.stringify(report),/hidden monitor/);
});
test('mock coverage revocation removes project and finding rows without writing any mock',async t=>{
 let denied=false,saved='';
 const empty={value:[],refresh:async()=>{},error:''};
 const route={id:'m',name:'mock',path:'/item',method:'GET',project:'mine',published:false,statuses:[200]};
 const project={id:'p',name:'private project',endpoints:[{id:'api',path:'/item',method:'GET',responses:[{status:'200'}]}]};
 const app=await mountWorkspace(t,'mock-data',{edit:false},{
   'devkit:v1/related':{workspaceRestriction:()=>denied?'forbidden':''},
   'devkit:v1/endpoints':{readEndpoints:async()=>denied?[]:[project]},
   'devkit:v1/files':{saveText:async text=>{saved=text;return '已保存'}},
   'devkit:v1/collaboration':{
    useCollabList:()=>({...empty,value:[route]}),
    useLive:()=>({...empty,value:[project]}),
    collab:async(module,action)=>{assert.equal(action,'list');assert.equal(module,'mock');return [route]}
   }
 });
 const ui=controls(app);
 await ui.click('检查覆盖');await ui.select(0,'p');await ui.select(1,'1');
 assert.match(app.container.textContent,/缺响应/);
 await ui.click('另存覆盖统计');
 assert.equal(JSON.parse(saved).expected,1);
 assert.doesNotMatch(saved,/private project|endpoint|route/);
 denied=true;await app.render();
 assert.equal(ui.button('另存覆盖统计'),undefined);
 assert.doesNotMatch(app.container.textContent,/private project|缺响应|查看定义/);
 assert.match(app.container.textContent,/无法核对/);
});
test('document reference check jumps to a saved source and does not reveal missing target',async t=>{
 const pages=[{id:'source',revision:1,updated:new Date().toISOString(),title:'来源',project:'',folder:'测试',tags:[],body:'# 说明\n\n[引用](#knowledge/invisible)'}];
 let resource='';
 const app=await mountWorkspace(t,'documents',{canEdit:false,portal:true},{
  'devkit:v1/operations':{opsRequest:async()=>({pages,folders:['测试']})},
  'devkit:v1/navigation':{openWorkspaceLink:(_module,id)=>{resource=id}}
 });
 const ui=controls(app);await ui.click('检查引用');
 assert.doesNotMatch(app.container.textContent,/invisible/);
 assert.match(app.container.textContent,/第 3 行/);
 await ui.click('打开原文');assert.equal(resource,'source');
});
