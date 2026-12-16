import { useEffect, useRef, useState } from 'devkit:react';
import { MotionButton } from 'devkit:Motion';
import { FileImage, FlaskConical, Upload, X } from 'devkit:icons';
import { modShortcut } from 'devkit:platform-keys';
import SegmentedControl from 'devkit:SegmentedControl';
import meta from '../plugin.json';
import { drawSample, formats, validateFile, validateSize } from '../image';
import { Region } from './Region';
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

export function Workbench({ task, onEdit, onRun, onCancel, onNotice }) {
  const root = useRef(null),
    picker = useRef(null);
  const slot = useRef({ sequence: 0 }).current;
  const [dragging, drag] = useState(false),
    [advanced, expand] = useState(false);
  const [problem, warn] = useState(''),
    [pending, setPending] = useState(null);
  const [mark, highlight] = useState(null);
  const busy = task.status === 'running';
  const { file, report } = slot;
  const options = { ...form.defaults, ...task.options };
  const status = task.status;
  useEffect(() => {
    slots.set(task.id, slot);
    return () => {
      slots.delete(task.id);
      slot.sequence++;
    };
  }, [task.id]);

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
      setPending(() => action);
    } else action();
  }
  function replace(next, sample = false) {
    ++slot.sequence;
    slot.generation = slot.sequence;
    Object.assign(slot, { file: next, report: null, dirty: false, sample, auto: !!next && !sample });
    expand(false);
    change(sample ? form.defaults : { region: '' });
    root.current.scrollTop = 0;
  }
  async function importFiles(files) {
    if (pending) return;
    if (busy) return warn('正在识别，请先停止或等待识别完成。');
    const seq = ++slot.sequence;
    if (files.length !== 1) return warn('一次只能识别一张图片，请重新选择。');
    const next = files[0];
    try {
      validateFile(next);
      const bitmap = await createImageBitmap(next).catch(() => {
        throw Error('无法打开这张图片，请检查文件后重试。');
      });
      try {
        validateSize(bitmap);
      } finally {
        bitmap.close();
      }
      if (seq === slot.sequence && slots.get(task.id) === slot) protect(() => replace(next));
    } catch (error) {
      if (seq === slot.sequence) warn(error.message);
    }
  }
  useEffect(() => {
    function paste(event) {
      const node = root.current;
      if (!node?.getClientRects().length || node.closest('[hidden],[inert]') || event.defaultPrevented)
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
  const select = (
    <button
      className={file ? 'secondary-button' : 'run-button'}
      disabled={busy}
      onClick={() => picker.current.click()}
    >
      <Upload size={16} />
      {file ? '更换图片' : '选择图片'}
    </button>
  );
  const feedback = problem || (status === 'error' ? task.error : '');
  const message = busy
    ? '正在本机识别…'
    : status === 'cancelled'
      ? '已停止，可重新识别'
      : status === 'success' && report
        ? report.summary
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
      {pending && (
        <div className="ocr-confirm" role="alert">
          <strong>继续操作会覆盖已校对的文字。</strong>
          <button className="secondary-button" autoFocus onClick={() => setPending(null)}>
            保留校对
          </button>
          <button
            className="secondary-button"
            onClick={() => {
              setPending(null);
              pending();
            }}
          >
            确认替换
          </button>
        </div>
      )}
      {feedback && (
        <div role="alert" className="ocr-warning">
          {feedback}
        </div>
      )}
      <div inert={!!pending}>
        {!file ? (
          <div className="ocr-empty">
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
              {select}
              <span className="editor-footer">
                <button disabled={busy} onClick={() => replace(sampleImage(), true)}>
                  <FlaskConical size={15} />
                  示例
                </button>
              </span>
            </div>
            <small>导入后自动识别中英文，图片只在本机处理</small>
          </div>
        ) : (
          <>
            <div className="ocr-bar">
              <SegmentedControl
                label="识别语言"
                disabled={busy}
                options={languages}
                value={options.language}
                onChange={(language) => change({ language })}
              />
              <button className="ocr-link" aria-expanded={advanced} onClick={() => expand(!advanced)}>
                高级设置 {advanced ? '−' : '+'}
              </button>
              <MotionButton
                key={busy ? 'stop' : 'run'}
                className="run-button"
                onClick={busy ? onCancel : () => protect(run)}
              >
                {busy ? '停止' : options.region ? '识别选区' : report ? '重新识别' : form.action}
              </MotionButton>
            </div>
            {advanced && (
              <div className="ocr-advanced">
                {form.fields.slice(1).map(({ key, label, entries }) => {
                  const props = {
                    disabled: busy,
                    value: options[key],
                    'aria-label': label,
                    onChange: (e) => change({ [key]: e.target.value }),
                  };
                  return (
                    <label key={key}>
                      {label}
                      {entries ? (
                        <select {...props}>
                          {entries.map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input {...props} placeholder="例如 20,30,400,180" />
                      )}
                    </label>
                  );
                })}
              </div>
            )}
            <div className="devkit-bento ocr-panes">
              <div className="ocr-source">
                <div className="ocr-heading">
                  <strong>
                    <FileImage size={17} />
                    原图
                  </strong>
                  {select}
                  <button
                    className="ocr-link"
                    aria-label="移除图片"
                    title="移除图片"
                    disabled={busy}
                    onClick={() => protect(() => replace(null))}
                  >
                    <X size={16} />
                  </button>
                </div>
                <Region {...{ slot, busy, change, mark }} o={options} />
                <div className="ocr-foot">拖入新图或 {shortcut}</div>
              </div>
              <div className="ocr-result">
                <Preview key={slot.generation} {...{ report, slot, busy, onNotice, mark, highlight }} />
                <div className={'ocr-foot status-' + status} role="status">
                  {message}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
