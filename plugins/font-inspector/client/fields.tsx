import {useEffect,useState} from 'devkit:react';
export function Fields({text}) {
  return (<>
                {text('previewText', '自定义预览样字', 'DevKit 开发者工具箱 0123456789 AaBbCc')}
              </>);
}
export function Preview({file,options:o}){
  const [fontFamily, setFontFamily] = useState('');
  useEffect(() => {
    if (!file || typeof FontFace === 'undefined') { setFontFamily(''); return; }
    const name = `devkit-font-preview-${Date.now()}`;
    let active = true;
    let loaded = null;
    try {
      void file.arrayBuffer().then(bytes => new FontFace(name, bytes).load()).then((f) => {
        if (!active) return;
        loaded = f;
        document.fonts.add(f);
        setFontFamily(name);
      }).catch(() => { if (active) setFontFamily(''); });
    } catch { setFontFamily(''); }
    return () => {
      active = false;
      if (loaded) document.fonts.delete(loaded);
    };
  }, [file]);
  return fontFamily ? (<div className="font-preview-waterfall" style={{ fontFamily: `"${fontFamily}", sans-serif`, padding: '14px 16px', border: '1px solid var(--line)', borderRadius: '10px', background: 'var(--soft)', display: 'grid', gap: '8px' }}>
              {[28, 20, 15, 12].map((sz) => (
                <div key={sz} style={{ fontSize: `${sz}px`, lineHeight: 1.4, wordBreak: 'break-word' }}>
                  <small style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--muted)', marginRight: '8px' }}>{sz}px</small>
                  {o.previewText || 'DevKit 开发者工具箱 0123456789 AaBbCc 汉字排版预览'}
                </div>
              ))}
            </div>) : null;
}
