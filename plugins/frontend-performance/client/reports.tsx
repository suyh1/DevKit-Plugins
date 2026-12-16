import {useMemo, useState} from 'devkit:react';
import {MotionDetails} from 'devkit:Motion';
import {parseCsv} from 'devkit:practical';
export function Samples({ text:source }: { text: string }) {
  const [head, ...rows] = useMemo(() => parseCsv(source, ',', true, Number.MAX_SAFE_INTEGER), [source]);
  const [cursor, setCursor] = useState(0);
  const timeline = head[0] === '起点 ms',
    stackIdx = timeline ? 2 : 3;
  const [offset,move]=useState(0);
  const start=Math.max(0,Math.min(offset,Math.floor((rows.length-1)/180)*180));
  const origin=timeline?Number(rows[start]?.[0]??0):0;
  const bars = rows.slice(start, start+180).map((r) => ({
    label: r[stackIdx],
    start: timeline ? +r[0]-origin : 0,
    cumulative:r[5],
    parts: [+r[1]],
    duration: +r[1],
  }));
  const total = bars.reduce((n, r) => Math.max(n, r.start + r.duration), 1),
    palette = ['#71899c', '#816cb1', '#4390ae', '#c38b49', '#4d9273', '#577ac2'];
  const selected = Math.min(cursor, bars.length - 1);
  const current = bars[selected];
  if(!current)return <p>此区间没有可用采样。</p>;
  const readout = <>
   {rows.length>180&&<div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
      <button type="button" className="secondary-button" disabled={!start} onClick={()=>{move(start-180);setCursor(0)}}>上一段</button>
      <span>{timeline?origin+' 至 '+(origin+total)+' ms':(start+1)+' 至 '+(start+bars.length)+' 项'}</span>
      <button type="button" className="secondary-button" disabled={start+180>=rows.length} onClick={()=>{move(start+180);setCursor(0)}}>下一段</button>
    </div>}
    <label className="analysis-cursor">采样
    <input type="range" min={0} max={bars.length - 1} value={selected} onChange={e => setCursor(Number(e.target.value))} />
    <output style={{overflowWrap:'anywhere'}}>{start+selected + 1}. {current.label} · {timeline?'起点 '+(current.start+origin)+' ms':'累计 '+current.cumulative+' ms'} · 自身 {current.duration} ms</output>
  </label></>;
  if (timeline) {
    const depth = Math.min(
      35,
      bars.reduce((n, b) => Math.max(n, b.label.split(' → ').length), 0),
    );
    return (
      <section>{readout}<svg viewBox={'0 0 1000 ' + Math.max(1, depth * 20)} role="img" aria-label="调用栈火焰图">
        {bars.flatMap((bar, i) =>
          bar.label
            .split(' → ')
            .slice(0, depth)
            .map((name, j) => (
              <rect
                key={i + '-' + j} onPointerEnter={() => setCursor(i)} onClick={() => setCursor(i)}
                stroke={i === selected ? 'var(--text)' : 'none'}
                x={(bar.start / total) * 1000}
                y={j * 20}
                width={(bar.duration / total) * 1000}
                height={19}
                fill={palette[(name.length + j) % 6]}
              >
                <title>
                  {name} · {bar.duration} ms
                </title>
              </rect>
            )),
        )}
      </svg></section>
    );
  }
  return (
    <MotionDetails className="workbench-disclosure" open>
      <summary>
        采样自身用时 · 当前 {bars.length} 项
      </summary>
      {readout}
      <div className="analysis-bars">
        {bars.map((r, i) => (
          <div key={i} onClick={() => setCursor(i)} onPointerEnter={() => setCursor(i)}>
            <small title={r.label}>{r.label}</small>
            <span>
              {r.parts.map((n, j) => (
                <i
                  key={j}
                  style={{ marginLeft: j === 0 ? (r.start / total) * 100 + '%' : 0, width: (Math.max(0, n) / total) * 100 + '%', background: palette[j] }}
                  title={n + ' ms'}
                />
              ))}
            </span>
          </div>
        ))}
      </div>
    </MotionDetails>
  );
}
export function Frames({text}:{text:string}) {
 const rows=useMemo(()=>parseCsv(text,',',true,Number.MAX_SAFE_INTEGER).slice(1),[text]);
 const [status,setStatus]=useState(''),[limit,show]=useState(50);
 const filtered=rows.filter(r=>!status||r[1]===status);
 return <MotionDetails className="workbench-disclosure" open>
  <summary>堆栈定位与源码</summary>
  <label>映射状态 <select value={status} onChange={e=>{setStatus(e.target.value);show(50)}}>
   <option value="">全部</option>{[...new Set(rows.map(r=>r[1]))].map(x=><option key={x}>{x}</option>)}
  </select> · {filtered.length} 帧</label>
  <div style={{maxHeight:'42dvh',overflow:'auto',overflowWrap:'anywhere'}}>
   {filtered.slice(0,limit).map((r,i)=><details key={i+r[0]} style={{paddingBlock:7}}>
     <summary>{r[1]} · {r[0]}</summary>
     {r[2]&&<code>{r[2]}:{r[3]}:{r[4]} {r[5]}</code>}
     {r[6]?<pre style={{overflow:'auto'}}>{r[6]}</pre>:<p>未提供对应源代码。</p>}
   </details>)}
   {filtered.length>limit&&<button className="secondary-button" onClick={()=>show(limit+50)}>再显示 50 帧</button>}
  </div>
 </MotionDetails>;
}
