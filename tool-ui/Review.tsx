import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'devkit:react';
import { saveText, readText } from 'devkit:files';
import { copyText } from 'devkit:motion-primitives';
import { TaskStatus, Sample, Execute, Pick, FileName, goTo } from './TaskSurface';

// Only the visible line numbers are painted, even for multi-megabyte imports.
// Keep a native textarea for IME, selection, undo, horizontal scrolling and paste.
function Editor({ label, value, change, busy, area, rows, extraLine, placeholder, selection, back }) {
  const [scroll, setScroll] = useState(0);
  const lines = useMemo(() => 1 + (value.match(/\n/g)?.length ?? 0), [value]);
  const offset = Math.floor(scroll / 24);
  const numbers = Array.from(
    { length: Math.min(32, Math.max(0, lines - offset)) },
    (_, i) => i + 1 + offset,
  ).join('\n');
  return (
    <div className="dk-code">
      <div
        className="dk-gutter"
        style={{ minWidth: Math.max(5, String(lines).length + 2) + 'ch' }}
        aria-hidden="true"
      >
        <div style={{ top: 10 + offset * 24 - scroll }}>{numbers}</div>
      </div>
      {selection?.line > 0 && (
        <span
          aria-hidden="true"
          className="dk-highlight"
          style={{ top: 10 + (selection.line - 1) * 24 - scroll }}
        />
      )}
      <textarea
        ref={area}
        aria-label={label}
        spellCheck={false}
        readOnly={busy}
        wrap="off"
        rows={Math.min(rows, value ? lines + Number(extraLine) : 4)}
        placeholder={placeholder}
        onScroll={(e) => setScroll(e.currentTarget.scrollTop)}
        value={value}
        onChange={(e) => change(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && selection && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.stopPropagation();
            back();
          }
        }}
      />
    </div>
  );
}

function selectSource(el, line, column, length) {
  if (!el) return;
  const value = el.value;
  let start = 0;
  for (let i = 1; i < line; i++) {
    start = value.indexOf('\n', start) + 1;
    if (!start) return;
  }
  let end = value.indexOf('\n', start);
  if (end < 0) end = value.length;
  if (column) start = Math.min(end, start + column - 1);
  if (length) end = Math.min(end, start + length);
  goTo(el, 'center');
  el.setSelectionRange(start, end);
  const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
  const target = Math.max(0, (line - 3) * lineHeight);
  el.scrollTop = target;
  if (!column) el.scrollLeft = 0;
  // A shorter window may push the selected line outside a previously fitting
  // textarea. Keep it visible without changing the caret or manual scrolling.
  if (typeof ResizeObserver === 'undefined') return;
  let height = el.clientHeight;
  let width = el.clientWidth;
  const observer = new ResizeObserver(() => {
    const next = el.clientHeight;
    const resized = next !== height || width !== el.clientWidth;
    if (resized && next && document.activeElement === el && el.selectionStart === start) {
      const bottom = 10 + line * lineHeight - el.scrollTop;
      if (bottom > 0 && bottom <= height + 1) {
        if (bottom > next) el.scrollTop = target;
        el.scrollIntoView({ block: 'center', inline: 'nearest' });
      }
    }
    height = next;
    width = el.clientWidth;
  });
  observer.observe(el);
  return () => observer.disconnect();
}

