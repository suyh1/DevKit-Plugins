import {useEffect,useMemo,useRef,useState} from 'react';
import type {KnowledgePage,DocumentSection} from './knowledge-api';
import {checkReferences,type SessionIndex,type Issue} from './reference-check';
export interface CheckState { folder:string; source:string; kind:string; limit:number; top:number; focus?:number }
export function ReferenceCheck({pages,failure,section,cache,state,setState,open,close,refresh}:{
  pages?:KnowledgePage[];failure?:string;section:DocumentSection;cache:{current:SessionIndex};state:CheckState;
  setState:(s:CheckState)=>void;open:(p:KnowledgePage,line:number)=>void;close:()=>void;refresh:()=>void
}){
  const [result,setResult]=useState<{pages:KnowledgePage[];issues:Issue[]}>();
  const list=useRef<HTMLDivElement>(null);
  const byId=useMemo(()=>new Map(pages?.map(p=>[p.id,p])),[pages]);
  useEffect(()=>{
    if(!pages){setResult(undefined);return}
    const abort=new AbortController();
    void checkReferences(pages,section,cache.current,abort.signal).then(r=>{
      if(!abort.signal.aborted){cache.current=r.index;setResult({pages,issues:r.issues})}
    }).catch(e=>{if(!abort.signal.aborted)throw e});
    return ()=>abort.abort();
  },[pages,section,cache]);
  const current=result && result.pages===pages?result.issues:undefined;
  const filtered=current?.filter(i=>{
    const folder=byId.get(i.source)?.folder||'';
    return (!state.folder||folder===state.folder||folder.startsWith(state.folder+'/'))&&(!state.kind||state.kind===i.kind)&&(!state.source||i.source===state.source);
  });
  useEffect(()=>{
    if(!current||!list.current)return;
    list.current.scrollTop=state.top;
    if(state.focus!==undefined){
      const buttons=list.current.querySelectorAll<HTMLButtonElement>('button[data-issue]');
      const target=buttons[Math.min(state.focus,buttons.length-1)]??list.current;
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'nearest'});
    }
  },[current,state.top,state.focus]);
  function update(change:Partial<CheckState>){setState({...state,limit:50,top:0,focus:undefined,...change})}
  return <section className="kb-check">
    <div><h2>检查引用</h2><button className="secondary-button" onClick={close}>返回文档库</button>
      <button disabled={!current&&!failure} className="run-button" onClick={refresh}>重新读取并复查</button></div>
    {failure?<p role="alert">{failure}</p>:!pages?<p role="status">正在读取文档正文…</p>:<>
    <p>仅检查本库可见的已保存文档，忽略外链、代码块和挂载手册。跨库、已删除或不可见的目标统一标为不可核实。无入链仅供参考。</p>
    <div><label>目录<select value={state.folder} onChange={e=>update({folder:e.target.value,source:''})}>
      <option value="">全部目录</option>
      {[...new Set(pages.flatMap(p=>p.folder.split('/').map((_,i)=>p.folder.split('/').slice(0,i+1).join('/'))))].filter(Boolean).sort().map(f=><option key={f}>{f}</option>)}
      </select></label>
      <label>来源<select value={state.source} onChange={e=>update({source:e.target.value})}><option value="">全部来源</option>
      {pages.filter(p=>!state.folder||p.folder===state.folder||p.folder.startsWith(state.folder+'/')).map(p=><option key={p.id} value={p.id}>{p.folder} / {p.title}</option>)}</select></label>
      <label>问题<select value={state.kind} onChange={e=>update({kind:e.target.value})}><option value="">全部类型</option>
      {['不可核实','标题已失效','无入链','解析失败'].map(k=><option key={k}>{k}</option>)}</select></label>
    </div>
    <p role="status">{filtered?'已检查 '+pages.length+' 篇文档，筛选出 '+filtered.length+' 条':'正在检查引用…'}</p>
    <div ref={list} className="kb-check-list" tabIndex={-1} role="region" aria-label="引用检查结果">
      {filtered?.slice(0,state.limit).map((item,i)=>{
        const p=byId.get(item.source)!;
        return <button key={i} data-issue="" onClick={()=>{
          setState({...state,focus:i,top:list.current?.scrollTop??0}); open(p,item.line);
        }}><span>{item.kind}</span><strong>{p.folder} / {p.title} · 第 {item.line+1} 行</strong>
          {item.target&&<span>→ {byId.get(item.target)?.title} · {item.anchor}</span>}<span>打开原文</span></button>;
      })}
      {!!filtered&&filtered.length>state.limit&&<button onClick={()=>setState({...state,limit:state.limit+50})}>再显示 50 条</button>}
    </div></>}
  </section>
}
