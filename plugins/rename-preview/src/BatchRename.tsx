import {useEffect,useMemo,useRef,useState} from 'react';
import {CheckCircle2, FolderOpen, ArrowRight, RotateCcw, Download, RefreshCw, AlertTriangle} from 'lucide-react';
import {isOpsDesktop,opsRequest} from 'devkit:v1/operations';
import {useBeforeUnload,useConfirmation} from 'devkit:v1/Confirmation';
import {OverflowName} from 'devkit:v1/FileMeta';
import Skeleton from 'devkit:v1/Skeleton';
import './batch-rename.css';

type Status='ready'|'blocked'|'pending'|'done'|'skipped'|'uncertain';
type Row={id:number;from:string;to?:string;status:Status;reason:string};
type History={id:string;at:number};
type Directory={grant:string;root:string;notice:string;rows:Row[];history:History[]};
type Stage={rows:Row[];mode:'rename'|'undo'};
type Preview=Stage & {plan:string};
type Receipt=Stage & {record:string;at:number;complete:boolean;message?:string;history?:History[]};
type Progress={done:number;total:number;stopped:boolean};
const statusLabel: Record<Status,string>={ready:'可选',blocked:'排除',done:'成功',pending:'未处理',skipped:'跳过',uncertain:'待核实'};
const pageSize=40;
const ready=(rows:Row[])=>rows.filter(r=>r.status==='ready').map(r=>r.id);
const when=(at:number)=>new Date(at).toLocaleString();
const fields=[
  ['find','查找文字','例如 照片'],['replace','替换为','留空删除匹配文字'],
  ['start','编号起点','留空不编号'],['width','最少位数','1–8'],
] as const;
const freshFilter={query:'',scope:'all',page:0};

export default function BatchRename({portal}:{portal?:boolean}) {
  if (portal || !isOpsDesktop()) return <section className="br-local">
    <h1>本机文件批量改名</h1>
    <p>请在 DevKit 桌面端打开此栏目。网页无法访问本机目录和操作回执。</p>
  </section>;
  return <LocalFiles/>;
}

