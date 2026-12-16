import {useEffect,useState} from 'devkit:react';
function SvgImage({ text, alt }: { text: string; alt: string }) {
  const [url, set] = useState('');
  useEffect(() => {
    const u = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [text]);
  return <img className="analysis-heatmap" src={url || undefined} alt={alt} />;
}
export function Comparison({source:input,text:output}:{source:string;text:string}) {
    const [mode, select]=useState('both');
    const bytes=new Blob([output]).size-new Blob([input]).size;
    return (
      <section className="svg-report">
      <nav aria-label="预览方式">
        {[['both','并排'],['before','原图'],['after','优化图']].map(([id,label])=>
          <button type="button" key={id} className="secondary-button" aria-pressed={mode===id} onClick={()=>select(id)}>{label}</button>)}
        <span role="status">{bytes<0?'减少':bytes>0?'增加':'变化'} {Math.abs(bytes).toLocaleString()} 字节</span>
      </nav>
      <div className="svg-comparison">
        {[input, output].map((s, i) => (
          <figure hidden={mode!=='both' && mode!==(i?'after':'before')} key={i}>
            <SvgImage text={s} alt={i ? '优化结果' : '原始图像'} />
            <figcaption>
              {i ? '优化后' : '原图'} · {new Blob([s]).size} 字节
            </figcaption>
            <details><summary>核对源码</summary><pre>{s}</pre></details>
          </figure>
        ))}
      </div></section>
    );
}
