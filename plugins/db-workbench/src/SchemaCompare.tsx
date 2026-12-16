import {useState,useRef,useEffect,useMemo} from 'react';
import {isOpsDesktop,opsRequest} from 'devkit:v1/operations';
import {saveText} from 'devkit:v1/files';
import {Modal} from 'devkit:v1/forms';
import {snapshot,schemaDiff,renderDiff,dictionary,type TableInfo,type Snapshot} from './schema-diff';

type Connection={id:string;database:string;engine:string;name:string};
type Entry={name:string;schema?:string;table?:string};
function Capture({label,connections,value,apply,canExport}:{label:string;connections:Connection[];value?:Snapshot;apply:(x?:Snapshot)=>void;canExport:boolean}){
  const [id,pick]=useState(''),[tables,setTables]=useState<Entry[]>([]),[selected,select]=useState<number[]>([]);
  const [busy,working]=useState(false),[message,note]=useState('');
  const current=connections.find(c=>c.id===id);
  const seq=useRef(0);
  useEffect(()=>()=>{++seq.current},[]);
  async function run(fn:(token:number)=>Promise<void>){
    const token=++seq.current;
    working(true);note('');
    try{await fn(token)}catch(error){if(seq.current===token)note((error as Error).message)}
    finally{if(seq.current===token)working(false)}
  }
  return <section style={{minWidth:0,display:'grid',alignContent:'start',gap:8}}>
    <h3>{label}</h3>
    <label className="ops-field">从文件导入 JSON<input type="file" accept=".json" disabled={busy} onChange={e=>{
      const file=e.target.files?.[0];e.target.value='';
      if(file)void run(async token=>{
        apply(undefined);
        if(file.size>4_000_000)throw Error('快照文件不能超过 4 MB。');
        const doc=snapshot(JSON.parse(await file.text()));
        if(token===seq.current){pick('');setTables([]);select([]);apply(doc)}
      });
    }}/></label>
    <label className="ops-field">或从连接采集<select value={id} disabled={busy} onChange={e=>{
      pick(e.target.value);select([]);setTables([]);apply(undefined);note('');
    }}><option value="">选择关系数据库</option>
    {connections.filter(c=>c.engine!=='redis').map(c=><option key={c.id} value={c.id}>{c.name} · {c.engine}</option>)}</select></label>
    {current&&<button disabled={busy} className="secondary-button" onClick={()=>void run(async token=>{
      setTables([]);select([]);apply(undefined);
      const r=await opsRequest<{tables:Entry[]}>('db-workbench','schema',{id});
      if(token===seq.current){setTables(r.tables);note(r.tables.length?'仅比较所选表，最多 64 张。':'没有可见表。')}
    })}>列出可见表</button>}
    {!!tables.length&&current&&<>
      <div style={{overflow:'auto',maxHeight:'22vh',overflowWrap:'anywhere'}}>
      {tables.map((t,i)=><label key={i} style={{display:'block'}}><input type="checkbox" disabled={busy} checked={selected.includes(i)} onChange={e=>{
        apply(undefined);select(e.target.checked?[...selected,i]:selected.filter(x=>x!==i));
      }}/> {t.name}</label>)}
      </div>
      <button className="run-button" disabled={busy||!selected.length||selected.length>64} onClick={()=>void run(async token=>{
        apply(undefined);
        const captured:TableInfo[]=[];
        for(const i of selected){
          const table=tables[i];
          note('正在读取 '+(captured.length+1)+' / '+selected.length);
          const data=await opsRequest<Pick<TableInfo,'columns'|'indexes'>>('db-workbench','table-details',{id,table:table.table||table.name,schema:table.schema});
          if(token!==seq.current)return;
          captured.push({name:table.table||table.name,schema:table.schema||'',columns:data.columns,indexes:data.indexes});
        }
        const doc=snapshot({version:1,state:'complete',captured:new Date().toISOString(),tables:captured,database:current.engine==='sqlite'?'':current.database,engine:current.engine});
        if(new Blob([JSON.stringify(doc)]).size>4_000_000)throw Error('结构超过 4 MB，请减少表数。');
        apply(doc);note('采集完成');
      })}>采集已选 {selected.length} 张表</button>
    </>}
    {busy&&<button onClick={()=>{++seq.current;working(false);note('已停止后续采集，当前请求结果将丢弃。')}}>取消</button>}
    {value&&<>
      <p>{value.engine} · {value.database} · {value.tables.length} 张表 · {new Date(value.captured).toLocaleString()}</p>
      {canExport&&<div className="ops-toolbar">
       <button disabled={busy} className="text-button" onClick={()=>void run(async()=>note(await saveText(JSON.stringify(value),'结构快照-'+label+'.json')))}>另存 JSON 快照</button>
       <button disabled={busy} className="text-button" onClick={()=>void run(async()=>note(await saveText(dictionary(value),'数据字典-'+label+'.md')))}>另存 Markdown 字典</button>
      </div>}
    </>}
    {message&&<p role="status">{message}</p>}
  </section>
}
export function SchemaCompare({connections,close,canExport}:{connections:Connection[];close:()=>void;canExport:boolean}){
 const [a,setA]=useState<Snapshot>(),[b,setB]=useState<Snapshot>(),[mapped,confirmMap]=useState(false),[message,note]=useState(''),[filter,search]=useState(''),[limit,more]=useState(50);
 const result=useMemo(()=>{
   if(!a||!b)return;
   try{return {rows:schemaDiff(a,b,mapped)}}catch(error){return {error:(error as Error).message}}
 },[a,b,mapped]);
 const rows=result?.rows?.filter(x=>(x.table+' '+x.item+' '+x.field).includes(filter));
 const exportable=isOpsDesktop()||canExport;
 const reset=()=>{note('');confirmMap(false);search('');more(50)};
 return <Modal title="结构快照对比" closeLabel="关闭对比" wide close={close}>
  <p>仅查元数据，按相同引擎、模式、表名和字段名比较。单侧可见不表示已删除。默认值和索引定义可能含业务常量，请核对后再导出。</p>
  <div style={{display:'grid',gap:16,gridTemplateColumns:'repeat(auto-fit,minmax(min(265px,100%),1fr))',overflowWrap:'anywhere'}}>
    <Capture label="基准" connections={connections} value={a} apply={x=>{reset();setA(x)}} canExport={exportable}/>
    <Capture label="对照" connections={connections} value={b} apply={x=>{reset();setB(x)}} canExport={exportable}/>
  </div>
  {a&&b&&a.database!==b.database&&<label><input type="checkbox" checked={mapped} onChange={e=>confirmMap(e.target.checked)}/>确认将 {a.database} 与 {b.database} 的同模式同名表配对</label>}
  {result?.error&&<p role="alert">{result.error}</p>}
  {rows&&result?.rows&&<>
    <div className="ops-toolbar"><input placeholder="筛选表、字段、索引" value={filter} onChange={e=>{search(e.target.value);more(50)}}/>
      <span>筛选出 {rows.length} / {result.rows.length} 项差异</span>
      {exportable&&<button className="secondary-button" onClick={()=>void saveText(renderDiff(rows),'结构差异.md').then(note).catch(e=>note(e.message))}>另存筛选结果 Markdown</button>}
    </div>
    {message&&<p role="status">{message}</p>}
    <div style={{maxHeight:'35vh',overflow:'auto',overflowWrap:'anywhere'}}>
    {rows.slice(0,limit).map((x,i)=><details key={i}><summary>{x.table} · {x.item} · {x.field}</summary><p>基准　{x.before||'空'}</p><p>对照　{x.after||'空'}</p></details>)}
    {rows.length>limit&&<button onClick={()=>more(limit+50)}>再显示 50 条</button>}</div>
  </>}
 </Modal>
}
