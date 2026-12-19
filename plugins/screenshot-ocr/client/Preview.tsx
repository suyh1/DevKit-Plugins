import { useEffect, useState } from 'devkit:react';
import { copyText } from 'devkit:motion-primitives';
import { Copy, Download } from 'devkit:icons';
import { saveBlob } from 'devkit:files';
import { originalBox } from '../image';

export function Preview({ report, slot, busy, onNotice, mark, highlight }) {
  const [text, set] = useState('');
  const [open,expand]=useState(false),[limit,show]=useState(40);
  const [notice, notify] = useState('');
  useEffect(() => {
    set(report?.text || '');
    show(40);
    notify('');
    highlight(null);
  }, [report]);

  async function copy() {
    try {
      await copyText(text);
      onNotice('已复制校对文字', 'success');
    } catch {
      onNotice('复制失败，请选中文字手动复制。', 'error');
    }
  }
  async function save() {
    try {
      const message = await saveBlob(
        new Blob([text], { type: 'text/plain;charset=utf-8' }),
        'screenshot.txt',
      );
      notify(message);
      onNotice(message, 'info');
    } catch {
      onNotice('另存失败，请重试。', 'error');
    }
  }
  const words = report?.low || [];
  return (
    <>
      <div className="ocr-heading">
        <strong>识别文字</strong>
        <button className="secondary-button" disabled={!text || busy} onClick={copy}>
          <Copy size={15} />
          复制
        </button>
        <button
          className="ocr-link"
          disabled={!text || busy}
          onClick={save}
          title="选择保存位置，另存为 screenshot.txt"
        >
          <Download size={15} />
          另存 TXT
        </button>
      </div>
      {busy ? (
        <div className="skeleton-lines ocr-loading" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      ) : (
        <textarea
          className="ocr-editor"
          aria-label="校对文字"
          readOnly={!report}
          spellCheck={false}
          placeholder={report ? '没有识别到文字，可以在这里补录' : '识别后可在这里校对文字'}
          value={text}
          onChange={(e) => {
            slot.dirty = e.target.value !== report.text;
            set(e.target.value);
            notify('');
          }}
        />
      )}
      {!!words.length && !busy && (
        <details className="ocr-low" onToggle={e=>expand(e.currentTarget.open)}>
          <summary>待核对 {words.length} 处，点击片段定位原图</summary>
          <div>
            {open&&words.slice(0,limit).map((word, i) => (
              <button
                key={i}
                className="secondary-button"
                aria-pressed={mark?.word === word}
                onClick={() =>
                  highlight(
                    mark?.word === word
                      ? null
                      : { word, ...originalBox(word, report.region, report.original) },
                  )
                }
              >
                {word.label} · {word.confidence}%
              </button>
            ))}
            {open&&words.length>limit&&<button type="button" className="text-button" onClick={()=>show(limit+40)}>再显示 40 处</button>}
          </div>
        </details>
      )}
      {notice && (
        <div className="ocr-foot" role="status">
          {notice}
        </div>
      )}
    </>
  );
}
