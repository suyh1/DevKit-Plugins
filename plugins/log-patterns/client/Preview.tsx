import { useEffect, useMemo, useState, useRef } from 'devkit:react';
import { TaskSurface, useList, Find, goTo, useNarrow } from '../../../tool-ui/TaskSurface';
import { Pattern, tone, delta } from './Details';

function Patterns({ result, query, locate, exportsFor }) {
  const [change, setChange] = useState('');
  const [selected, select] = useState(null);
  const scope = useRef(null),
    evidence = useRef(null),
    trigger = useRef(null);
  const narrow = useNarrow(scope, 980);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return result.rows.filter(
      (row) => (!change || row[0] === change) && (!q || row[4].toLowerCase().includes(q)),
    );
  }, [query, change, result]);
  const list = useList(rows);
  const active = list.visible.find((row) => row === selected) ?? list.visible[0];
  const choose = (row, el) => {
    select(row);
    trigger.current = el;
    if (narrow) requestAnimationFrame(() => goTo(evidence.current, 'start'));
  };
  return (
    <section className="dk-stack" ref={scope}>
      <header className="dk-bar">
        <div className="dk-bar" role="group" aria-label="按变化筛选">
          {['', '新增', '增加', '减少', '消失', '不变'].map((category) => (
            <button
              type="button"
              key={category}
              className="dk-button"
              aria-pressed={category === change}
              onClick={() => {
                setChange(category);
                list.change(0);
              }}
            >
              {category || '全部'} {category ? result.counts[category] : result.rows.length}
            </button>
          ))}
        </div>
        <div className="dk-bar dk-end">{exportsFor('全部 ' + result.rows.length + ' 种模式')}</div>
      </header>
      {!rows.length ? (
        <p role="status" className="dk-pad dk-card">
          {!result.rows.length ? '两份日志中未发现可比较的错误。' : '当前条件没有匹配的错误模式。'}
        </p>
      ) : result.rows.length <= 2 ? (
        <div className={rows.length === 1 ? 'dk-stack' : 'dk-split'}>
          {rows.map((row) => (
            <Pattern key={row[4]} {...{ row, locate }} />
          ))}
        </div>
      ) : (
        <div className="dk-split lp-content">
          <section className="dk-card">
            <header className="dk-head dk-bar">
              <h2>错误模式</h2>
              <small>匹配 {rows.length} 种</small>
            </header>
            <div className="dk-pane" ref={list.pane}>
              <table className="dk-table">
                <thead>
                  <tr>
                    <th scope="col">归一化模式</th>
                    <th scope="col" className="dk-number">
                      发布前
                    </th>
                    <th scope="col" className="dk-number">
                      发布后
                    </th>
                    <th scope="col" className="dk-number">
                      差值
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.visible.map((row) => (
                    <tr key={row[4]} data-active={row === active || undefined}>
                      <td>
                        <button
                          type="button"
                          className="dk-button"
                          aria-pressed={row === active}
                          onClick={(e) => choose(row, e.currentTarget)}
                        >
                          {row[4].split('\n')[0].slice(0, 160)}
                          {row[4].split('\n')[0].length > 160 ? '…' : ''}
                        </button>
                      </td>
                      <td className="dk-number">{row[1]}</td>
                      <td className="dk-number">{row[2]}</td>
                      <td className="dk-number">
                        <span className={'dk-tag ' + tone(row[0])}>{delta(row)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > list.visible.length && <footer className="dk-foot">{list.pager}</footer>}
          </section>
          <section ref={evidence} tabIndex={-1}>
            <Pattern row={active} key={active[4]} locate={locate} expanded />
            {narrow && trigger.current && (
              <button className="dk-button" type="button" onClick={() => goTo(trigger.current)}>
                返回所选模式
              </button>
            )}
          </section>
        </div>
      )}
    </section>
  );
}

export function Preview(props) {
  const {
    actions: { sample, status, execute, headingActions, error, receipt },
    o,
    busy,
    option,
    result,
    source,
  } = props;
  const [query, search] = useState('');
  useEffect(() => {
    if (!result) search('');
  }, [result]);
  const rules = [
    ['time', '忽略时间戳'],
    ['request', '忽略请求标识'],
  ];
  const normalized = rules.filter(([k]) => o[k] === 'yes').map(([, label]) => label);
  const times = result?.message?.match(/^前 (.*?)。后 (.*?)。/);
  return (
    <TaskSurface
      className="lp"
      actions={
        <>
          {sample}
          {status}
          {rules.map(([key, label]) => (
            <label className="dk-check" key={key}>
              <input
                type="checkbox"
                disabled={busy}
                checked={o[key] === 'yes'}
                onChange={(e) => option(key, e.target.checked ? 'yes' : 'no')}
              />
              {label}
            </label>
          ))}
          {result && <Find label="筛选模式" value={query} onChange={search} />}
          <div className="dk-end dk-bar">
            {headingActions}
            {execute}
          </div>
        </>
      }
    >
      {error}
      <div className="dk-split">
        {source({ collapsed: !!result, hint: times && <small>{times[1]}</small> })}
        {source({ second: true, collapsed: !!result, hint: times && <small>{times[2]}</small> })}
      </div>
      {result && (
        <>
          <div className="dk-bar">
            <small>当前规则：{normalized.join('、') || '区分时间戳及请求标识'}</small>
            <small>按归并后的模式计数，每种模式可能对应多条日志。已隐藏常见凭据，导出前请核对自定义敏感字段。</small>
          </div>
          <Patterns {...props} query={query} />
        </>
      )}
      {receipt}
    </TaskSurface>
  );
}
