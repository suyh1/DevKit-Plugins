import { useRef, useState } from 'devkit:react';

export function Expressions({ task, o, option, busy }) {
  const menu = useRef(null);
  const base = /^\s*\{/.test(task.input) && /"items"\s*:\s*\[/.test(task.input) ? 'items' : '';
  return (
    <details
      className="jq-examples"
      ref={menu}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && menu.current.open) {
          e.preventDefault();
          e.stopPropagation();
          menu.current.open = false;
          menu.current.querySelector('summary').focus();
        }
      }}
    >
      <summary>常用表达式</summary>
      <div className="dk-bar">
        <small>只替换表达式，保留当前 JSON</small>
        {[
          ['按价格筛选', base + '[?price > `20`]'],
          ['只取编号', base + '[].id'],
          ['按价格排序', 'sort_by(' + (base || '@') + ', &price)'],
          ['价格大于 100 的编号', base + '[?price > `100`].id'],
        ].map(([name, expression]) => (
          <button
            key={name}
            type="button"
            className="dk-button"
            disabled={busy}
            aria-pressed={o.expression === expression}
            onClick={() => {
              option('expression', expression);
              menu.current.open = false;
              menu.current.querySelector('summary').focus();
            }}
          >
            {name} <code>{expression}</code>
          </button>
        ))}
      </div>
    </details>
  );
}

export function Search({ text, locate, label }) {
  const [term, set] = useState('');
  const [from, next] = useState(0);
  const [missing, warn] = useState(false);
  function find() {
    if (!term) return;
    let start = text.indexOf(term, from);
    if (start < 0) start = text.indexOf(term);
    warn(start < 0);
    if (start < 0) return;
    const prefix = text.slice(0, start);
    const line = (prefix.match(/\n/g)?.length ?? 0) + 1;
    locate(line, false, start - prefix.lastIndexOf('\n'), term.length);
    next(start + term.length);
  }
  return (
    <div className="dk-bar">
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={term}
        onChange={(e) => {
          set(e.target.value);
          next(0);
          warn(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            find();
          }
        }}
      />
      {term && (
        <button type="button" className="dk-button" onClick={find}>
          下一处
        </button>
      )}
      {missing && <small role="status">未找到</small>}
    </div>
  );
}
