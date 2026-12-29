import { useEffect, useRef, useState } from 'devkit:react';
import { MotionButton } from 'devkit:Motion';
import { FileImage, FlaskConical, Upload, X } from 'devkit:icons';
import { captureRegion, saveBlob } from 'devkit:files';
import { isApplePlatform, modShortcut } from 'devkit:platform-keys';
import SegmentedControl from 'devkit:SegmentedControl';
import meta from '../plugin.json';
import { drawSample, formats, screenshotName, validateFile, validateSize } from '../image';
import { Region } from './Region';
import { ShotActions } from './ShotActions';
import { Preview } from './Preview';

const form = meta.desktop[0];
const languages = form.fields[0].entries.map(([value, label]) => ({ value, label }));
export const slots = new Map();

function sampleImage() {
  const canvas = document.createElement('canvas');
  canvas.width = 530;
  canvas.height = 104;
  drawSample(canvas.getContext('2d'));
  const bytes = Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), (c) => c.charCodeAt(0));
  return new File([bytes], '示例.png', { type: 'image/png' });
}

function ScanIllustration() {
  return (
    <svg
      className="ocr-scan"
      viewBox="0 0 128 96"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect
        x="26"
        y="11"
        width="76"
        height="74"
        rx="9"
        fill="var(--tint)"
        stroke="none"
        transform="rotate(-10 64 48)"
      />
      <rect x="27" y="12" width="74" height="72" rx="8" fill="var(--surface)" stroke="var(--line)" />
      <path d="M41 46l8-19 8 19m-13-7h10m13-10h19M67 37h13M42 61h44m-44 8h27" strokeWidth="3" />
      <path
        d="M19 28V13q0-6 6-6h12m54 0h12q6 0 6 6v15M19 68v15q0 6 6 6h12m54 0h12q6 0 6-6V68"
        strokeWidth="2.5"
      />
      <path d="M9 53h110" strokeWidth="3" stroke="var(--success)" />
    </svg>
  );
}

