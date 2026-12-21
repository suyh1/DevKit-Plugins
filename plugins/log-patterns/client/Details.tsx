import {useMemo, useState, useRef} from 'devkit:react';

const group={display:'flex',flexWrap:'wrap',alignItems:'center',gap:8};
function Pattern({row, locate}) {
  const trigger=useRef(null);
  return <details style={{padding:10,borderBottom:'1px solid var(--line)'}}>
    <summary ref={trigger} style={{cursor:'pointer'}}>
      <strong>{row[0]} · {row[1]} → {row[2]} 次</strong>　{row[3]>0?'+':''}{row[3]}
      <code style={{display:'block',whiteSpace:'pre-wrap'}}>{row[4].split('\n')[0].slice(0,180)}</code>
    </summary>
    <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{row[4]}</pre>
    {[5,7].filter(n=>row[n]).map(n=><div key={n}>
      <button className="secondary-button" onClick={()=>locate(row[n],n===7)}>
        定位{n===5?'前':'后'}日志第 {row[n]} 行
      </button>
      <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{row[n+1]}</pre>
    </div>)}
    <button className="secondary-button" onClick={()=>{
      const summary=trigger.current;
      summary.parentElement.open=false;
      summary.focus();
    }}>收起样例</button>
  </details>;
}

export function Details({result,locate}) {
  const [change,filter]=useState('');
  const [needle,search]=useState('');
  const [page,go]=useState(0);
  const list=useRef(null);
  const keys=useMemo(()=>result.rows.map(row=>row[4].toLowerCase()),[result]);
  const term=needle.trim().toLowerCase();
  const rows=useMemo(()=>!change&&!term?result.rows:result.rows.filter((row,i)=>
    (!change||row[0]===change)&&(!term||keys[i].includes(term))),[result,keys,change,term]);
  const pages=Math.max(1,Math.ceil(rows.length/30));
  function move(to){
    go(to);
    if(list.current)list.current.scrollTop=0;
  }
  return <>
    <div style={group} aria-label="按变化筛选">
      {['','新增','增加','减少','消失','不变'].map(value=><button key={value} className="secondary-button"
        style={{fontVariantNumeric:'tabular-nums',background:value===change?'var(--tint)':undefined,color:value===change?'var(--accent)':undefined}} aria-pressed={value===change} onClick={()=>{filter(value);move(0)}}>
        {value||'全部'} {value?result.counts[value]:result.rows.length}
      </button>)}
    </div>
    <div style={group}>
      <input style={{minWidth:0,maxWidth:'100%'}} type="search" aria-label="筛选模式" placeholder="筛选模式"
        value={needle} onChange={event=>{search(event.target.value);move(0)}}/>
      <button className="secondary-button" disabled={!page} onClick={()=>move(page-1)}>上一页</button>
      <span>{rows.length} 条 · 第 {page+1}/{pages} 页</span>
      <button className="secondary-button" disabled={page+1>=pages} onClick={()=>move(page+1)}>下一页</button>
    </div>
    <section ref={list} style={{minWidth:0,maxHeight:'52dvh',border:'1px solid var(--line)',borderRadius:10,overflow:'auto',overflowWrap:'anywhere'}}>
      {rows.length?rows.slice(page*30,page*30+30).map(row=><Pattern key={row[4]} row={row} locate={locate}/>):<p>当前条件没有匹配的错误模式。</p>}
    </section>
  </>;
}
