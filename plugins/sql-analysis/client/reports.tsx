import type { ReportData } from '../../../tool-ui/tool-types';
import { threadKey } from '../pairs';
import {copyText} from 'devkit:motion-primitives';
import {useLayoutEffect, useMemo, useRef, useState} from 'devkit:react';
import {MotionDetails} from 'devkit:Motion';
import {parseCsv} from 'devkit:practical';
export function PlanTree({ text }: { text: string }) {
  const rows = useMemo(() => parseCsv(text, ',',true,Number.MAX_SAFE_INTEGER).slice(1), [text]),
    [hidden, setHidden] = useState<string[]>([]),
    [nodeId, setNodeId] = useState('');
  const pageSize = 400;
  const childParents = useMemo(()=>new Set(rows.map(r=>r[0].split('.').slice(0,-1).join('.'))),[rows]);
  const tree = useMemo(()=>{
    if(!hidden.length)return rows;
    const collapsed=new Set(hidden);
    let skip='';
    return rows.filter(row=>{
      if(skip&&row[0].startsWith(skip))return false;
      skip=collapsed.has(row[0])?row[0]+'.':'';
      return true;
    });
  },[rows,hidden]);
  const index = Math.max(0, tree.findIndex(row => row[0] === nodeId));
  const current = tree[index];
  const page = Math.floor(index / pageSize), start = page * pageSize;
  const pages = Math.ceil(tree.length / pageSize);
  const plan=useRef<HTMLDivElement>(null);
  const navigating = useRef(false);
  useLayoutEffect(() => {
    if (!navigating.current) return;
    navigating.current = false;
    const target = plan.current?.querySelector<HTMLButtonElement>('button[aria-pressed=true]');
    target?.focus({preventScroll:true});
    target?.scrollIntoView({block:'nearest'});
  });
  const peaks = useMemo(()=>rows.filter(row=>row[3] && row[0].includes('.')).sort((a,b)=>+b[3]-+a[3]).slice(0,5),[rows]);
  function locate(node:string) {
    navigating.current = true;
    setHidden(keys=>keys.filter(key=>!node.startsWith(key+'.')));
    setNodeId(node);
  }
  return (
    <MotionDetails className="workbench-disclosure" open>
      <summary>执行计划树</summary>
      {!!peaks.length&&<nav className="sql-peaks" aria-label="耗时最高的子节点">
        {peaks.map(row=><button key={row[0]} type="button" className="secondary-button" aria-pressed={row===current}
          onClick={()=>locate(row[0])}>{row[0]} · {row[1].trim()} · {row[3]} ms</button>)}
      </nav>}
      {current && <div className="analysis-node-readout" role="status"><strong>{current[1].trim()}</strong> · {current[2]} · {current[3] ? current[3] + ' ms' : '估计成本 ' + current[4]} · 实际 {current[6] || '—'} 行 · 估计 {current[5] || '—'} 行 · 行数倍率 {current[7] || '—'} · 循环 {current[10] || '—'} 次
        <nav aria-label="计划路径" style={{display:'flex',flexWrap:'wrap',gap:6}}>{current[0].split('.').map((_,i,p)=>{
          const path=p.slice(0,i+1).join('.');
          return <button key={path} className="text-button" onClick={()=>locate(path)}>{path}</button>
        })}</nav>
        {current[8]&&<details><summary>条件与估算依据</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{current[8]}</pre></details>}
      </div>}
      {pages>1 && <nav className="sql-plan-pages" aria-label="执行计划分页">
        <button className="secondary-button" type="button" disabled={!page} onClick={()=>locate(tree[start-pageSize][0])}>上一页</button>
        <label>第 <select value={page} aria-label="跳转到计划页" onChange={e=>locate(tree[Number(e.target.value)*pageSize][0])}>
          {Array.from({length:pages},(_,i)=><option key={i} value={i}>{i+1}</option>)}
        </select> / {pages} 页</label>
        <button className="secondary-button" type="button" disabled={page+1===pages} onClick={()=>locate(tree[start+pageSize][0])}>下一页</button>
      </nav>}
      <div className="analysis-plan" ref={plan}>
        {tree.slice(start, start+pageSize).map((r, i) => {
          const expandable = childParents.has(r[0]),
            level = r[0].split('.').length;
          return (
            <div key={r[0]} style={{ marginInlineStart: Math.min(level - 1, 12) * 15 }}>
              {expandable ? (
                <button className="icon-button"
                  aria-label={'展开或折叠节点 ' + r[0]}
                  aria-expanded={!hidden.includes(r[0])}
                  onClick={() => {
                    setNodeId(r[0]);
                    setHidden(hidden.includes(r[0]) ? hidden.filter((x) => x !== r[0]) : [...hidden, r[0]]);
                  }}
                >
                  {hidden.includes(r[0]) ? '▸' : '▾'}
                </button>
              ) : (
                <span>·</span>
              )}
              <button type="button" className="text-button" aria-pressed={current?.[0] === r[0]} onClick={() => setNodeId(r[0])}>{r[1].trim()}</button> {r[2]} <small>{r[3] ? r[3] + ' ms' : '成本 ' + r[4]}</small>
              {r[3] && (
                <meter
                  min={0}
                  max={100}
                  value={Math.min(100, parseFloat(r[9]) || 0)}
                  aria-label={'耗时占比 ' + r[9]}
                />
              )}{' '}
              {start + i > 0 && Number(r[7]) >= 10 && <small>实际行数为估计的 {r[7]} 倍</small>}
            </div>
          );
        })}
      </div>
    </MotionDetails>
  );
}
import {mysqlSource} from './mysql-source';
export function MysqlTree({text,source}:{text:string;source?:string}){
 const readInput=useMemo(()=>{
   let input:unknown;
   return ()=>{try{return source?(input??=JSON.parse(source)):null}catch{return null}};
 },[source]);
 const [active,focusNode]=useState('');
 const raw=useMemo(()=>active?mysqlSource(readInput(),active):'',[readInput,active]);
 const rows=useMemo(()=>parseCsv(text,',',true,Number.MAX_SAFE_INTEGER).slice(1),[text]);
 const [query,search]=useState(''),[limit,more]=useState(100);
 const searchKeys=useMemo(()=>rows.map(r=>[r[0],r[1],r[2],r[4]].join(' ').toLowerCase()),[rows]);
 const needle=query.toLowerCase();
 const filtered=useMemo(()=>needle?rows.filter((_,i)=>searchKeys[i].includes(needle)):rows,[rows,searchKeys,needle]);
 return <MotionDetails className="workbench-disclosure" open>
   <summary>MySQL 8 · 访问计划（{filtered.length} / {rows.length} 个节点）</summary>
   <label>筛选表、索引或路径 <input value={query} onChange={e=>{search(e.target.value);more(100)}} /></label>
   <p>每次估读行数和通过率来自优化器估值。展开节点查看估算依据，按路径核对输入中的原文。</p>
   <div style={{maxHeight:'45dvh',overflow:'auto',overflowWrap:'anywhere'}}>
   {filtered.slice(0,limit).map((r)=><details className="sql-tree-node" key={r[0]} style={{padding:'7px 0',marginInlineStart:Math.min(r[0].split('.').length-2,8)*9}}>
     <summary>{r[1].trim()} {r[2]} {r[3]} {r[7]}</summary>
     <code>{r[0]}</code>
     {r[2]&&<p>索引 {r[4]} · 每次估读 {r[5]} 行 · 通过率 {r[6]==='未知'?'未知':r[6]+'%'}</p>}
     <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{r[8]}</pre>
     {source&&<button type="button" className="secondary-button" aria-expanded={active===r[0]} onClick={()=>focusNode(active===r[0]?'':r[0])}>{active===r[0]?'收起原文':'查看原文节点'}</button>}
     {active===r[0]&&<pre style={{maxHeight:'30dvh',overflow:'auto',whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{raw||'输入已变化，请重新解析后再核对。'}</pre>}
   </details>)}
   {!filtered.length&&<p>没有匹配的节点。</p>}
   {filtered.length>limit&&<button className="secondary-button" onClick={()=>more(limit+100)}>再显示 100 个节点</button>}
   </div>
 </MotionDetails>;
}

function CopyStatement({value,label='复制语句'}: {value:string;label?:string}) {
  const [message,show]=useState('');
  return <><button className="secondary-button" type="button" onClick={()=>
    void copyText(value).then(()=>show('已复制')).catch(()=>show('复制失败，请选择文本手动复制'))}>{label}</button>
    {message&&<small role="status">{message}</small>}</>;
}

export function StatementPairs({source,text}:{source:string;text:string}) {
  const [limit,more]=useState(40);
  const statements=useMemo(()=>text.split('\n\n'),[text]);
  const args=useMemo(()=>{
    const pending = new Set<string>(), groups:string[]=[];
    for(const line of source.split(/\r?\n/)){
      const m=/^(.*?)(?:==>\s*)?(Preparing|Parameters):\s*(.*)$/.exec(line);
      if(!m)continue;
      const thread=threadKey(m[1]);
      if(m[2]==='Preparing'){
        if(pending.has(thread))groups.push('');
        pending.add(thread);
      }else groups.push(pending.delete(thread)?m[3]:'');
    }
    return groups.concat([...pending].map(()=>''));
  },[source]);
  return <section className="sql-review">
    <h3>日志配对 · {statements.length} 条</h3>
    <div>
      {statements.slice(0,limit).map((sql,i)=><details key={i}>
        <summary>{i+1} · {sql.slice(0,90)}{sql.length>90?'…':''}</summary>
        {args.length===statements.length&&args[i]&&<p>参数与类型　{args[i]}</p>}
        <pre>{sql}</pre><CopyStatement value={sql}/>
      </details>)}
      {limit<statements.length&&<button type="button" className="text-button" onClick={()=>more(limit+40)}>再显示 40 条</button>}
    </div>
  </section>;
}

export function DialectReview({source,text}:{source:string;text:string}) {
  const [showSource,toggle]=useState(false);
  const notices=useMemo(()=>text.split('\n\n',1)[0].split('\n').filter(line=>line.startsWith('-- [检查] ')),[text]);
  return <section className="sql-review">
    <button className="secondary-button" type="button" aria-pressed={showSource} onClick={()=>toggle(!showSource)}>{showSource?'查看转换结果':'核对原始 SQL'}</button>
    {notices.length>0&&<details open><summary>需要人工核对 · {notices.length} 项</summary>
      <ul>{notices.map((line,i)=><li key={i}>{line.slice(8)}</li>)}</ul></details>}
    <pre>{showSource?source:text}</pre>
  </section>;
}

export function DdlReview({text,options}: ReportData) {
  const [level,setLevel]=useState(''), [limit,more]=useState(40);
  const rollback=options.outputMode==='rollback';
  const rows=useMemo(()=>rollback?[]:parseCsv(text,',',true,Number.MAX_SAFE_INTEGER).slice(1),[text,rollback]);
  if(rollback)return <section className="sql-review">
    <h3>回滚草案 · 执行前请人工复核</h3>
    <CopyStatement value={text} label="复制回滚草案"/>
  </section>;
  const filtered=rows.filter(row=>!level||row[3]===level);
  return <section className="sql-review">
    <label>风险等级 <select value={level} onChange={e=>{setLevel(e.target.value);more(40)}}>
      <option value="">全部</option>
      {[...new Set(rows.map(row=>row[3]))].map(risk=><option key={risk}>{risk}</option>)}
    </select></label> · {filtered.length} 项
    <div key={level}>
      {filtered.slice(0,limit).map((row,i)=><details key={i}>
        <summary>{row[0]} · {row[3]} · {row[1]} · {row[2]}</summary>
        <p>{row[4]}</p><pre>{row[5]}</pre>
      </details>)}
      {filtered.length>limit&&<button type="button" className="text-button" onClick={()=>more(limit+40)}>再显示 40 项</button>}
    </div>
  </section>;
}
