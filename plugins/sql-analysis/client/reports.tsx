import {useMemo, useState} from 'devkit:react';
import {MotionDetails} from 'devkit:Motion';
import {parseCsv} from 'devkit:practical';
export function PlanTree({ text }: { text: string }) {
  const rows = useMemo(() => parseCsv(text, ',').slice(1), [text]),
    [hidden, setHidden] = useState<string[]>([]),
    [nodeId, setNodeId] = useState('');
  const [limit,more]=useState(400);
  const childParents = new Set(rows.map((r) => r[0].split('.').slice(0, -1).join('.')));
  const tree = rows.filter((r) => !hidden.some((k) => r[0].startsWith(k + '.')));
  const current = tree.find(row => row[0] === nodeId) ?? tree[0];
  return (
    <MotionDetails className="workbench-disclosure" open>
      <summary>执行计划树</summary>
      {current && <div className="analysis-node-readout" role="status"><strong>{current[1].trim()}</strong> · {current[2]} · {current[3] ? current[3] + ' ms' : '估计成本 ' + current[4]} · 实际 {current[6] || '—'} 行 · 估计 {current[5] || '—'} 行 · 循环 {current[10] || '—'} 次
        <nav aria-label="计划路径" style={{display:'flex',flexWrap:'wrap',gap:6}}>{current[0].split('.').map((_,i,p)=>{
          const path=p.slice(0,i+1).join('.');
          return <button key={path} className="text-button" onClick={()=>setNodeId(path)}>{path}</button>
        })}</nav>
        {current[8]&&<details><summary>条件与估算依据</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{current[8]}</pre></details>}
      </div>}
      <div className="analysis-plan">
        {tree.slice(0, limit).map((r, i) => {
          const expandable = childParents.has(r[0]),
            level = r[0].split('.').length;
          return (
            <div key={r[0]} style={{ marginInlineStart: Math.min(level - 1, 12) * 15 }}>
              {expandable ? (
                <button className="icon-button"
                  aria-label={'展开或折叠节点 ' + r[0]}
                  aria-expanded={!hidden.includes(r[0])}
                  onClick={() =>
                    setHidden(hidden.includes(r[0]) ? hidden.filter((x) => x !== r[0]) : [...hidden, r[0]])
                  }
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
              {i > 0 && Number(r[7]) >= 10 && <small>实际行数为估计的 {r[7]} 倍</small>}
            </div>
          );
        })}
        {tree.length>limit&&<button className="secondary-button" onClick={()=>more(limit+400)}>再显示 400 个节点</button>}
      </div>
    </MotionDetails>
  );
}
export function MysqlTree({text}:{text:string}){
 const rows=useMemo(()=>parseCsv(text,',',true,Number.MAX_SAFE_INTEGER).slice(1),[text]);
 const [query,search]=useState(''),[limit,more]=useState(100);
 const filtered=rows.filter(r=>[r[0],r[1],r[2],r[4]].join(' ').toLowerCase().includes(query.toLowerCase()));
 return <MotionDetails className="workbench-disclosure" open>
   <summary>MySQL 8 · 访问计划（{rows.length} 个节点）</summary>
   <label>筛选表、索引或路径 <input value={query} onChange={e=>{search(e.target.value);more(100)}} /></label>
   <p>每次估读行数和通过率来自优化器估值。展开节点查看对应 JSON 路径及依据。</p>
   <div style={{maxHeight:'45dvh',overflow:'auto',overflowWrap:'anywhere'}}>
   {filtered.slice(0,limit).map((r,i)=><details key={r[0]+i} style={{padding:'7px 0',marginInlineStart:Math.min(r[0].split('.').length-2,8)*9}}>
     <summary>{r[1].trim()} {r[2]} {r[3]} {r[7]}</summary>
     <code>{r[0]}</code>
     {r[2]&&<p>索引 {r[4]} · 每次估读 {r[5]} 行 · 通过率 {r[6]==='未知'?'未知':r[6]+'%'}</p>}
     <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{r[8]}</pre>
   </details>)}
   {!filtered.length&&<p>没有匹配的节点。</p>}
   {filtered.length>limit&&<button className="secondary-button" onClick={()=>more(limit+100)}>再显示 100 个节点</button>}
   </div>
 </MotionDetails>;
}
