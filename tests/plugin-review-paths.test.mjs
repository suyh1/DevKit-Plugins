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
   const element=typeof i==='string'?container.querySelector(i):container.querySelectorAll('select')[i];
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
test('comparison refresh, export and grant changes discard stale sources and pending exports',async t=>{
 const at='2026-12-16T12:00:00Z';
 const items=['a','b','c'].map(id=>({id,title:id,project:'',severity:'P2',portCount:0,capturedAt:at}));
 const detail={...items[0],host:{},timeline:[],sections:{services:[],ports:[],logSnippets:[]}};
 let allowed=true,restricted=false,pending,hold=false;
 const saved=[];
 const data=source=>({from:at,to:at,summary:[{source,changed:1,unknown:0,before:'ok',after:'ok'}],
   rows:[{source,reason:'名称',coverage:'完整',before:{name:source+'对象',status:'ok'}}]});
 const app=await mountWorkspace(t,'incident-blackbox',{canEdit:false,canCapture:false},{
   'devkit:v1/related':{workspaceRestriction:id=>restricted&&id==='monitor'?'已撤销':''},
   'devkit:v1/files':{saveText:async text=>{saved.push(text);return '已保存'}},
   'devkit:v1/operations':{opsRequest:async(_id,action,payload)=>{
     if(action==='get')return {items:items.slice()};
     if(action==='detail')return {snapshot:detail};
     assert.equal(action,'compare');
     if(hold){hold=false;return new Promise(resolve=>{pending=resolve})}
     return data(payload.before==='b'&&allowed?'监控':'容器');
   }}
 });
 const ui=controls(app);
 await ui.click('快照对照');await ui.select('.incident-compare select','b');
 assert.match(app.container.textContent,/监控对象/);
 allowed=false;
 await ui.click('另存脱敏摘要');
 assert.equal(saved.length,1);
 assert.doesNotMatch(saved[0],/监控|对象/);
 assert.doesNotMatch(app.container.textContent,/监控对象/);
 assert.match(app.container.textContent,/容器对象/);
 allowed=true;await ui.click('刷新');
 assert.match(app.container.textContent,/监控对象/);
 hold=true;await ui.click('另存脱敏摘要');await ui.select('.incident-compare select','c');
 await act(async()=>pending(data('监控')));
 assert.equal(saved.length,1);
 assert.doesNotMatch(app.container.textContent,/监控对象/);
 await ui.select('.incident-compare select','b');
 hold=true;await ui.click('另存脱敏摘要');
 allowed=false;restricted=true;await app.render();
 await act(async()=>pending(data('监控')));
 assert.equal(saved.length,1);
 assert.doesNotMatch(app.container.textContent,/监控对象/);
 assert.equal(ui.button('另存脱敏摘要'),undefined);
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
async function waitForReferenceResults({container}) {
 // The reference index is built asynchronously. Check the actual result, never the loading placeholder.
 const deadline=Date.now()+10000;
 while(container.querySelector('.kb-check-list') && container.textContent.includes('正在检查引用') && Date.now()<deadline)
   await act(async()=>{await new Promise(resolve=>setTimeout(resolve,15))});
 assert.doesNotMatch(container.textContent,/正在检查引用/);
}
test('document reference check jumps to a saved source and does not reveal missing target',async t=>{
 const pages=[{id:'source',revision:1,updated:new Date().toISOString(),title:'来源',project:'',folder:'测试',tags:[],body:'# 说明\n\n[引用](#knowledge/invisible)'}];
 let resource='';
 const app=await mountWorkspace(t,'documents',{canEdit:false,portal:true},{
  'devkit:v1/operations':{opsRequest:async()=>({pages,folders:['测试']})},
  'devkit:v1/navigation':{openWorkspaceLink:(_module,id)=>{resource=id}}
 });
 const ui=controls(app);await ui.click('检查引用');
 await waitForReferenceResults(app);
 assert.doesNotMatch(app.container.textContent,/invisible/);
 assert.match(app.container.textContent,/第 3 行/);
 await ui.click('打开原文');assert.equal(resource,'source');
});
test('read-only reference checks restore filters, scroll and focus for first and last results',async t=>{
 const pages=[{id:'source',revision:1,updated:new Date().toISOString(),title:'来源',project:'',folder:'测试/子目录',tags:[],
   body:Array.from({length:57},(_,i)=>'[引用](#knowledge/missing'+i+')').join('\n\n')}];
 let resource='';
 const app=await mountWorkspace(t,'documents',{canEdit:false,portal:true},{
   'devkit:v1/operations':{opsRequest:async()=>({pages,folders:[]})},
   'devkit:v1/navigation':{useWorkspaceResource:()=>resource,openWorkspaceLink:(_module,id)=>{resource=id}}
 });
 const ui=controls(app);await ui.click('检查引用');
 await waitForReferenceResults(app);
 await ui.select(0,'测试');await ui.select(1,'source');await ui.select(2,'不可核实');
 await ui.click('再显示 50 条');
 const list=()=>app.container.querySelector('.kb-check-list');
 for(const i of [0,56]){
   list().scrollTop=i*60;
   await act(async()=>list().querySelectorAll('[data-issue]')[i].click());
   assert.equal(app.container.querySelector('.kb-location')?.dataset.kbLine,String(i*2));
   await ui.click('返回引用检查');
   assert.deepEqual(Array.from(app.container.querySelectorAll('select'),e=>e.value),['测试','source','不可核实']);
   assert.equal(list().scrollTop,i*60);
   assert.equal(app.window.document.activeElement,list().querySelectorAll('[data-issue]')[i]);
 }
 await app.render({active:false});await app.render({active:true});await ui.click('检查引用');
 assert.equal(app.container.querySelectorAll('select')[2].value,'');
});
test('reference navigation preserves existing drafts and only applies matching line numbers',async t=>{
 const page={id:'source',revision:1,updated:new Date().toISOString(),title:'来源',project:'',folder:'',tags:[],
   body:'标题\r\n\r\n[引用](#knowledge/missing)'};
 let resource='';
 const app=await mountWorkspace(t,'documents',{canEdit:true},{
   'devkit:v1/operations':{opsRequest:async()=>({pages:[page],folders:[]})},
   'devkit:v1/navigation':{useWorkspaceResource:()=>resource,openWorkspaceLink:(_module,id)=>{resource=id}},
   'devkit:v1/CodeEditor':{default:()=>null}
 });
 const old=globalThis.matchMedia;
 globalThis.matchMedia=app.window.matchMedia.bind(app.window);
 t.after(()=>{if(old)globalThis.matchMedia=old;else delete globalThis.matchMedia});
 const ui=controls(app),key='devkit:knowledge-draft:2:desktop:abc';
 await ui.click('检查引用');
 for(const different of [false,true]){
   const form={...page,title:'未保存标题',body:(different?'本机新增一行\n':'')+page.body};
   const draft={form,token:'abc',documentId:page.id,revision:1,time:Date.now(),changed:true,position:{anchor:1,head:2,top:42}};
   app.window.localStorage.setItem(key,JSON.stringify(draft));
   await ui.click('打开原文');await app.render();
   assert.equal(resource,'write:abc');
   assert.equal(app.container.textContent.includes('无法确认已保存正文第 3 行'),different);
   await ui.click('返回引用检查');await app.render();
   const saved=JSON.parse(app.window.localStorage.getItem(key));
   assert.deepEqual(saved.form,form);
   assert.deepEqual(saved.position,different?draft.position:{anchor:4,head:4,top:-1});
   assert.equal(app.window.document.activeElement,app.container.querySelector('[data-issue]'));
 }
});
test('database comparison confirms unknown SQLite identity, resets on changes and checks export separately',async t=>{
 const connections=['a','b'].map(id=>({id,engine:'sqlite',name:id,database:'',filePath:id+'.sqlite'}));
 let content='';
 const app=await mountWorkspace(t,'db-workbench',{canEdit:false,canQuery:true,canDictionary:false},{
   'devkit:v1/files':{saveText:async text=>{content=text;return '已保存'}},
   'devkit:v1/operations':{opsRequest:async(_id,action,payload)=>{
     if(action==='get')return {connections,savedQueries:[]};
     if(action==='schema')return {tables:[{name:'orders'}]};
     assert.equal(action,'table-details');
     return {columns:[['id',payload.id==='a'?'INTEGER':'TEXT','否','']],indexes:[]};
   }}
 });
 const ui=controls(app);await ui.click('结构快照对比');
 for(const [i,c] of connections.entries()){
   const group=app.container.querySelectorAll('h3');
   const panel=Array.from(group).find(el=>el.textContent===(i?'对照':'基准')).parentElement;
   const select=panel.querySelector('select');
   await act(async()=>{select.value=c.id;select.dispatchEvent(new app.window.Event('change',{bubbles:true}))});
   await act(async()=>panel.querySelector('button').click());
   await act(async()=>panel.querySelector('input[type=checkbox]').click());
   await act(async()=>Array.from(panel.querySelectorAll('button')).find(b=>b.textContent.includes('采集已选')).click());
 }
 const check=()=>Array.from(app.container.querySelectorAll('label')).find(e=>e.textContent.includes('确认将基准')).querySelector('input');
 assert.match(app.container.textContent,/确认将基准.*与对照.*配对/);
 assert.doesNotMatch(app.container.textContent,/筛选出/);
 await act(async()=>check().click());
 assert.match(app.container.textContent,/筛选出 1 \/ 1/);
 assert.equal(ui.button('另存筛选结果'),undefined);
 await app.render({canDictionary:true});await ui.click('另存筛选结果');
 assert.match(content,/INTEGER/);assert.doesNotMatch(content,/\.sqlite/);
 await app.render({canDictionary:false});assert.equal(ui.button('另存筛选结果'),undefined);
 await ui.click('采集已选 1 张表');assert.equal(check().checked,false);
 await app.render({canQuery:false});assert.doesNotMatch(app.container.textContent,/确认将基准|结构快照对比/);
});

test('schema capture issues one request per advertised batch, and cancellation drops a late batch', async t=>{
 const calls=[], slow=Promise.withResolvers();
 const connections=[{id:'a',engine:'sqlite',name:'db',database:'',filePath:'db.sqlite'}];
 const app=await mountWorkspace(t,'db-workbench',{canQuery:true},{
   'devkit:v1/operations':{opsRequest:async(_id,action,payload)=>{
     if(action==='get')return {connections,savedQueries:[]};
     if(action==='schema')return {tables:Array.from({length:17},(_,i)=>({name:'item'+i})),detailBatch:8};
     assert.equal(action,'table-details');
     calls.push(payload.tables?.length??1);
     if(calls.length===1)await slow.promise;
     const row={columns:[['id','INTEGER','否','']],indexes:[]};
     return payload.tables ? {details:payload.tables.map(()=>row)} : row;
   }}
 });
 const ui=controls(app);
 await ui.click('结构快照对比');
 const panel=Array.from(app.container.querySelectorAll('h3')).find(h=>h.textContent==='基准').parentElement;
 const select=panel.querySelector('select');
 await act(async()=>{select.value='a';select.dispatchEvent(new app.window.Event('change',{bubbles:true}));});
 await act(async()=>panel.querySelector('button').click());
 for (const checkbox of panel.querySelectorAll('input[type=checkbox]')) await act(async()=>checkbox.click());
 const click=label=>act(async()=>[...panel.querySelectorAll('button')].find(b=>b.textContent.includes(label)).click());
 await click('采集已选');
 await click('取消');
 await act(async()=>slow.resolve());
 assert.deepEqual(calls,[8]);
 assert.doesNotMatch(panel.textContent,/采集完成/);
 await click('采集已选');
 assert.deepEqual(calls,[8,8,8,1]);
 assert.match(panel.textContent,/采集完成/);
});

test('the incident timeline does not add telemetry to a point-in-time snapshot',async t=>{
 const root=await temporary(t);
 const {createIncidentBlackbox}=await serviceFixture('incident-blackbox');
 const points=Array.from({length:72},(_,i)=>({at:new Date(1700000000000+i*5000).toISOString(),elapsed:20+i,ok:i!==40,detail:'private sample details'}));
 const item={name:'orders',interval:5,samples:points,id:'x'};
 const manager=await createIncidentBlackbox(root,{monitor:()=>({request:()=>({monitors:[item]})})});
 t.after(()=>manager.close());
 const {snapshot}=await manager.request('capture',{title:'incident'});
 const file=join(root,'incident-blackbox','snapshot-'+snapshot.id+'.json');
 const saved=JSON.parse(await readFile(file,'utf8'));
 for (const item of [saved,snapshot]) {
   const monitor=item.sections.monitors[0];
   assert.equal(monitor.latencyMs,points.at(-1).elapsed);
   assert.equal(monitor.observedAt,points.at(-1).at);
   assert.ok(!Object.hasOwn(monitor,'samples'));
   assert.doesNotMatch(JSON.stringify(item),/private sample/);
 }
 const restricted=await manager.request('detail',{id:snapshot.id},{sources:{}});
 assert.deepEqual(restricted.snapshot.sections.monitors,[]);
});