function LocalFiles(){
  const confirm=useConfirmation();
  const [dir,setDir]=useState<Directory>();
  const [preview,setPreview]=useState<Preview>();
  const [receipt,setReceipt]=useState<Receipt>();
  const [record,setRecord]=useState('');
  const [options,setOptions]=useState({find:'',replace:'',start:'1',width:'3'});
  const [selected,setSelected]=useState(new Set<number>());
  const [filter,setFilter]=useState(freshFilter);
  const source=useRef({selected,filter});
  const [busy,setBusy]=useState('');
  const [progress,setProgress]=useState<Progress>();
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const list=useRef<HTMLDivElement>(null);
  const running=busy==='apply';
  const locked=!!busy;
  const editing=!preview&&!receipt;
  const rows=preview?.rows??receipt?.rows??dir?.rows??[];
  const term=filter.query.toLowerCase();
  const filtered=useMemo(()=>rows.filter(row=>
    (filter.scope==='all'||filter.scope===row.status||filter.scope==='selected'&&selected.has(row.id)) &&
    (!term||row.from.toLowerCase().includes(term)||row.to?.toLowerCase().includes(term))),[term,rows,selected,filter.scope]);
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
  const page=Math.min(pages-1,filter.page);
  const visible=filtered.slice(page*pageSize,(page+1)*pageSize);
  const totals=useMemo(()=>{
    const counts={ready:0,blocked:0,pending:0,done:0,skipped:0,uncertain:0};
    for (const row of rows) counts[row.status]++;
    return counts;
  },[rows]);
  const count=(status:Status)=>totals[status];
  const blocked=count('blocked');
  const undo=preview?.mode==='undo';
  const action=undo?'撤回':'改名';
  const ids=useMemo(()=>[...selected],[selected]);
  const current=record||dir?.history[0]?.id;
  useBeforeUnload(running);
  useEffect(()=>{list.current?.scrollTo(0,0);},[page,filter.query,filter.scope,rows]);
  useEffect(()=>{
    if (!running || !dir) return;
    let live=true, reading=false;
    const timer=setInterval(()=>{
      if (reading || document.hidden) return;
      reading=true;
      void opsRequest<Progress|null>('batch-rename','progress',{grant:dir.grant})
      .then(value=>{if (live && value) setProgress(value);}).catch(()=>{}).finally(()=>{reading=false;});
    },400);
    return ()=>{live=false;clearInterval(timer);};
  },[running,dir]);
  function request<T>(action:string,input:object={}){
    return opsRequest<T>('batch-rename',action,{grant:dir?.grant,...input});
  }
  function problem(reason:unknown){
    setError(reason instanceof Error ? reason.message : '操作失败，请重新选择目录或刷新后重试。');
  }
  async function run(label:string, task:()=>Promise<void>){
    if(locked) return;
    setBusy(label);setNotice('');setError('');
    try {await task();} catch(reason) {problem(reason);} finally {setBusy('');}
  }
  function reset(next?:Directory){
    setDir(next);setPreview(undefined);setReceipt(undefined);setRecord('');
    setFilter(freshFilter);setSelected(new Set());setProgress(undefined);
  }
  function folder(what:'choose'|'refresh'|'release'){
    return run(what,async()=>{
      if(what==='release'){await request(what);reset();return;}
      const next=await request<Directory|null>(what);
      if (next) reset(next);
    });
  }
  function select(ids:number[],checked:boolean){
    setSelected(previous=>{
      const next=new Set(previous);
      for(const id of ids) if(checked) next.add(id); else next.delete(id);
      return next;
    });
  }
  function review(what:'preview'|'undo'|'retry'){
    return run(what,async()=>{
      const next=await request<Preview>(what,what==='preview'?{ids,options}:{record:receipt?.record});
      if (what==='preview') source.current={selected,filter};
      setPreview(next);setFilter(freshFilter);setSelected(new Set(ready(next.rows)));
    });
  }
  function back(){
    setPreview(undefined);setNotice('');setError('');
    setSelected(receipt?new Set():source.current.selected);
    setFilter(receipt?freshFilter:source.current.filter);
  }
  function report(next:Receipt){
    if(next.history&&dir)setDir({...dir,history:next.history});
    setReceipt(next);setRecord(next.record);setPreview(undefined);
    setSelected(new Set());setFilter(freshFilter);setProgress(undefined);
    setNotice(next.message??'');
  }
  function apply(){
    if (!preview || !dir || !ids.length) return;
    const first=preview.rows.find(row=>selected.has(row.id))!;
    const plan=preview.plan;
    return run('confirm',async()=>{
      const accepted=await confirm({
        context:'本机文件批量改名',title:action+' '+ids.length+' 个文件？',
        detail:<>
          <span className="br-confirm">{dir.root}</span>
          仅处理当前层已勾选的 {ids.length} 项（跨所有页）。排除 {blocked} 项，另有 {rows.length-blocked-ids.length} 项未勾选。
          <span className="br-confirm">{first.from} → {first.to}</span>
          逐项复查，不覆盖已有文件。回执将保存在本机配置中，包含完整路径和处理结果。
        </>,cancel:'返回核对',confirm:'确认'+action,
      });
      if(!accepted)return;
      setBusy('apply');setProgress({done:0,total:ids.length,stopped:false});
      report(await request<Receipt>('apply',{plan,ids}));
    });
  }
  function save(which:'preview'|'receipt'){
    return run('export',async()=>{
      const path=await request<string|null>('export',which==='preview'?{plan:preview?.plan}:{record:current});
      if(path)setNotice('清单已保存到 '+path);
    });
  }
  const allReady=ready(visible);
  return <section className="br-local" aria-label="本机文件批量改名">
    <div className="br-start">
      <div className="br-main">
        <h1>本机文件批量改名</h1>
        <h2>{!dir?'先选择要整理的目录':preview? (undo?'核对撤回清单':'核对改名清单'):receipt?(receipt.mode==='undo'?'撤回回执':'改名回执'):'选择文件与规则'}</h2>
        {dir?<details className="br-path"><summary><OverflowName name={dir.root}/></summary><code>{dir.root}</code></details>:
          <p>只读取所选目录当前层的名称与文件信息，最多 2,000 项。跳过子目录和链接，确认前不会改名。</p>}
      </div>
      <div className="br-tools">
        <button className={dir?'':'br-primary'} disabled={locked} onClick={()=>folder('choose')}><FolderOpen size={16}/>{dir?'更换目录':'选择目录'}</button>
        {dir&&<><button disabled={locked} onClick={()=>folder('refresh')}><RefreshCw size={15}/>{editing?'刷新清单':'重新选择文件'}</button>
          <button disabled={locked} onClick={()=>folder('release')}>解除授权</button></>}
      </div>
    </div>
    {busy==='choose'&&<Skeleton kind="list" label="正在核对目录和文件身份"/>}
    {dir?.notice&&<p className="br-warning"><AlertTriangle size={16}/>{dir.notice}</p>}
    {error&&<p role="alert" className="br-warning">{error}</p>}
    {notice&&<p role="status" className="br-notice">{notice}</p>}
    {dir&&<>
      {editing&&<div className="br-rules">
        {fields.map(([key,label,hint])=><label key={key}>{label}
          <input value={options[key]} disabled={locked} placeholder={hint} maxLength={key==='width'?1:key==='start'?8:255}
            inputMode={key==='width'||key==='start'?'numeric':'text'} onChange={e=>setOptions({...options,[key]:e.target.value})}/>
        </label>)}
        <p>按原名排序，区分大小写替换全部匹配文字。编号加在扩展名前，例如 发票-001.pdf。</p>
      </div>}
      <div className="br-actions">
        {editing?<><button className="br-primary" disabled={locked||!ids.length} onClick={()=>review('preview')}>预演 {ids.length} 项 <ArrowRight size={15}/></button>
          <span>共 {rows.length} 项 · 可选 {count('ready')} 项</span></>:
        preview?running?<><strong role="status">{progress?.stopped?'正在停止':'正在'+action} · {progress?.done??0} / {ids.length}</strong>
          <button disabled={progress?.stopped} onClick={()=>request<Progress>('stop').then(setProgress).catch(problem)}>停止后续操作</button></>:
          <><button className="br-primary" disabled={locked||!!dir.notice||!ids.length} onClick={apply}>{action} {ids.length} 项</button>
            <button disabled={locked} onClick={back}>{receipt?'返回回执':'修改规则'}</button>
            <button disabled={locked} onClick={()=>save('preview')}><Download size={15}/>导出全部预演</button>
            <span>排除 {blocked} 项 · 预演锁定 10 分钟</span></>:
          receipt&&<>
            <strong><CheckCircle2 size={16}/>成功 {count('done')} 项</strong>
            <span>跳过 {count('skipped')} · 未处理 {count('pending')} · 待核实 {count('uncertain')}</span>
            {!!count('done')&&receipt.mode==='rename'&&<button disabled={locked} onClick={()=>review('undo')}><RotateCcw size={15}/>预演撤回</button>}
            {!!(count('skipped')+count('pending'))&&<button disabled={locked} onClick={()=>review('retry')}>重新核对未完成项</button>}
          </>}
      </div>
      {preview&&<p>取消勾选不会改变其他文件的编号。预演 JSON 含完整目录和本次全部候选项，仅另存为新文件。</p>}
      {receipt&&!preview&&(!receipt.complete||!!count('uncertain'))&&<p className="br-warning">本批未全部核实。请手动核对待核实项的新旧名称，这些项不会自动重试或撤回。</p>}
      {!preview&&!!dir.history.length&&<div className="br-history">
        <label>本目录回执<select value={current} disabled={locked} onChange={e=>setRecord(e.target.value)}>
          {dir.history.map((h,i)=><option key={h.id} value={h.id}>{when(h.at)} · 第 {dir.history.length-i} 批</option>)}
        </select></label>
        <button disabled={locked} onClick={()=>run('record',async()=>report(await request<Receipt>('record',{record:current})))}>查看回执</button>
        <button disabled={locked} onClick={()=>save('receipt')}><Download size={15}/>导出所选回执</button>
        <p>JSONL 包含完整路径、文件身份和处理结果，仅另存为新文件。{receipt&&'下方显示 '+when(receipt.at)+' 的操作。'}</p>
      </div>}
      {!!rows.length?<><div className="br-tools br-filter">
        <input type="search" aria-label="筛选文件名" value={filter.query} disabled={locked} placeholder="筛选文件名" onChange={e=>setFilter({...filter,page:0,query:e.target.value})}/>
        <select aria-label="按状态筛选" value={filter.scope} disabled={locked} onChange={e=>setFilter({...filter,page:0,scope:e.target.value})}>
          <option value="all">所有状态</option>
          {(editing||preview)&&<option value="selected">仅已选</option>}
          {(Object.keys(statusLabel) as Status[]).filter(s=>count(s)).map(s=><option key={s} value={s}>{statusLabel[s]} · {count(s)}</option>)}
        </select>
        {(editing||preview)&&<>
          <button disabled={locked||!allReady.length} onClick={()=>select(allReady,true)}>选本页可选项</button>
          <button disabled={locked||!ready(filtered).length} onClick={()=>select(ready(filtered),true)}>选筛选结果 {ready(filtered).length} 项</button>
          <button disabled={locked||!ids.length} onClick={()=>setSelected(new Set())}>清空全部已选</button>
        </>}
      </div>
      <div className="br-pager">
        <span>{filtered.length} 项{(editing||preview)&&' · 跨页已选 '+ids.length+' 项'}</span>
        {pages>1&&<><button disabled={!page||locked} onClick={()=>setFilter({...filter,page:page-1})}>上一页</button>
        <span>{page+1} / {pages}</span><button disabled={page+1>=pages||locked} onClick={()=>setFilter({...filter,page:page+1})}>下一页</button></>}
      </div>
      <div className="br-list" ref={list} aria-label="文件清单" role="region" tabIndex={0}>
        {!visible.length&&<p>没有符合条件的文件，请调整筛选。</p>}
        {visible.map(row=><label key={row.id} className="br-row" data-state={row.status}>
          <span>{row.status==='ready'&&<input type="checkbox" disabled={locked} checked={selected.has(row.id)}
            onChange={e=>select([row.id],e.target.checked)} aria-label={'选中 '+row.from}/>}</span>
          <bdi>{row.from}</bdi>
          {row.to!==undefined&&<bdi><ArrowRight size={14}/>{row.to||'（空名称）'}</bdi>}
          <small>{row.reason||statusLabel[row.status]}</small>
        </label>)}
      </div></>:<p>此目录为空。可添加文件后刷新，或更换目录。</p>}
    </>}
  </section>;
}
