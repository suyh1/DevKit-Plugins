import {useMemo, useState} from 'devkit:react';

function Line({text}:{text:string}){
  const [full,show]=useState(false);
  return <>
    {text.length>2000&&<button type="button" className="text-button" aria-expanded={full} onClick={()=>show(!full)}>
      {full?'收起长行':'展开整行 · '+text.length+' 字符'}
    </button>}
    <pre style={{margin:0,paddingBlock:6,fontFamily:'var(--font-mono)',maxHeight:260,overflow:'auto',whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>
      {text.length>2000&&!full?text.slice(0,1000)+'…'+text.slice(-1000):text}
    </pre>
  </>;
}

export default function Changes({source,text}:{source:string;text:string}) {
  const [offset, setOffset] = useState(0);
  const {before,after,first,count} = useMemo(()=>{
    const before=source.split('\n'), after=text.split('\n');
    let first=0, endBefore=before.length, endAfter=after.length;
    while(first<endBefore && first<endAfter && before[first]===after[first])first++;
    while(endBefore>first && endAfter>first && before[endBefore-1]===after[endAfter-1]){endBefore--;endAfter--}
    return {before:before.slice(first,endBefore),after:after.slice(first,endAfter),first,count:Math.max(endBefore,endAfter)-first};
  },[source,text]);
  const start=Math.min(offset,Math.max(0,Math.floor((count-1)/50)*50));
  if(!count)return <p role="status">整理前后内容一致。</p>;
  return <section style={{padding:10,display:'grid',gridTemplateColumns:'minmax(0,1fr)',gap:8,minWidth:0}}>
    <div style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'center'}}>
      <span>变化范围 · 第 {first+1} 行起，按原行号对照</span>
      {count>50&&<>
        <button className="text-button" disabled={!start} onClick={()=>setOffset(start-50)}>上 50 行</button>
        <button className="text-button" disabled={start+50>=count} onClick={()=>setOffset(start+50)}>下 50 行</button>
      </>}
    </div>
    {Array.from({length:Math.min(count-start,50)},(_,i)=>first+start+i).map(n=>
      <div key={n} style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,280px),1fr))',gap:6,minWidth:0}}>
        {[before,after].map((lines,i)=><div key={i} style={{minWidth:0,background:i?'var(--tint)':'var(--soft)',padding:10,borderRadius:8,borderInlineStart:'3px solid '+(i?'var(--accent)':'var(--line)')}}>
          <small style={{fontWeight:600,fontVariantNumeric:'tabular-nums'}}>{i?'整理后':'整理前'} · {n+1}</small>
          <Line text={lines[n-first]??'（无此行）'}/>
        </div>)}
      </div>
    )}
  </section>;
}
