import {saveText} from 'devkit:files';
import {useEffect,useState} from 'devkit:react';
function SvgImage({ text, alt }: { text: string; alt: string }) {
  const [url, set] = useState('');
  useEffect(() => {
    const u = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [text]);
  return <img src={url || undefined} alt={alt} />;
}
export function DiagramPreview({ text,source }: { text: string;source:string }) {
  const [zoom, setZoom] = useState(100);
  const [full,expand]=useState(false),[notice,message]=useState('');
  const [showSource,show]=useState(false);
  return <section className="diagram-preview" data-expanded={full} onKeyDown={e=>{if(e.key==='Escape')expand(false)}}>
    <nav aria-label="图表预览操作">
      <button type="button" className="secondary-button" aria-pressed={showSource} onClick={()=>show(!showSource)}>{showSource?'查看图表':'核对源码'}</button>
      <button type="button" className="secondary-button" onClick={()=>expand(!full)}>{full?'还原画布':'放大画布'}</button>
      <button type="button" className="secondary-button" onClick={()=>void saveText(text,'流程图.svg').then(message).catch(e=>message(e.message))}>导出 SVG</button>
    </nav>
    {notice&&<small role="status">{notice}</small>}
    <pre hidden={!showSource}>{source}</pre>
    <div hidden={showSource}>
    <label className="analysis-cursor">图表缩放 {zoom}%
    <input type="range" min={25} max={250} step={25} value={zoom} onChange={e => setZoom(Number(e.target.value))} />
  </label><div className="diagram-scroll" role="region" aria-label="Mermaid 图表" tabIndex={0}>
    <div style={{ width: zoom + '%' }}><SvgImage text={text} alt="Mermaid 图" /></div>
  </div></div></section>;
}
