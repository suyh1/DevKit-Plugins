import {useMemo,useState} from 'devkit:react';
import {parseCsv} from 'devkit:practical';

export default function Changes({text,options}) {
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
  if(options.mode==='encode'||options.mode==='decode')return null;
  const selected=groups.has(name)?name:[...groups.keys()][0];
  if(!selected)return <p role="status">未发现需要核对的消息变化。</p>;
  const rows=groups.get(selected)!;
  const start=Math.min(page,Math.max(0,Math.floor((rows.length-1)/40)*40));
  return <section className="workbench-disclosure" style={{overflowWrap:'anywhere',minWidth:0}}>
    <label>有变化的消息 · {groups.size}
      <select aria-label="按消息查看字段变化" style={{maxWidth:'100%',minWidth:0,textOverflow:'ellipsis',whiteSpace:'nowrap'}} value={selected}
        onChange={e=>{select(e.target.value);move(0)}}>
        {[...groups].map(([key,items])=><option key={key} value={key}>{key} · {items.length} 项</option>)}
      </select>
    </label>
    <div style={{maxHeight:'44dvh',overflow:'auto'}} key={selected+start}>
      {rows.slice(start,start+40).map((row,i)=><details key={i} style={{paddingBlock:8}}>
        <summary>{row[1]?'字段 '+row[1]+' · ':''}{row[4]}</summary>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,260px),1fr))',gap:8}}>
          <code>原定义　{row[2]||'无'}</code>
          <code>新定义　{row[3]||'无'}</code>
        </div>
      </details>)}
    </div>
    {rows.length>40&&<><button className="text-button" disabled={!start} onClick={()=>move(start-40)}>上一页</button>
      {start+1}–{Math.min(start+40,rows.length)} / {rows.length}
      <button className="text-button" disabled={start+40>=rows.length} onClick={()=>move(start+40)}>下一页</button></>}
  </section>;
}
