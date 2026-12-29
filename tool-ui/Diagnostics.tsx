import { useLayoutEffect, useRef, useState } from 'devkit:react';
import { TaskSurface, goTo, useNarrow, tableHeader, useList } from './TaskSurface';

// Keep both editors mounted when a narrow window switches documents. File
// reads, selections, scroll offsets and typed text belong to their own side.
export function DiagnosticDesk({ workbench: w, documents, className, commands, items, children, focusDocument = false }) {
  const root = useRef(null);
  const narrow = useNarrow(root, 920);
  const [active, select] = useState(0);
  const {
    result,
    actions: { sample, status, headingActions, execute, error, receipt },
  } = w;
  const issues = !!items.length;
  useLayoutEffect(() => {
    if (!focusDocument || !result || !items.length) return;
    const index = items[0].second ? 1 : 0;
    select(index);
    const frame = requestAnimationFrame(() => goTo(root.current?.querySelectorAll('.dk-source textarea')[index]));
    return () => cancelAnimationFrame(frame);
  }, [focusDocument, result]);
  function jump(second, line, column, length) {
    if (!line) return;
    select(second ? 1 : 0);
    w.locate(line, second, column, length);
  }
  function clear() {
    w.option('target', '');
    requestAnimationFrame(() => goTo(root.current?.querySelectorAll('.dk-source textarea')[1]));
  }
  const actions =
    typeof commands === 'function' ? (
      commands(w.actions)
    ) : (
      <>
        {commands}
        {execute}
        <div className="dk-bar dk-end">
          {sample}
          {status}
          {headingActions}
        </div>
      </>
    );
  return (
    <TaskSurface
      root={root}
      className={'dk-diagnostics ' + className + (issues ? ' dk-has-problems' : '')}
      actions={actions}
    >
      {error}
      <div className={result ? 'dk-split dk-review' : 'dk-editing'}>
        <div className={'dk-docs ' + (!result && !narrow ? 'dk-split' : 'dk-stack')}>
          {narrow && (
            <div className="dk-bar" role="group" aria-label="选择文档">
              {documents.map(({ name }, i) => (
                <button
                  key={name}
                  className="dk-button"
                  type="button"
                  aria-pressed={i === active}
                  onClick={() => select(i)}
                >
                  {name} · {items.filter((r) => Number(r.second) === i).length}
                </button>
              ))}
            </div>
          )}
          {documents.map(({ name, title, btn, accept, removable, placeholder }, i) => (
            <div key={name} hidden={narrow && active !== i}>
              {w.source({
                title,
                placeholder,
                second: !!i,
                showPick: false,
                rows: 23,
                tools: (
                  <>
                    {removable && w.o.target && (
                      <button type="button" className="dk-button" disabled={w.busy} onClick={clear}>
                        移除 SDL
                      </button>
                    )}
                    {w.pick(!!i, btn ?? '导入 ' + name, accept)}
                  </>
                ),
              })}
            </div>
          ))}
        </div>
        {result && children({ jump, narrow })}
      </div>
      {receipt}
    </TaskSurface>
  );
}

// Each issue owns its source position. The selected issue alone supplies the
// expanded definition and engine message below the bounded list.
export function Problems({ title, items, jump, summary, details, footer, filterable = false }) {
  const [query, search] = useState(''),
    [current, select] = useState(null);
  const filtered = query.trim()
    ? items.filter((item) => item.search.toLowerCase().includes(query.trim().toLowerCase()))
    : items;
  const list = useList(filtered, 30);
  const page = useRef(list.page);
  useLayoutEffect(() => {
    if (page.current !== list.page) {
      page.current = list.page;
      list.pane.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [list.page]);
  const active = list.visible.find((r) => r.id === current) ?? list.visible[0];
  const field = useRef(null);
  function filter(text) {
    search(text);
    select(null);
    list.change(0);
  }
  return (
    <section className="dk-card dk-diagnoses">
      <div className="dk-bar dk-head">
        <h2>{title}</h2>
        <span className="dk-tag dk-bad">{filtered.length}{query && ' / ' + items.length} 项</span>
        {filterable && items.length > 1 && (
          <input
            type="search"
            className="dk-end"
            ref={field}
            aria-label="筛选诊断"
            placeholder="筛选诊断"
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
        )}
      </div>
      {filtered.length === 0 ? (
        <div className="dk-bar dk-line">
          没有匹配的诊断
          <button
            type="button"
            className="dk-button"
            onClick={() => {
              filter('');
              field.current.focus();
            }}
          >
            清除筛选
          </button>
        </div>
      ) : (
        <>
          <div className="dk-pane" ref={list.pane}>
            <table className="dk-table">
              <thead>
                <tr>
                  <th style={tableHeader} scope="col">
                    诊断
                  </th>
                  <th style={tableHeader} scope="col">
                    原文位置
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.visible.map((item) => (
                  <tr key={item.id} data-active={item === active || undefined}>
                    <td>
                      <button
                        type="button"
                        className="dk-button dk-problem"
                        aria-pressed={item === active}
                        onClick={() => select(item.id)}
                      >
                        {summary(item)}
                      </button>
                    </td>
                    <td>
                      {item.line > 0 ? (
                        <button
                          type="button"
                          className="dk-button dk-at"
                          onClick={() => {
                            select(item.id);
                            jump(item.second, item.line, item.column, item.length);
                          }}
                        >
                          <span>第 {item.line} 行</span>
                          {item.column > 0 && <span>第 {item.column} 列</span>}
                        </button>
                      ) : (
                        <small>引擎未提供行号，请按字段或路径查找原文。</small>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length > 30 && (
            <div className="dk-bar dk-foot">
              <span>
                {filtered.length} 条 · 第 {list.page + 1}/{Math.ceil(filtered.length / 30)} 页
              </span>
              <span className="dk-end" />
              {list.pager}
            </div>
          )}
          {active && (
            <div className="dk-detail dk-foot" key={active.id}>
              {details(active)}
            </div>
          )}
        </>
      )}
      {footer}
    </section>
  );
}
