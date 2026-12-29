import { useEffect, useId, useRef, useState } from 'devkit:react';
import { MotionButton } from 'devkit:Motion';
import { FlaskConical, Upload } from 'devkit:icons';

// Keep the actions outside the scroll pane. A wrapping toolbar must not cover
// a control that has just been focused by a "go to source" operation.
export function TaskSurface({ actions, children, onPaste, root, className = '' }) {
  const content = useRef(null);
  const last = useRef('');
  useEffect(() => {
    // Long inputs and result tables scroll independently from the commands.
    // Reveal only a new error or save receipt, without stealing editor focus.
    const pane = content.current;
    const notice = pane?.querySelector('.dk-notice[role=alert], .dk-notice[role=status]');
    const key = notice ? notice.getAttribute('role') + notice.textContent : '';
    if (notice && last.current !== key) notice.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    last.current = key;
  });
  return (
    <section className={'dk-surface ' + className} onPaste={onPaste} ref={root}>
      <div className="dk-command dk-bar" role="group" aria-label="处理操作与状态">
        {actions}
      </div>
      <div className="dk-content" ref={content}>{children}</div>
    </section>
  );
}

export function TaskStatus({ status, children }) {
  return (
    <span className={'dk-status status-' + status} role="status">
      {children}
    </span>
  );
}

export function Sample({ busy, onClick, label = '示例' }) {
  return (
    <div className="editor-footer dk-sample">
      <button type="button" className="dk-button" disabled={busy} onClick={onClick}>
        <FlaskConical size={15} aria-hidden="true" />
        {label}
      </button>
    </div>
  );
}

export function Execute({ onRun, onCancel, busy, pending, children }) {
  return (
    <MotionButton className="run-button" disabled={!!pending && !busy} onClick={busy ? onCancel : onRun}>
      {busy ? '停止' : children}
    </MotionButton>
  );
}

export function Pick({ label, onPick, busy, accept, multiple = false, children, inputRef }) {
  return (
    <label className="dk-pick">
      <Upload size={15} aria-hidden="true" />
      {children}
      <input
        className="dk-picker"
        type="file"
        aria-label={label}
        disabled={busy}
        multiple={multiple}
        accept={accept}
        ref={inputRef}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (files.length) onPick(multiple ? files : files[0]);
        }}
      />
    </label>
  );
}

export function FileName({ name }) {
  if (!name) return null;
  const chars = Array.from(String(name));
  return (
    <span className="dk-name" title={name}>
      <bdi>{chars.slice(0, -12).join('')}</bdi>
      <bdi>{chars.slice(-12).join('')}</bdi>
    </span>
  );
}

export function Pager({ page, size, count, change, label = '结果' }) {
  const last = Math.ceil(count / size) - 1;
  if (last < 1) return null;
  const value = Math.min(page, last);
  return (
    <nav className="dk-pager dk-bar" aria-label={label + '分页'}>
      <span>
        第 {value * size + 1}–{Math.min((value + 1) * size, count)} 项
      </span>
      <button type="button" disabled={value <= 0} className="dk-button" onClick={() => change(value - 1)}>
        上一页
      </button>
      <select aria-label={label + '页码'} value={value} onChange={(event) => change(Number(event.target.value))}>
        {Array.from({ length: last + 1 }, (_, i) => (
          <option key={i} value={i}>
            第 {i + 1} 页
          </option>
        ))}
      </select>
      <span>/ {last + 1} 页</span>
      <button type="button" disabled={value >= last} className="dk-button" onClick={() => change(value + 1)}>
        下一页
      </button>
    </nav>
  );
}

export function goTo(element, block = 'nearest') {
  if (!element) return;
  element.focus({ preventScroll: true });
  element.scrollIntoView({ block, inline: 'nearest' });
}

export function useNarrow(root, threshold = 840) {
  const [narrow, set] = useState(false);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    function update(width) {
      if (width > 0) set(width <= threshold);
    }
    update(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => update(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, [root, threshold]);
  return narrow;
}

export function Find({ value, onChange, label = '筛选预览', placeholder = label }) {
  return (
    <div className="dk-bar">
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button type="button" className="dk-button" onClick={() => onChange('')}>
          清除筛选
        </button>
      )}
    </div>
  );
}

export function useList(rows, size = 30) {
  const [position, set] = useState(0);
  const page = Math.min(position, Math.max(0, Math.ceil(rows.length / size) - 1));
  const start = page * size;
  const pane = useRef(null);
  function change(value) {
    set(value);
    if (pane.current) pane.current.scrollTop = 0;
  }
  const pager = <Pager page={page} size={size} count={rows.length} change={change} />;
  return { change, page, start, pager, visible: rows.slice(start, start + size), pane };
}

export function Rows({ text, active, className = '', label = '源码' }) {
  return (
    <div className={'dk-rows ' + className} tabIndex={0} role="region" aria-label={label}>
      {text.split(/\r?\n/).map((line, i) => (
        <code data-active={active === i + 1 || undefined} key={i}>
          {line || ' '}
        </code>
      ))}
    </div>
  );
}

export function Hint({ children }) {
  const id = useId();
  return (
    <details className="dk-help">
      <summary aria-controls={id}>使用提示</summary>
      <div id={id} className="dk-muted">
        {children}
      </div>
    </details>
  );
}

// Used by the mock-data plugin's independent preview.
export const tableHeader = {
  position: 'sticky',
  top: 0,
  background: 'var(--soft)',
  color: 'var(--text)',
  padding: '8px 10px',
  borderBottom: '1px solid var(--line)',
  zIndex: 1,
};
