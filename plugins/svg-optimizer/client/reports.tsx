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
    return (
      <div className="svg-comparison">
        {[input, output].map((s, i) => (
          <figure key={i}>
            <SvgImage text={s} alt={i ? '优化结果' : '原始图像'} />
            <figcaption>
              {i ? '优化后' : '原图'} · {new Blob([s]).size} 字节
            </figcaption>
          </figure>
        ))}
      </div>
    );
}
