import { useEffect, useState } from 'devkit:react';
import { copyText } from 'devkit:motion-primitives';
export function Preview({ report: r, download }) {
  const [text, set] = useState(r.text),
    [box, mark] = useState(null),
    [url, src] = useState(''),
    [notice, notify] = useState('');
  useEffect(() => {
    const u = URL.createObjectURL(r.source);
    src(u);
    return () => URL.revokeObjectURL(u);
  }, [r]);
  return (
    <>
      <strong>对照校对</strong>
      <small>仅复制或另存下方编辑区的文字。路径、数字与相似字符需要人工确认。另存时选择 TXT 保存位置。</small>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          disabled={!text}
          className="secondary-button"
          onClick={async () => {
            try {
              await copyText(text);
              notify('已复制');
            } catch {
              notify('复制失败，可另存文本。');
            }
          }}
        >
          复制校对文本
        </button>
        <button
          disabled={!text}
          className="secondary-button"
          onClick={() => void download(new Blob([text], { type: 'text/plain' }), 'screenshot.txt')}
        >
          另存 screenshot.txt
        </button>{' '}
        {notice}
      </div>
      <div
        style={{
          display: 'grid',
          gap: 8,
          gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,280px),1fr))',
        }}
      >
        <div style={{ position: 'relative', alignSelf: 'start' }}>
          {url && <img src={url} style={{ display: 'block', width: '100%' }} alt="识别区域" />}
          {box && (
            <div
              style={{
                position: 'absolute',
                boxSizing: 'border-box',
                pointerEvents: 'none',
                border: '2px solid #df7612',
                background: '#fad92f55',
                left: (100 * box.x) / r.region.w + '%',
                top: (100 * box.y) / r.region.h + '%',
                width: (100 * box.w) / r.region.w + '%',
                height: (100 * box.h) / r.region.h + '%',
              }}
            />
          )}
        </div>
        <textarea
          aria-label="校对文字"
          style={{ maxWidth: '100%', minHeight: 150 }}
          value={text}
          onChange={(e) => set(e.target.value)}
        />
      </div>
      {r.low.length > 0 && (
        <details>
          <summary>置信度低于 80，点击定位原图</summary>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', overflow: 'auto', maxHeight: 200 }}>
            {r.low.map((b, i) => (
              <button key={i} className="secondary-button" aria-pressed={box === b} onClick={() => mark(b)}>
                {b.label} · {b.confidence}%
              </button>
            ))}
          </div>
        </details>
      )}
    </>
  );
}
