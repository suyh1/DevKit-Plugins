import {useMemo, useState} from 'devkit:react';
import {MotionDetails} from 'devkit:Motion';
import {parseCsv} from 'devkit:practical';
export function PauseChart({ text }: { text: string }) {
  const all = useMemo(
      () =>
        parseCsv(text, ',')
          .slice(1)
          .filter((r) => r[0]),
      [text],
    ),
    [at, setAt] = useState(0),
    [cursor, setCursor] = useState(0),
    start = Math.min(at, Math.max(0, all.length - 200)),
    rows = all.slice(start, start + 200),
    selected = Math.min(cursor, rows.length - 1),
    event = rows[selected];
  const peak = useMemo(()=>all.reduce((candidate,r,i)=>+r[3]>+all[candidate][3]?i:candidate,0),[all]);
  const max=Math.max(1,Number(all[peak]?.[3]??0));
  function jumpToPeak() {
    const nextStart=Math.max(0,Math.min(peak-60,all.length-200));
    setAt(nextStart);setCursor(peak-nextStart);
  }
  return (
    <MotionDetails className="workbench-disclosure" open>
      <summary>GC 停顿 · {all.length} 次 · 统一纵轴 {max} ms</summary>
      {!!all.length&&<button type="button" className="secondary-button gc-peak" onClick={jumpToPeak}>
        最长停顿 · {all[peak][3]} ms · {all[peak][1]} · 第 {all[peak][0]} 行
      </button>}
      <svg viewBox="0 0 800 130" role="img" aria-label="按日志先后绘制的停顿毫秒">
        {rows.map((r, i) => {
          const height = (+r[3] / max) * 118;
          return (
            <rect
              key={i}
              onPointerEnter={() => setCursor(i)} onClick={() => setCursor(i)}
              x={(800 * i) / rows.length}
              y={125 - height}
              height={Math.max(1, height)}
              width={Math.max(1, 800 / rows.length - 1)}
              fill={i === selected ? 'var(--text)' : 'var(--accent)'}
            >
              <title>
                {r[1]+' · '+r[2]+' · '+r[3]+' ms · '+r[4]}
              </title>
            </rect>
          );
        })}
      </svg>
      {event && <label className="analysis-cursor">选中事件
        <input type="range" min={0} max={rows.length - 1} value={selected}
          onChange={e => setCursor(Number(e.target.value))} />
        <output>第 {start + selected + 1} 次 · {event.slice(1, 3).join(' · ')} · {event[3]} ms · {event.slice(4).filter(Boolean).join(' · ')}</output>
      </label>}
      {all.length > 200 && (
        <label>
          起始事件 {start + 1}
          <input
            type="range"
            value={start}
            min={0}
            max={all.length - 200}
            onChange={(e) => setAt(+e.target.value)}
          />
        </label>
      )}
    </MotionDetails>
  );
}
export function ThreadGroups({ text }: { text: string }) {
  const rows = useMemo(() => parseCsv(text, ',', true, Number.MAX_SAFE_INTEGER).slice(1), [text]);
  const [selected, select] = useState(0);
  const [state,filter]=useState('');
  const [back,previous]=useState<number>();
  const {counts,indexed,named}=useMemo(()=>{
    const counts=new Map<string,number>(),named=new Map<string,Set<number>>();
    rows.forEach((group,i)=>{
      counts.set(group[0],(counts.get(group[0])||0)+Number(group[1]));
      for(const name of group[2].split('\n')){
        const ids=named.get(name)??new Set<number>();
        ids.add(i);
        named.set(name,ids);
      }
    });
    return {counts,named,indexed:new Map(rows.map((row,i)=>[row,i]))};
  },[rows]);
  const visible=useMemo(()=>state?rows.filter(r=>r[0]===state):rows,[rows,state]);
  const row = !state||rows[selected]?.[0]===state ? rows[selected] : visible[0] ?? rows[0];
  if (!row) return null;
  const owners = new Set(row[3].split('\n').map(line=>line.split(' → ')[1]).filter(name=>name&&name!=='未知'));
  const candidates=new Set<number>();
  for(const name of owners)for(const id of named.get(name)??[])if(rows[id]!==row)candidates.add(id);
  return <div className="thread-inspector">
    <div className="thread-counts">
      {[...counts].map(([name,count])=><button type="button" key={name} aria-pressed={state===name}
        className="secondary-button" onClick={()=>filter(name===state?'':name)}>{name} · {count}</button>)}
    </div>
    <label>线程状态与同栈组<select value={indexed.get(row)} onChange={e => select(Number(e.target.value))}>
      {visible.map((group, i) => <option key={i} value={indexed.get(group)}>{group[0]} · {group[1]} 个线程 · {group[2].split('\n')[0]}</option>)}
    </select></label>
    <section aria-label="线程详情"><h3>{row[0]} · {row[1]} 个线程</h3>
      {back!=null&&<button type="button" className="text-button" onClick={()=>{select(back);filter('');previous(undefined)}}>返回原线程组</button>}
      {[...candidates].map(i=>
        <button type="button" key={i} className="text-button" onClick={()=>{previous(indexed.get(row));filter('');select(i)}}>查看持锁线程组 · {rows[i][2].split('\n')[0]}</button>)}
      <dl><dt>线程名</dt><dd><pre>{row[2]}</pre></dd>
        <dt>等待锁 → 持有者</dt><dd><pre>{row[3] || '无已记录的等待锁'}</pre></dd>
        <dt>调用栈</dt><dd><pre>{row[4] || '无可用栈帧'}</pre></dd></dl></section>
  </div>;
}


export function MavenPaths({text}:{text:string}) {
  const rows=useMemo(()=>parseCsv(text,',',true,Number.MAX_SAFE_INTEGER).slice(1),[text]);
  const [query,search]=useState(''),[limit,more]=useState(50);
  const keys=useMemo(()=>rows.map(row=>(row[0]+' '+row[3]).toLowerCase()),[rows]);
  const needle=query.trim().toLowerCase();
  const visible=useMemo(()=>needle?rows.filter((_,i)=>keys[i].includes(needle)):rows,[rows,keys,needle]);
  return <section className="maven-paths">
    <label>定位组件 <input type="search" value={query} placeholder="名称或版本" onChange={e=>{search(e.target.value);more(50)}}/></label>
    <span role="status"> {visible.length} 条路径</span>
    <div key={query}>
      {visible.slice(0,limit).map((row,i)=><details key={i}>
        <summary>{row[0]} {row[3]&&' · '+row[3]}</summary>
        <ol>{row[2].split(' → ').map((name,j)=><li key={j}>{name}</li>)}</ol>
      </details>)}
      {visible.length>limit&&<button className="text-button" onClick={()=>more(limit+50)}>再显示 50 项</button>}
    </div>
  </section>;
}
