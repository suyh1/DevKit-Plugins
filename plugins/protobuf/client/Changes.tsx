import type { ReportData } from '../../../tool-ui/tool-types';
import {useMemo,useState} from 'devkit:react';
import {parseCsv} from 'devkit:practical';

export default function Changes({text,options}: ReportData) {
  const [name, select]=useState(''), [page, move]=useState(0);
  const groups=useMemo(()=>{
    const groups=new Map<string,string[][]>();
    if(options.mode==='encode'||options.mode==='decode')return groups;
    for (const row of parseCsv(text,',',true,Number.MAX_SAFE_INTEGER).slice(1)) {
      if(!groups.has(row[0]))groups.set(row[0],[]);
      groups.get(row[0])!.push(row);
    }
    return groups;
  },[text,options.mode]);
  const [query,search]=useState('');
  const keys=useMemo(()=>Array.from(groups.keys()),[groups]);
  const needle=query.trim().toLowerCase();
  const visible=useMemo(()=>needle?keys.filter(k=>k.toLowerCase().includes(needle)):keys,[keys,needle]);
  const [from,shift]=useState(0);
  const offset=Math.min(from,Math.max(0,Math.floor((visible.length-1)/100)*100));
  const batch=visible.slice(offset,offset+100);
  if(options.mode==='encode'||options.mode==='decode')return null;
  const selected=batch.includes(name)?name:batch[0];
  if(!groups.size)return <p role="status">未发现需要核对的消息变化。</p>;
  const rows=groups.get(selected)??[];
  const start=Math.min(page,Math.max(0,Math.floor((rows.length-1)/40)*40));
  return <section className="workbench-disclosure" style={{overflowWrap:'anywhere',minWidth:0}}>
    {groups.size>100&&<div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
      <input type="search" aria-label="筛选消息全名" placeholder="筛选消息全名" value={query} onChange={e=>{search(e.target.value);shift(0);move(0)}}/>
      <button className="text-button" disabled={!offset} onClick={()=>{shift(offset-100);move(0)}}>上一批消息</button>
      <span>{visible.length?offset+1:0}–{offset+batch.length} / {visible.length}</span>
      <button className="text-button" disabled={offset+100>=visible.length} onClick={()=>{shift(offset+100);move(0)}}>下一批消息</button>
    </div>}
    {!selected?<p role="status">没有匹配的消息</p>:<>
    <label style={{display:'grid',gap:6,maxWidth:'100%',fontWeight:600}}>有变化的消息 · {groups.size}
      <select aria-label="按消息查看字段变化" style={{maxWidth:'100%',minWidth:0,textOverflow:'ellipsis',whiteSpace:'nowrap'}} value={selected}
        onChange={e=>{select(e.target.value);move(0)}}>
        {batch.map(key=><option key={key} value={key}>{key} · {groups.get(key)!.length} 项</option>)}
      </select>
    </label>
    <div style={{maxHeight:'44dvh',overflow:'auto'}} key={selected+start}>
      {rows.slice(start,start+40).map((row,i)=><details key={i} style={{paddingBlock:8,borderBottom:'1px solid var(--line)'}}>
        <summary style={{cursor:'pointer',fontVariantNumeric:'tabular-nums'}}>{row[1]?'字段 '+row[1]+' · ':''}{row[4]}</summary>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,260px),1fr))',gap:8}}>
          <code style={{padding:8,background:'var(--soft)',whiteSpace:'pre-wrap',borderRadius:8}}>原定义　{row[2]||'无'}</code>
          <code style={{padding:8,background:'var(--tint)',whiteSpace:'pre-wrap',borderRadius:8}}>新定义　{row[3]||'无'}</code>
        </div>
      </details>)}
    </div>
    {rows.length>40&&<><button className="text-button" disabled={!start} onClick={()=>move(start-40)}>上一页</button>
      {start+1}–{Math.min(start+40,rows.length)} / {rows.length}
      <button className="text-button" disabled={start+40>=rows.length} onClick={()=>move(start+40)}>下一页</button></>}
    </>}
  </section>;
}
