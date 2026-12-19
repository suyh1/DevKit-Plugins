import {useEffect,useState,useMemo} from 'devkit:react';
function SvgImage({ blob, alt }: { blob: Blob; alt: string }) {
  const [url, set] = useState('');
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return <img className="analysis-heatmap" src={url || undefined} alt={alt} />;
}
export function Comparison({source:input,text:output}:{source:string;text:string}) {
    const [mode, select]=useState('both');
    const blobs=useMemo(()=>[input,output].map(s=>new Blob([s],{type:'image/svg+xml'})),[input,output]);
    const bytes=blobs[1].size-blobs[0].size;
    const [revealed,reveal]=useState([false,false]);
    return (
      <section className="svg-report">
      <nav aria-label="预览方式">
        {[['both','并排'],['before','原图'],['after','优化图']].map(([id,label])=>
          <button type="button" key={id} className="secondary-button" aria-pressed={mode===id} onClick={()=>select(id)}>{label}</button>)}
        <span role="status">{bytes<0?'减少':bytes>0?'增加':'变化'} {Math.abs(bytes).toLocaleString()} 字节</span>
      </nav>
      <div className="svg-comparison">
        {[input, output].map((s, i) => (
          mode!=='both' && mode!==(i?'after':'before') ? null : <figure key={i}>
            <SvgImage blob={blobs[i]} alt={i ? '优化结果' : '原始图像'} />
            <figcaption>
              {i ? '优化后' : '原图'} · {blobs[i].size} 字节
            </figcaption>
            <details open={revealed[i]} onToggle={e=>{const open=e.currentTarget.open; reveal(old=>old.map((v,j)=>j===i?open:v))}}>
              <summary>核对源码</summary>{revealed[i]&&<pre>{s}</pre>}</details>
          </figure>
        ))}
      </div></section>
    );
}