export function Workbench({ headingActions, initialImage, task, onEdit, onRun, onCancel, onNotice }) {
  const root = useRef(null),
    picker = useRef(null);
  const slot = useRef({ sequence: 0 }).current;
  const [dragging, drag] = useState(false),
    [advanced, expand] = useState(false);
  const [problem, warn] = useState(''),
    [pending, setPending] = useState(null);
  const [mark, highlight] = useState(null);
  const [dimensions, measure] = useState(null);
  const [capturing, setCapturing] = useState(false);
  const [progress, setProgress] = useState('');
  const busy = task.status === 'running';
  const { file, report } = slot;
  const options = { ...form.defaults, ...task.options };
  const status = task.status;
  useEffect(() => {
    slots.set(task.id, slot);
    slot.onProgress = setProgress;
    return () => {
      slot.onProgress = undefined;
      slot.bitmap?.close();
      slot.bitmap = undefined;
      slots.delete(task.id);
      slot.sequence++;
    };
  }, [task.id]);

  // Explicitly handed off by the user. Direct capture still calls the shared files API.
  useEffect(() => {
    if (initialImage && !slot.file) void importFiles([initialImage]);
  }, [initialImage]);

  // Wait for the host to commit the new task options before starting OCR.
  useEffect(() => {
    if (slot.auto && options.localKey === task.id && !busy) {
      slot.auto = false;
      onRun();
    }
  }, [task.options, busy]);

  function change(values) {
    warn('');
    highlight(null);
    onEdit({
      input: '',
      options: { ...options, ...values, localKey: task.id },
      fileName: slot.file?.name || '',
      output: '',
      elapsed: null,
    });
  }
  function protect(action) {
    if (slot.dirty) {
      const editor = root.current.querySelector('.ocr-editor');
      if (editor)
        slot.returnTo = { start: editor.selectionStart, end: editor.selectionEnd, top: editor.scrollTop };
      setPending(() => action);
    } else action();
  }
  const [savingEdits, setSavingEdits] = useState(false);
  async function saveBeforeReplace() {
    const editor = root.current?.querySelector('.ocr-editor');
    if (!editor || !pending || savingEdits) return;
    const sequence = slot.sequence;
    setSavingEdits(true);
    try {
      const copy = new Blob([editor.value], { type: 'text/plain;charset=utf-8' });
      const message = await saveBlob(copy, 'screenshot.txt');
      if (sequence !== slot.sequence || !root.current) return;
      if (!message || message === '已取消保存') return retain();
      onNotice(message, 'success');
      setPending(null);
      pending();
    } catch {
      onNotice('另存失败，已保留校对文字。请重试。', 'error');
    } finally {
      setSavingEdits(false);
    }
  }
  function retain() {
    const before = document.activeElement;
    setPending(null);
    requestAnimationFrame(() => {
      const editor = root.current?.querySelector('.ocr-editor');
      const saved = slot.returnTo;
      if (!editor || !saved || (document.activeElement !== document.body && document.activeElement !== before)) return;
      editor.focus();
      editor.setSelectionRange(saved.start, saved.end);
      editor.scrollTop = saved.top;
    });
  }
  function replace(next, sample = false, bitmap = undefined, startedAt = undefined) {
    slot.startedAt = startedAt;
    slot.bitmap?.close();
    slot.bitmap = bitmap;
    ++slot.sequence;
    slot.generation = slot.sequence;
    Object.assign(slot, { file: next, report: null, dirty: false, sample, auto: !!next && !sample });
    expand(false);
    measure(null);
    change(sample ? form.defaults : { region: '' });
    root.current.scrollTop = 0;
  }
  async function capture() {
    if (busy || pending || slot.capturing) return;
    const trigger = document.activeElement;
    const seq = ++slot.sequence;
    warn('');
    setCapturing(true);
    slot.capturing = true;
    try {
      const blob = await captureRegion();
      if (!blob || seq !== slot.sequence || slots.get(task.id) !== slot) return;
      await importFiles([new File([blob], screenshotName(), { type: 'image/png' })]);
    } catch (error) {
      if (seq === slot.sequence) warn(error.message || '截图失败，请重试或使用系统截图后粘贴。');
    } finally {
      slot.capturing = false;
      setCapturing(false);
      requestAnimationFrame(() => {
        if (seq === slot.sequence && document.activeElement === document.body) trigger?.focus();
      });
    }
  }
  async function importFiles(files) {
    if (pending) return;
    if (busy) return warn('正在识别，请先停止或等待识别完成。');
    const seq = ++slot.sequence;
    if (files.length !== 1) return warn('一次只能识别一张图片，请重新选择。');
    const next = files[0];
    try {
      const startedAt = performance.timeOrigin + performance.now();
      validateFile(next);
      // Never decode several large imports at once. Only the newest waiting choice survives.
      if (slot.decoding) await slot.decoding.catch(() => {});
      if (seq !== slot.sequence || slots.get(task.id) !== slot) return;
      const decoding = (slot.decoding = createImageBitmap(next));
      let bitmap;
      try {
        bitmap = await decoding;
      } catch {
        throw Error('无法打开这张图片，请检查文件后重试。');
      } finally {
        if (slot.decoding === decoding) slot.decoding = undefined;
      }
      try {
        validateSize(bitmap);
        if (seq !== slot.sequence || slots.get(task.id) !== slot) return;
        // Awaiting confirmation can be indefinite. Keep only the original File then.
        if (slot.dirty) protect(() => replace(next));
        else replace(next, false, bitmap, startedAt);
      } finally {
        if (slot.bitmap !== bitmap) bitmap.close();
      }
    } catch (error) {
      if (seq === slot.sequence) warn(error.message);
    }
  }
  useEffect(() => {
    function paste(event) {
      const node = root.current;
      if (
        slot.capturing ||
        !node?.getClientRects().length ||
        node.closest('[hidden],[inert]') ||
        event.defaultPrevented
      )
        return;
      const inside = node.contains(event.target);
      if (!inside && event.target.closest?.('input,textarea,[contenteditable=true],[role=dialog]')) return;
      const data = event.clipboardData;
      const files = data?.files?.length
        ? data.files
        : Array.from(data?.items || [])
            .filter((item) => item.kind === 'file')
            .map((item) => item.getAsFile())
            .filter(Boolean);
      if (!files.length) {
        if (!event.target.closest?.('input,textarea,[contenteditable=true]'))
          warn('剪贴板里没有图片，请先复制图片再粘贴。');
        return;
      }
      event.preventDefault();
      void importFiles(files);
    }
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  });
  async function pasteImage() {
    if (busy || capturing || pending) return;
    const seq = ++slot.sequence;
    try {
      const contents = await navigator.clipboard.read();
      if (seq !== slot.sequence) return;
      const image = contents.find((item) => item.types.some((type) => formats.includes(type)));
      if (!image) return warn('剪贴板里没有图片，请先复制图片再粘贴。');
      const type = image.types.find((type) => formats.includes(type));
      const blob = await image.getType(type);
      if (seq === slot.sequence) await importFiles([new File([blob], '剪贴板.' + type.split('/')[1], { type })]);
    } catch {
      if (seq === slot.sequence) warn('请按 ' + modShortcut('V') + ' 粘贴图片，或选择本机图片。');
    }
  }
  function run() {
    ++slot.sequence;
    warn('');
    highlight(null);
    slot.replace = true;
    onRun();
  }
  useEffect(() => {
    if (problem || pending || status === 'error') root.current.scrollTop = 0;
  }, [problem, pending, status]);
  const shortcut = (
    <span className="ocr-shortcut">
      <kbd>{modShortcut('V')}</kbd> 粘贴图片
    </span>
  );
  const screenShot =
    typeof captureRegion === 'function' ? (
      <MotionButton
        className={file ? 'secondary-button' : 'run-button'}
        disabled={busy || capturing}
        aria-label="截图识别"
        onClick={capture}
        title="暂时隐藏 DevKit，拖动框选屏幕，松开自动识别。Esc 取消"
      >
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M8 3H4a1 1 0 0 0-1 1v4m13-5h4a1 1 0 0 1 1 1v4M3 16v4a1 1 0 0 0 1 1h4m8 0h4a1 1 0 0 0 1-1v-4M7 12h10m-5-5v10" />
        </svg>
        {capturing ? '正在截图…' : '截图识别'}
      </MotionButton>
    ) : (
      <span className="ocr-foot">
        {isApplePlatform()
          ? '按 ⌃ ⇧ ⌘ 4 框选'
          : /Win/.test(navigator.platform)
            ? '按 Win + Shift + S 框选'
            : '用系统截图工具框选并复制'}
        ，再按 {shortcut}
      </span>
    );
  const select = (
    <button
      className={file || typeof captureRegion === 'function' ? 'secondary-button' : 'run-button'}
      disabled={busy}
      onClick={() => picker.current.click()}
    >
      <Upload size={16} />
      {file ? '更换图片' : '选择图片'}
    </button>
  );
  const pasteButton = (
    <button type="button" className="ocr-link" disabled={busy || capturing} onClick={pasteImage}>
      粘贴图片
    </button>
  );
  const feedback = problem || (status === 'error' ? task.error : '');
  const message = busy
    ? progress || '正在本机识别…'
    : status === 'cancelled'
      ? '已停止，可重新识别'
      : status === 'success' && report
        ? report.text
          ? (report.note || '') + '识别耗时 ' + report.elapsed + ' ms'
          : report.summary
        : report
          ? '设置已更改，重新识别后更新文字'
          : slot.sample
            ? '已载入本地示例'
            : '';
  return (
    <section
      className="ocr-workbench"
      ref={root}
      aria-label="图片文字识别"
      data-dragging={dragging}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          drag(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) drag(false);
      }}
      onDrop={(e) => {
        drag(false);
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          void importFiles(e.dataTransfer.files);
        }
      }}
    >
      <input
        ref={picker}
        className="ocr-picker"
        tabIndex={-1}
        aria-label="截图"
        type="file"
        disabled={busy}
        accept={formats.join(',')}
        onChange={(e) => {
          const files = Array.from(e.target.files);
          e.target.value = '';
          if (files.length) void importFiles(files);
        }}
      />
      {feedback && (
        <div role="alert" className="ocr-warning">
          {feedback}
        </div>
      )}
      <div>
        {!file ? (
          <div className="ocr-empty" inert={capturing}>
            <div
              className="ocr-drop"
              tabIndex={0}
              role="button"
              aria-label="选择或拖入图片"
              onClick={() => picker.current.click()}
              onKeyDown={(e) => {
                if (['Enter', ' '].includes(e.key)) {
                  e.preventDefault();
                  picker.current.click();
                }
              }}
            >
              <ScanIllustration />
              <h2>{dragging ? '松开鼠标，开始识别' : '拖入图片，提取文字'}</h2>
              <p>也可按 {shortcut}</p>
              <span className="ocr-formats">PNG、JPEG 或 WebP，最大 10 MB</span>
            </div>
            <div className="ocr-start">
              {screenShot}
              {select}
              {pasteButton}
              {headingActions}
              <span className="editor-footer">
                <button disabled={busy} onClick={() => replace(sampleImage(), true)}>
                  <FlaskConical size={15} />
                  示例
                </button>
              </span>
            </div>
            <small>
              {typeof captureRegion === 'function' && '截图时暂时隐藏 DevKit，按 Esc 取消。'}图片仅在本机识别。
            </small>
          </div>
        ) : (
          <>
            <div className="ocr-bar" inert={!!pending || capturing}>
              <div className="ocr-origin">
                <FileImage size={17} />
                <span title={file.name}>{file.name}</span>
                {dimensions && (
                  <small>
                    {dimensions.width} × {dimensions.height}
                  </small>
                )}
              </div>
              {select}
              {pasteButton}
              {screenShot}
              <button
                type="button"
                className="ocr-link"
                aria-label="移除图片"
                title="移除图片"
                disabled={busy}
                onClick={() => protect(() => replace(null))}
              >
                <X size={16} />
              </button>
              <div className="ocr-mode">
                <SegmentedControl
                  label="识别语言"
                  disabled={busy}
                  options={languages}
                  value={options.language}
                  onChange={(language) => change({ language })}
                />
                <button
                  type="button"
                  className="ocr-link"
                  aria-expanded={advanced}
                  onClick={() => expand(!advanced)}
                >
                  高级设置 {advanced ? '−' : '+'}
                </button>
                {headingActions}
              </div>
              <div className="ocr-stage">
                <span className={'ocr-state status-' + status} role="status">
                  {message}
                </span>
                <MotionButton className="run-button" onClick={busy ? onCancel : () => protect(run)}>
                  {busy ? '停止' : options.region ? '识别选区' : report ? '重新识别' : form.action}
                </MotionButton>
              </div>
            </div>
            <div className="ocr-panes">
              <div className="ocr-source" inert={!!pending || capturing}>
                <Region {...{ slot, busy, change, mark, measure }} o={options} />
                <ShotActions
                  key={slot.generation + options.region}
                  file={file}
                  region={options.region}
                  onNotice={onNotice}
                />
              </div>
              <div className="ocr-result">
                {pending && (
                  <div
                    className="ocr-confirm"
                    role="alert"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && !savingEdits) {
                        e.preventDefault();
                        e.stopPropagation();
                        retain();
                      }
                    }}
                  >
                    <strong>继续操作会覆盖已校对的文字。</strong>
                    <button type="button" className="secondary-button" autoFocus disabled={savingEdits} onClick={retain}>
                      保留校对
                    </button>
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={savingEdits}
                      onClick={saveBeforeReplace}
                    >
                      另存校对文字后替换
                    </button>
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={savingEdits}
                      onClick={() => {
                        setPending(null);
                        pending();
                      }}
                    >
                      确认替换
                    </button>
                  </div>
                )}
                <div inert={!!pending || capturing}>
                  <Preview key={slot.generation} {...{ report, slot, busy, onNotice, mark, highlight }} />
                </div>
              </div>
            </div>
            <div className="ocr-controls" inert={!!pending || capturing}>
              <span>
                识别范围 <b>{options.region ? '选区' : '整张'}</b>
              </span>
              {form.fields.slice(2).map(({ key, label, entries }) => (
                <label key={key}>
                  {label}
                  <select
                    disabled={busy}
                    value={options[key]}
                    aria-label={label}
                    onChange={(e) => change({ [key]: e.target.value })}
                  >
                    {entries.map(([value, text]) => (
                      <option key={value} value={value}>
                        {text}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              {advanced && (
                <label className="ocr-advanced">
                  {form.fields[1].label}
                  <input
                    type="text"
                    disabled={busy}
                    aria-label={form.fields[1].label}
                    value={options.region}
                    onChange={(e) => change({ region: e.target.value })}
                    placeholder="例如 20,30,400,180"
                  />
                </label>
              )}
              <span className="ocr-keyhint">拖入或按 {shortcut} 替换</span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
