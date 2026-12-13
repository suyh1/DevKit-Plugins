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
export function DiagramPreview({ text }: { text: string }) {
  const [zoom, setZoom] = useState(100);
  return <section><label className="analysis-cursor">图表缩放 {zoom}%
    <input type="range" min={25} max={250} step={25} value={zoom} onChange={e => setZoom(Number(e.target.value))} />
  </label><div className="diagram-scroll" role="region" aria-label="Mermaid 图表" tabIndex={0}>
    <div style={{ width: zoom + '%' }}><SvgImage text={text} alt="Mermaid 图" /></div>
  </div></section>;
}
