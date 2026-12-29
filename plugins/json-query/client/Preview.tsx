import { useEffect, useRef, useState, useMemo } from 'devkit:react';
import { TaskSurface, Sample } from '../../../tool-ui/TaskSurface';
import { Expressions, Search } from './Details';

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return '数组';
  return { string: '字符串', number: '数字', boolean: '布尔值', object: '对象' }[typeof value];
}

function Result({ result, exportsFor, locate }) {
  const [raw, showRaw] = useState(false);
  const [selected, select] = useState(null);
  const [line, highlight] = useState(0);
  const preview = useRef(null);
  const resultsPane = useRef(null);
  useEffect(() => {
    const pane = resultsPane.current;
    if (selected === null || !pane || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const row = pane.querySelector('tr[data-active]');
      if (!row) return;
      const area = pane.getBoundingClientRect();
      const item = row.getBoundingClientRect();
      const header = pane.querySelector('thead')?.offsetHeight ?? 0;
      if (item.bottom > area.bottom) pane.scrollTop += item.bottom - area.bottom;
      else if (item.top < area.top + header) pane.scrollTop -= area.top + header - item.top;
    });
    observer.observe(pane);
    return () => observer.disconnect();
  }, [raw, result, selected]);
  const data = useMemo(() => JSON.parse(result.export), [result.export]);
  const list = Array.isArray(data) ? data : [data];
  const shortened = result.preview !== result.export;
  const single = list.length === 1;
  const from = result.origins?.[0];
  function link(i) {
    const position = result.origins?.[i];
    select(i);
    if (position?.line) locate(position.line);
  }
  const text =
    list.length > 20
      ? '预览前 20 项／5000 字符，导出全部 ' + list.length + ' 项'
      : shortened
        ? '预览前 5000 字符，导出全部'
        : '';
  const display = single ? JSON.stringify(list[0]) : '';
  const lines = result.preview.split('\n');
  return (
    <section className="dk-card jq-result">
      <header className="dk-bar dk-head">
        <h2>{Array.isArray(data) ? '匹配 ' + list.length + ' 项' : '返回单值'}</h2>
        {list.length > 1 && (
          <span className="dk-tag">
            {list.slice(0, 20).every((x) => typeOf(x) === typeOf(list[0]))
              ? typeOf(list[0]) + '数组'
              : '多种类型'}
          </span>
        )}
        <div className="dk-bar dk-end" role="group" aria-label="查看查询结果">
          <button type="button" className="dk-button" aria-pressed={!raw} onClick={() => showRaw(false)}>
            结构
          </button>
          <button type="button" className="dk-button" aria-pressed={raw} onClick={() => showRaw(true)}>
            源码
          </button>
        </div>
      </header>
      {!raw && single && (
        <section className="jq-value">
          <div className="dk-bar">
            <span className="dk-tag dk-good">{typeOf(list[0])}</span>
            {from && <code className="dk-end">{from.path}</code>}
          </div>
          {from?.line ? (
            <button type="button" className="jq-hit" onClick={() => link(0)}>
              {display.slice(0, 100)}
              {display.length > 100 ? '…' : ''}
            </button>
          ) : (
            <code>
              {display.slice(0, 100)}
              {display.length > 100 ? '…' : ''}
            </code>
          )}
          <div className="dk-bar">
            {from?.detail && <code>{from.detail}</code>}
            {from?.line && (
              <button type="button" className="dk-button dk-end" onClick={() => link(0)}>
                定位原文第 {from.line} 行
              </button>
            )}
          </div>
        </section>
      )}
      {!raw && list.length > 1 && (
        <div className="dk-pane" ref={resultsPane}>
          <table className="dk-table">
            <thead>
              <tr>
                <th scope="col">序号</th>
                <th scope="col">来源路径</th>
                {from?.detail && <th scope="col">命中条件</th>}
                <th scope="col">返回值</th>
              </tr>
            </thead>
            <tbody>
              {list.slice(0, 20).map((v, i) => {
                const origin = result.origins?.[i];
                const value = JSON.stringify(v);
                const cell = value.length > 160 ? value.slice(0, 160) + '…' : value;
                return (
                  <tr key={i} data-active={(selected ?? 0) === i || undefined}>
                    <td>{i + 1}</td>
                    <td>
                      {origin?.line ? (
                        <button type="button" className="dk-button dk-mono" onClick={() => link(i)}>
                          {origin.path}
                        </button>
                      ) : (
                        '计算结果 · 无法唯一定位原文'
                      )}
                    </td>
                    {from?.detail && (
                      <td>
                        <code>{origin?.detail}</code>
                      </td>
                    )}
                    <td>
                      {origin?.line ? (
                        <button type="button" className="dk-button dk-mono" onClick={() => link(i)}>
                          {cell}
                        </button>
                      ) : (
                        <code>{cell}</code>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {(raw || list.length <= 1) && (
        <>
          <div className="dk-bar dk-line">
            <h3>{shortened ? 'JSON 预览' : '完整 JSON'}</h3>
            {Array.isArray(data) && <span className="dk-tag">数组 · {list.length} 项</span>}
            <div className="dk-end">
              <Search
                text={result.preview}
                label="查找结果"
                locate={(at) => {
                  highlight(at);
                  preview.current?.children[at - 1]?.scrollIntoView({ block: 'nearest' });
                }}
              />
            </div>
          </div>
          <pre className="jq-code" tabIndex={0} aria-label="JSON 结果源码" ref={preview}>
            {lines.map((v, i) => (
              <span key={i} data-line={i + 1} data-active={line === i + 1 || undefined}>
                {v + (i === lines.length - 1 ? '' : '\n')}
              </span>
            ))}
          </pre>
        </>
      )}
      <footer className="dk-foot dk-bar">
        {shortened && <span>{text}</span>}
        <div className="dk-end dk-bar">{exportsFor()}</div>
      </footer>
    </section>
  );
}

export function Preview(props) {
  const {
    actions: { status, execute, headingActions, error, receipt },
    edit,
    o,
    d,
    busy,
    option,
    source,
    result,
    task,
    locate,
  } = props;
  return (
    <TaskSurface
      className="jq"
      actions={
        <>
          <label className="dk-grow dk-bar">
            <strong>JMESPath</strong>
            <input
              type="text"
              className="dk-grow dk-mono"
              spellCheck={false}
              aria-label={d.fields[0].label}
              value={o.expression}
              disabled={busy}
              onChange={(e) => option('expression', e.target.value)}
            />
          </label>
          <Expressions {...props} />
          {headingActions}
          {execute}
        </>
      }
    >
      {error}
      <div className={result ? 'dk-split' : 'dk-stack'}>
        {source({
          title: 'JSON 原文',
          rows: 27,
          tools: (
            <Sample label="载入示例数据" busy={busy} onClick={() => edit({ input: d.sample, fileName: '' }, 0)} />
          ),
          hint: status,
          footer: task.input && (
            <div className="jq-find dk-bar dk-foot">
              <Search text={task.input} locate={locate} label="查找原文" />
              <small>{task.input.split('\n').length} 行</small>
            </div>
          ),
        })}
        {result && <Result {...props} />}
      </div>
      {receipt}
    </TaskSurface>
  );
}