export function createReview(meta, View) {
  const d = meta.desktop[0];
  return function Workbench({ task, onEdit, onRun, onCancel, onNotice, headingActions, relatedWorkspaces }) {
    const o = { ...d.defaults, ...task.options },
      busy = task.status === 'running';
    const [pending, setPending] = useState(''),
      [saved, setSaved] = useState(''),
      [secondName, setSecondName] = useState('');
    const first = useRef(null),
      other = useRef(null),
      stamps = useRef([0, 0]),
      reading = useRef(['', '']),
      draft = useRef(null);
    const [selection, setSelection] = useState(null);
    const origin = useRef(null),
      version = useRef(0);
    draft.current = { input: task.input, options: o, fileName: task.fileName };
    const result = useMemo(() => {
      if (task.status !== 'success') return;
      try {
        return JSON.parse(task.output);
      } catch {
        return;
      }
    }, [task.status, task.output]);
    useEffect(
      () => () => {
        stamps.current[0]++;
        stamps.current[1]++;
        version.current++;
      },
      [task.id],
    );
    useEffect(() => {
      setSelection(null);
      setSaved('');
      version.current++;
    }, [result]);
    useEffect(() => {
      if (selection)
        return selectSource(
          (selection.second ? other : first).current,
          selection.line,
          selection.column,
          selection.length,
        );
    }, [selection]);
    // A compact result may have placed its editor in another card. When an
    // edit invalidates that result, keep typing at the original caret.
    const caret = useRef(null);
    useLayoutEffect(() => {
      if (!caret.current) return;
      const { field, previous, start, end, top, left } = caret.current;
      caret.current = null;
      const input = field.current;
      if (!input || input === previous) return;
      goTo(input, 'nearest');
      input.setSelectionRange(start, end);
      input.scrollTop = top;
      input.scrollLeft = left;
    }, [task.input, o.target, result]);
    function replaceText(second, text) {
      const field = second ? other : first;
      const el = field.current;
      if (result && el && document.activeElement === el)
        caret.current = {
          field,
          previous: el,
          start: el.selectionStart,
          end: el.selectionEnd,
          top: el.scrollTop,
          left: el.scrollLeft,
        };
      if (second) option('target', text);
      else edit({ input: text, fileName: '' }, 0);
    }
    function updatePending() {
      const names = reading.current.filter(Boolean);
      setPending(names.length ? '正在读取 ' + names.join('、') : '');
    }
    function edit(v, side = -1) {
      if (busy) return;
      for (const i of [0, 1])
        if (side === -1 || side === i) {
          stamps.current[i]++;
          reading.current[i] = '';
        }
      if (side < 0 || side === 1) setSecondName('');
      updatePending();
      draft.current = { ...draft.current, ...v };
      onEdit({ ...draft.current, status: 'idle', output: '', error: '' });
    }
    function option(key, value) {
      edit({ options: { ...draft.current.options, [key]: value } }, key === 'target' ? 1 : 2);
    }
    async function load(file, second) {
      if (!file || busy) return;
      const side = second ? 1 : 0,
        stamp = ++stamps.current[side];
      reading.current[side] = file.name;
      updatePending();
      try {
        const { text } = await readText(file);
        if (stamps.current[side] !== stamp) return;
        if (second) {
          option('target', text);
          setSecondName(file.name);
        } else edit({ input: text, fileName: file.name }, 0);
      } catch (e) {
        if (stamps.current[side] === stamp) onNotice(String(e), 'error');
      } finally {
        if (stamps.current[side] === stamp) {
          reading.current[side] = '';
          updatePending();
        }
      }
    }
    function locate(line = 1, second = false, column, length, onReturn) {
      origin.current = document.activeElement;
      setSelection({ line, second, column, length, onReturn });
    }
    function back() {
      const el = origin.current;
      const before = document.activeElement;
      selection?.onReturn?.();
      setSelection(null);
      requestAnimationFrame(() => {
        if (!el?.isConnected || el.closest('[hidden],[inert]')) return;
        if (document.activeElement === document.body || document.activeElement === before) goTo(el);
      });
    }
    function pick(second = false, text = '导入', accept) {
      return (
        <Pick
          label={'导入' + (second ? d.analysis.second : d.input)}
          busy={busy}
          accept={accept}
          onPick={(file) => load(file, second)}
        >
          {text}
        </Pick>
      );
    }
    function source({
      second = false,
      title,
      rows = 23,
      extraLine = false,
      collapsed = false,
      showPick = true,
      placeholder = '在此粘贴，或拖入文件',
      tools,
      hint,
      under,
      footer,
    } = {}) {
      const label = second ? d.analysis.second : d.input;
      const value = second ? (o.target ?? '') : task.input;
      const selected = selection?.second === second ? selection : null;
      const active = !collapsed || !!selected;
      return (
        <section
          key={label}
          className="dk-source dk-card"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void load(e.dataTransfer.files[0], second);
          }}
        >
          <div className={'dk-bar ' + (active ? 'dk-head' : 'dk-line')}>
            <h2>{title ?? label}</h2>
            <FileName name={second ? secondName : task.fileName} />
            {hint}
            <span className="dk-end" />
            {tools}
            {collapsed && (
              <button
                type="button"
                className="dk-button dk-show"
                aria-expanded={active}
                onClick={() => (selected ? back() : locate(1, second))}
              >
                {selected ? '收起原文' : '编辑原文'}
              </button>
            )}
            {selected && (
              <button type="button" className="secondary-button" onClick={back}>
                返回当前结果
              </button>
            )}
            {showPick && pick(second)}
          </div>
          <div hidden={!active}>
            <Editor
              {...{
                value,
                label,
                placeholder,
                busy,
                rows,
                extraLine,
                back,
                selection: selected,
                area: second ? other : first,
              }}
              change={(text) => replaceText(second, text)}
            />
          </div>
          {!active && under}
          {footer}
        </section>
      );
    }
    async function save(content, name) {
      const serial = ++version.current;
      try {
        const path = await saveText(typeof content === 'function' ? content() : content, name, onNotice);
        if (serial === version.current) {
          setSaved(path);
          return path && path !== '已取消保存' ? path : undefined;
        }
      } catch (e) {
        onNotice('另存失败，可重试。' + String(e), 'error');
      }
    }
    async function copy(content) {
      try {
        await copyText(typeof content === 'function' ? content() : content);
        onNotice('已复制', 'success');
      } catch {
        onNotice('无法复制，可另存结果', 'error');
      }
    }
    const ext = result?.extension ?? 'json',
      output = () => result.export ?? JSON.stringify(result, null, 2);
    function exportsFor(scope = '') {
      if (!result || result.noSave) return null;
      return (
        <>
          {scope && <small>{scope}</small>}
          <button type="button" className="dk-button" onClick={() => copy(output)}>
            复制完整结果
          </button>
          <button type="button" className="secondary-button" onClick={() => save(output, meta.id + '.' + ext)}>
            另存完整结果 .{ext}
          </button>
        </>
      );
    }
    const executeAs = (label) => <Execute {...{ onRun, onCancel, busy, pending }}>{label}</Execute>;
    const actions = {
      sample: (
        <Sample busy={busy} onClick={() => edit({ input: d.sample, options: { ...d.defaults }, fileName: '' })} />
      ),
      execute: executeAs(d.action),
      executeAs,
      status: (
        <TaskStatus status={task.status}>
          {pending ||
            (busy ? '正在本机处理' : task.status === 'error' ? '处理失败' : (result?.summary ?? '仅在本机处理'))}
        </TaskStatus>
      ),
      error: task.status === 'error' && (
        <div role="alert" className="dk-notice dk-bad">
          {task.error}
        </div>
      ),
      receipt: saved && (
        <div className="dk-notice dk-muted" role="status">
          {saved}
        </div>
      ),
      headingActions,
    };
    return (
      <View
        {...{
          task,
          o,
          d,
          busy,
          actions,
          source,
          pick,
          load,
          relatedWorkspaces,
          result,
          edit,
          option,
          save,
          copy,
          locate,
          exportsFor,
          onNotice,
        }}
      />
    );
  };
}
