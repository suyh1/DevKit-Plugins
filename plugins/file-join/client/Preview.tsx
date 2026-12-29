import { useId, useEffect, useState } from 'devkit:react';
import { TaskSurface, useList } from '../../../tool-ui/TaskSurface';

function Source({ info, title, picker, field }) {
  const repeated = info && info.values[0] != null && info.values[0] === info.values[1];
  return (
    <section className="dk-card dk-pad dk-stack fj-table">
      {picker}
      <div className="dk-stack fj-key">
        <div className="dk-bar">
          {field}
          <span className="dk-tag">联接键</span>
        </div>
        {info && (
          <div className="dk-bar">
            {info.values.map((value, index) => (
              <code key={index} className={repeated ? 'dk-caution' : ''}>
                {value ?? '空键'}
              </code>
            ))}
            {!info.rows && <small>空表</small>}
          </div>
        )}
      </div>
      {info ? (
        <div className="dk-bar">
          <span className={'dk-tag ' + (info.duplicates ? 'dk-caution' : 'dk-good')}>
            {info.duplicates ? '重复键行 ' + info.duplicates : '无重复键'}
          </span>
          <small>空键 {info.empty}</small>
        </div>
      ) : (
        <small>{title} · 检查计划后显示键样例和重复数</small>
      )}
    </section>
  );
}

function Estimate({ data, left }) {
  return (
    <div className="dk-bar fj-impact">
      <span>
        单条左表记录最多匹配 <b>{data.fanout}</b> 条
      </span>
      {data.additional > 0 && (
        <span>
          重复匹配增加 <b>{data.additional}</b> 行
        </span>
      )}
      <span>
        {data.unmatched} 行未匹配{data.unmatched ? (left ? '，保留左表记录' : '，不计入结果') : ''}
      </span>
    </div>
  );
}

