import {useLayoutEffect,useRef,useState} from 'react';
import {opsRequest} from 'devkit:v1/operations';
import {saveText} from 'devkit:v1/files';

type Sample={name:string;status:string;pid:number|null;latencyMs:number|null;observedAt:string|null;ageSeconds:number|null};
type Report={from:string;to:string;summary:{source:string;changed:number;unknown:number;complete:boolean;before:string;after:string}[];
 rows:{source:string;before:Sample|null;after:Sample|null;coverage:string;reason:string}[]};
const when=(s:string|null)=>s?new Date(s).toLocaleString():'时间未知';
const status=(s:Sample|null)=>!s?'未观察到':s.name+' · '+s.status+(s.pid?' · PID '+s.pid:'')+
 (s.latencyMs!=null?' · '+s.latencyMs+' ms':'')+' · '+when(s.observedAt)+(s.ageSeconds!=null?' · 采样距快照 '+s.ageSeconds+' 秒':'');
const info=(s:string)=>({ok:'已采集',unavailable:'未采集',partial:'部分采集'}[s]||'未知');
const compare=(before:string,id:string)=>opsRequest<Report>('incident-blackbox','compare',{before,id});
export function IncidentCompare({items,id,refreshing}:{items:{id:string;title:string;capturedAt:string}[];id:string;refreshing:boolean}){
 const [before,choose]=useState(''),[report,show]=useState<Report>(),[message,setMessage]=useState(''),[limit,more]=useState(50);
 const [saving,setSaving]=useState(false);
 const version=useRef(0);
 useLayoutEffect(()=>{
   const token=++version.current;
   show(undefined);setMessage('');more(50);setSaving(false);
   if(!refreshing && before){
     if(!items.some(x=>x.id===before)||!items.some(x=>x.id===id))choose('');
     else void compare(before,id).then(r=>{if(version.current===token)show(r)})
       .catch(e=>{if(version.current===token)setMessage(e.message)});
   }
   return ()=>{++version.current};
 },[before,id,items,refreshing]);
 async function save(){
   if(saving||refreshing||!report)return;
   const token=++version.current;
   setSaving(true);setMessage('');
   try{
    const current=await compare(before,id);
    if(version.current!==token)return;
    show(current);
    if(!current.summary.length)return;
    const text=['## 故障快照差异',when(current.from)+' → '+when(current.to),'只比较可见来源，变化是线索，不能根据相关性断定故障原因。',
     ...current.summary.map(x=>'- '+x.source+' 变化 '+x.changed+' 项，未知 '+x.unknown+' 项。采集状态 '+info(x.before)+' → '+info(x.after)),
     ...current.rows.filter(x=>x.reason!=='无变化').map((x,i)=>'- '+x.source+' #'+(i+1)+' · '+x.reason+' · '+x.coverage+
       (x.before?.latencyMs!=null&&x.after?.latencyMs!=null?' · '+x.before.latencyMs+' → '+x.after.latencyMs+' ms':''))].join('\n');
    const result=await saveText(text,'故障快照差异.md');
    if(version.current===token)setMessage(result);
   }catch(e){if(version.current===token){show(undefined);setMessage((e as Error).message)}}
   finally{if(version.current===token)setSaving(false)}
 }
 return <section style={{minWidth:0,overflowWrap:'anywhere'}}>
  <label className="ops-field">当前快照作为对照，请选择基准<select value={before} onChange={e=>choose(e.target.value)}>
   <option value="">选择另一份快照</option>{items.filter(x=>x.id!==id).map(x=><option key={x.id} value={x.id}>{when(x.capturedAt)} · {x.title}</option>)}
  </select></label>
  {message&&<p role="status">{message}</p>}
  {report&&<>
   <p>{when(report.from)} → {when(report.to)}。仅列当前可见且仍可用的来源。单侧可见不代表宕机。</p>
   {report.summary.map(x=><p key={x.source}>{x.source} · 变化 {x.changed} 项 · 未知 {x.unknown} 项 · {info(x.before)} → {info(x.after)}</p>)}
   {!report.summary.length&&<p role="status">没有可核对的来源，请检查当前权限与插件状态。</p>}
   <button className="secondary-button" disabled={saving||!report.summary.length} onClick={()=>void save()}>{saving?'正在核对授权…':'另存脱敏摘要 Markdown（不含对象名）'}</button>
   <div style={{maxHeight:'48vh',overflow:'auto'}}>{report.rows.slice(0,limit).map((x,i)=>
    <details key={i}><summary>{x.source} · {x.before?.name||x.after?.name} · {x.reason} · {x.coverage}</summary>
     <p>基准　{status(x.before)}</p><p>对照　{status(x.after)}</p></details>)}
    {report.rows.length>limit&&<button onClick={()=>more(limit+50)}>再显示 50 项</button>}
   </div>
  </>}
 </section>;
}
