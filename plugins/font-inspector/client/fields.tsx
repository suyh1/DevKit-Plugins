import type { FileControls } from '../../../tool-ui/tool-types';
import {useEffect,useState} from 'devkit:react';
export function Fields({text}: FileControls) {
  return (<>
                {text('previewText', '自定义预览样字', 'DevKit 开发者工具箱 0123456789 AaBbCc')}
              </>);
}
export function Preview({file,options:o}: FileControls){
  const [fontFamily, setFontFamily] = useState('');
  const [size, resize] = useState(32), [weight, setWeight] = useState(400);
  const [expanded,expand]=useState(false);
  const [unavailable, failed] = useState(false);
  useEffect(() => {
    setFontFamily(''); failed(false);
    if (!file || typeof FontFace === 'undefined') { setFontFamily(''); return; }
    const name = `devkit-font-preview-${Date.now()}`;
    let active = true;
    let loaded: FontFace | null = null;
    try {
      void file.arrayBuffer().then(bytes => new FontFace(name, bytes).load()).then((f) => {
        if (!active) return;
        loaded = f;
        document.fonts.add(f);
        setFontFamily(name);
      }).catch(() => { if (active) failed(true); });
    } catch { failed(true); }
    return () => {
      active = false;
      if (loaded) document.fonts.delete(loaded);
    };
  }, [file]);
  if (!file) return null;
  if (unavailable || typeof FontFace === 'undefined') return <p role="status">此字体无法在当前浏览器中预览，仍可检查文件信息。</p>;
  if (!fontFamily) return <p role="status">正在读取样字…</p>;
  const sample = Array.from((o.previewText || '').slice(0,512)).slice(0,256).join('') || 'DevKit 开发者工具箱 0123456789 AaBbCc 汉字排版预览';
  return <section className="font-sample">
    <div>
      <label>字号 · {size} px<input type="range" min={12} max={96} value={size} onChange={e=>resize(Number(e.target.value))}/></label>
      <label>字重 · {weight}<input type="range" min={100} max={900} step={100} value={weight} onChange={e=>setWeight(Number(e.target.value))}/></label>
    </div>
    <p style={{fontFamily:'"'+fontFamily+'", sans-serif',fontWeight:weight,fontSize:size}}>{sample}</p>
    <small>字重由浏览器匹配或合成。缺失的字符可能用系统字体显示。</small>
    {sample.length < (o.previewText?.length??0)&&<small>样字预览前 256 个字符</small>}
    <details onToggle={e=>expand(e.currentTarget.open)}><summary>比较常用字号</summary>
      {expanded&&[28,20,15,12].map(sz=><p key={sz}><small>{sz} px</small> <span style={{fontFamily:'"'+fontFamily+'", sans-serif',fontSize:sz}}>{sample}</span></p>)}
    </details>
  </section>;
}