function Result({ report, save, left }) {
  const { visible, start, pager, pane } = useList(report.preview, 7);
  const data = report.details;
  return (
    <section className="dk-card">
      <header className="dk-bar dk-head">
        <h2>查询结果</h2>
        <span className="dk-tag dk-good">已执行</span>
        {data && <span>{data.grouped ? '联接 ' + data.pairs + ' 行 → 聚合 ' + data.actual + ' 组' : '共 ' + data.actual + ' 行'}</span>}
        <div className="dk-bar dk-end">
          {data && <small>保存全部 {data.actual} 行</small>}
          {save}
        </div>
      </header>
      <div ref={pane} className="dk-pane" tabIndex={0} role="region" aria-label="结果预览">
        <table className="dk-table">
          <thead>
            <tr>
              {report.headers.map((name, i) => (
                <th scope="col" key={i}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, i) => (
              <tr key={start + i}>
                {row.map((value, j) => (
                  <td key={j}>
                    <div className="fj-cell">{value}</div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length && <p className="dk-line">没有匹配的记录。</p>}
      </div>
      <footer className="dk-bar dk-foot">
        {data && (
          <details>
            <summary>
              核对计划 · 联接预计 {data.pairs} 行 · 实得 {data.actual} 行
            </summary>
            <Estimate data={data} left={left} />
          </details>
        )}
        <div className="dk-bar dk-end">
          <span>
            预览{data && report.preview.length < data.actual ? '前 ' : ''}
            {report.preview.length} 行
          </span>
          {pager}
        </div>
      </footer>
    </section>
  );
}

export function Preview({ actions, d, o, picker, slot, busy, report, change, run }) {
  const id = useId();
  const activeFilter = !!o.value || ['empty', 'filled'].includes(o.filterMode);
  const [expanded, open] = useState(activeFilter);
  const data = report?.details;
  const left = o.kind === 'left';
  const aggregate = ['sum', 'min', 'max'].includes(o.aggregate);
  const fields = Object.fromEntries(d.fields.map((f) => [f.key, f]));
  const keys = slot.columns;
  useEffect(() => {
    if (report?.blob && !activeFilter) open(false);
  }, [report, activeFilter]);
  function field(key, label = '', placeholder = '') {
    const f = fields[key];
    const columns = keys?.[key];
    const entries = columns ? columns.map((c) => [c, c]) : f.entries;
    const props = {
      disabled: busy,
      'aria-label': f.label,
      value: o[key],
      onChange: (event) => change({ [key]: event.target.value }),
    };
    return (
      <label className="dk-bar">
        {label}
        {entries ? (
          <select {...props}>
            {columns && (
              <option value="">
                {key === 'metric' ? '选择数值列' : key === 'filterKey' ? '联接键' : columns[0] + ' · 第一列'}
              </option>
            )}
            {entries.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        ) : (
          <input {...props} placeholder={placeholder} />
        )}
      </label>
    );
  }
  function confirm() {
    if (!report?.plan || report.blocked) return;
    slot.confirm = JSON.stringify(o);
    run();
  }
  const show = expanded || activeFilter;
  const sides = ['leftKey', 'rightKey'].map((key, i) => {
    const info = i ? data?.right : data?.left;
    const title = i ? '右表' : '左表';
    return (
      <Source
        key={key}
        title={title}
        info={info}
        picker={picker(i === 1, title + (info ? ' · ' + info.rows + ' 行' : ''))}
        field={field(key, '', '默认第一列')}
      />
    );
  });
  return (
    <TaskSurface
      className="fj"
      actions={
        <>
          {actions.sample}
          {actions.status}
          <div className="dk-bar dk-end">
            {actions.swap}
            {actions.headingActions}
            {actions.execute}
          </div>
        </>
      }
    >
      {actions.error}
      <div className="fj-sources">
        {sides[0]}
        <div className="dk-card dk-pad fj-connection">
          <svg viewBox="0 0 154 94" width="140" aria-hidden="true">
            <defs>
              <clipPath id={'fj-' + id}>
                <circle cx="50" cy="47" r="43" />
              </clipPath>
            </defs>
            <circle
              cx="50"
              cy="47"
              r="43"
              fill={left ? 'var(--success)' : 'var(--success-tint)'}
              stroke="var(--success)"
              strokeWidth="1.5"
            />
            <circle cx="104" cy="47" r="43" fill="var(--tint)" stroke="var(--accent)" strokeWidth="1.5" />
            <circle cx="104" cy="47" r="43" clipPath={'url(#fj-' + id + ')'} fill="var(--accent)" />
            <text x="32" y="52" fill={left ? 'var(--surface)' : 'var(--success)'}>
              L
            </text>
            <text x="109" y="52" fill="var(--accent)">
              R
            </text>
          </svg>
          <code>
            {o.leftKey || keys?.leftKey[0] || '左表键'}　↔　{o.rightKey || keys?.rightKey[0] || '右表键'}
          </code>
          {field('kind')}
        </div>
        {sides[1]}
      </div>
      <section className="dk-card dk-bar dk-line fj-tools">
        {field('keyType')}
        {field('nulls')}
        {field('aggregate', '结果')}
        {aggregate && field('metric', '右表数值列', '列名')}
        {show ? (
          <>
            {field('filterKey', '筛选左表', '默认联接键')}
            {field('filterMode')}
            {!['empty', 'filled'].includes(o.filterMode) && field('value', '', '留空不筛选')}
            <button
              type="button"
              className="dk-button"
              disabled={busy}
              onClick={() => {
                if (activeFilter || o.filterKey || o.filterMode !== 'eq')
                  change({ filterKey: '', filterMode: 'eq', value: '' });
                open(false);
              }}
            >
              清空筛选
            </button>
          </>
        ) : (
          <button type="button" className="dk-button dk-end" onClick={() => open(true)}>
            筛选左表
          </button>
        )}
      </section>
      {report?.blob ? (
        <Result key={slot.generation} report={report} save={actions.save} left={left} />
      ) : report && !data ? (
        <section className="dk-card dk-pad dk-stack" aria-label="联接规模确认">
          <h2>联接计划</h2>
          <p role={report.blocked ? 'alert' : undefined}>{report.summary}</p>
          <code style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{report.rows}</code>
          {report.plan && !report.blocked && (
            <button type="button" className="secondary-button dk-primary dk-end" onClick={confirm}>
              已核对联接规模，执行查询
            </button>
          )}
        </section>
      ) : (
        data && (
          <section className="dk-card" aria-label="联接规模确认">
            <div className="dk-bar dk-head">
              <h2>联接计划</h2>
              <strong>联接预计 {data.pairs} 行</strong>
              {o.aggregate !== 'rows' && <span>聚合后预计 {data.groups} 行</span>}
              <code>
                {data.left.key} ↔ {data.right.key}
              </code>
              {!report.blocked && (
                <button type="button" className="secondary-button dk-primary dk-end" onClick={confirm}>
                  已核对联接规模，执行查询
                </button>
              )}
            </div>
            <Estimate data={data} left={left} />
            {report.blocked && (
              <p className="dk-bad dk-notice" role="alert">
                {report.summary}
              </p>
            )}
          </section>
        )
      )}
      {actions.receipt}
      {!report && <small>{d.hint}</small>}
    </TaskSurface>
  );
}
