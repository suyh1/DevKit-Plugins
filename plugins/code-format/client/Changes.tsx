import {useMemo, useState} from 'devkit:react';

export default function Changes({source,text}:{source:string;text:string}) {
  const [offset, setOffset] = useState(0);
  const {before,after,first,count} = useMemo(()=>{
    const before=source.split('\n'), after=text.split('\n');
    let first=0, endBefore=before.length, endAfter=after.length;
    while(first<endBefore && first<endAfter && before[first]===after[first])first++;
    while(endBefore>first && endAfter>first && before[endBefore-1]===after[endAfter-1]){endBefore--;endAfter--}
    return {before:before.slice(0,endBefore),after:after.slice(0,endAfter),first,count:Math.max(endBefore,endAfter)-first};
  },[source,text]);
  const start=Math.min(offset,Math.max(0,Math.floor((count-1)/50)*50));
  if(!count)return <p role="status">整理前后内容一致。</p>;
  return <section style={{padding:10,display:'grid',gap:8,minWidth:0}}>
    <div style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'center'}}>
      <span>变化范围 · 第 {first+1} 行起，按原行号对照</span>
      {count>50&&<>
        <button className="text-button" disabled={!start} onClick={()=>setOffset(start-50)}>上 50 行</button>
        <button className="text-button" disabled={start+50>=count} onClick={()=>setOffset(start+50)}>下 50 行</button>
      </>}
    </div>
    {Array.from({length:Math.min(count-start,50)},(_,i)=>first+start+i).map(n=>
      <div key={n} style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,280px),1fr))',gap:6,minWidth:0}}>
        {[before,after].map((lines,i)=><div key={i} style={{minWidth:0,background:i?'var(--tint)':'var(--soft)',padding:8}}>
          <small>{i?'整理后':'整理前'} · {n+1}</small>
          <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{lines[n]??'（无此行）'}</pre>
        </div>)}
      </div>
    )}
  </section>;
}
