import { useEffect, useRef, useState } from 'devkit:react';
import { copyText } from 'devkit:motion-primitives';
import { Copy, Download } from 'devkit:icons';
import { saveBlob } from 'devkit:files';
import { originalBox } from '../image';

const rowHeight = 26;

export function Preview({ report, slot, busy, onNotice, mark, highlight }) {
  const editor = useRef(null),
    origin = useRef(null),
    generation = useRef(0);
  const [text, set] = useState('');
  const [limit, show] = useState(40);
  const [notice, notify] = useState('');
  const [scroll, offset] = useState(0);
  useEffect(() => {
    set(report?.text || '');
    show(40);
    notify('');
    highlight(null);
    offset(0);
    generation.current++;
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
    const version = generation.current;
    try {
      const message = await saveBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), 'screenshot.txt');
      if (version === generation.current) {
        notify(message);
        if (message === '已取消保存') editor.current?.focus();
      }
      onNotice(message, message === '已取消保存' ? 'info' : 'success');
    } catch {
      onNotice('另存失败，请重试。', 'error');
    }
  }
  const lines = text.split('\n');
  const words = report?.low ?? [];
  const boxes = report?.lineBoxes ?? [];
  const aligned = lines.length === boxes.length;
  const first = Math.floor(scroll / rowHeight);
  const visible = lines.slice(first, first + 26);

  function locate(line, word) {
    const image = word ?? boxes[line - 1];
    if (!image || !editor.current) return;
    const el = editor.current;
    let start = 0;
    for (let i = 1; i < line; i++) start += lines[i - 1].length + 1;
    const end = start + lines[line - 1].length;
    const exact = word && lines[line - 1].slice(word.column, word.column + word.label.length) === word.label;
    origin.current = document.activeElement;
    el.focus({ preventScroll: true });
    el.setSelectionRange(
      exact ? start + word.column : start,
      exact ? start + word.column + word.label.length : end,
    );
    el.scrollTop = Math.max(0, (line - 3) * rowHeight);
    if (!exact) el.scrollLeft = 0;
    highlight({ word, line, ...originalBox(image, report.region, report.original) });
  }
  function follow() {
    const el = editor.current;
    if (!el || el.selectionStart !== el.selectionEnd || !aligned) return;
    const line = el.value.slice(0, el.selectionStart).split('\n').length;
    const box = boxes[line - 1];
    if (box && mark?.line !== line) highlight({ line, ...originalBox(box, report.region, report.original) });
  }
  function exit(e) {
    if (e.key !== 'Escape' || !mark) return;
    e.preventDefault();
    e.stopPropagation();
    highlight(null);
    origin.current?.focus();
  }
  function all() {
    origin.current = document.activeElement;
    editor.current?.focus();
    editor.current?.select();
    highlight(null);
  }
  return (
    <>
      <div className="ocr-heading">
        <strong>校对文字</strong>
        {slot.dirty && <small>已校对</small>}
        <button
          type="button"
          className="ocr-link"
          disabled={!text || busy}
          onClick={save}
          title="将当前校对版本另存为 screenshot.txt"
        >
          <Download size={15} />
          另存 TXT
        </button>
        <button type="button" className="secondary-button ocr-copy" disabled={!text || busy} onClick={copy}>
          <Copy size={15} />
          复制文字
        </button>
      </div>
      {busy ? (
        <div className="skeleton-lines ocr-loading" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      ) : (
        <div className="ocr-lines">
          {aligned && (
            <div className="ocr-gutter">
              {visible.map((_, i) => {
                const line = i + first + 1;
                return (
                  <button
                    type="button"
                    key={line}
                    style={{ top: 12 + (line - 1) * rowHeight - scroll }}
                    aria-label={'定位原图第 ' + line + ' 行'}
                    aria-pressed={mark?.line === line}
                    onClick={() => locate(line)}
                  >
                    {line}
                  </button>
                );
              })}
            </div>
          )}
          {mark && aligned && (
            <div
              className="ocr-active-line"
              aria-hidden="true"
              style={{ top: 12 + (mark.line - 1) * rowHeight - scroll }}
            />
          )}
          <textarea
            ref={editor}
            className="ocr-editor"
            aria-label="校对文字"
            readOnly={!report}
            spellCheck={false}
            wrap="off"
            rows={Math.min(22, Math.max(1, lines.length))}
            placeholder={report ? '没有识别到文字，可以在这里补录' : '识别后可在这里校对文字'}
            value={text}
            onScroll={(e) => offset(e.currentTarget.scrollTop)}
            onKeyDown={exit}
            onSelect={follow}
            onChange={(e) => {
              slot.dirty = e.target.value !== report.text;
              generation.current++;
              set(e.target.value);
              highlight(null);
              notify('');
            }}
          />
        </div>
      )}
      {words.length > 0 && !busy && (
        <section className="ocr-low" aria-label="低置信度片段">
          {aligned ? (
            <>
              {words.slice(0, limit).map((word, i) => (
                <button
                  type="button"
                  key={i}
                  className="ocr-link"
                  aria-pressed={mark?.word === word}
                  onClick={() => locate(word.line, word)}
                >
                  <small>第 {word.line} 行</small>
                  <span>{word.label}</span>
                  <small>{word.confidence}%</small>
                  <span>定位原图</span>
                </button>
              ))}
              {words.length > limit && (
                <button type="button" className="ocr-link" onClick={() => show(limit + 40)}>
                  再显示 40 处
                </button>
              )}
            </>
          ) : (
            <small>行数已更改，请在原图中核对。</small>
          )}
        </section>
      )}
      {report && !busy && (
        <div className="ocr-meta">
          {!!report.text && (
            <span>
              平均置信度 <b>{report.confidence}%</b> · 待核对 <b>{words.length} 处</b>
            </span>
          )}
          <button type="button" className="ocr-link" disabled={!text} onClick={all}>
            全选文字
          </button>
        </div>
      )}
      {notice && (
        <div className="ocr-foot" role="status">
          {notice}
        </div>
      )}
    </>
  );
}
