import { useRef, useMemo, useState, useLayoutEffect } from 'devkit:react';
import { TaskSurface, TaskStatus, useList, useNarrow } from '../../../tool-ui/TaskSurface';
import { groupRules } from '../groups';

const levels = ['规范错误', '团队建议', '未核实'];
const color = { 规范错误: 'dk-bad', 团队建议: 'oa-team', 未核实: 'dk-caution' };

function Results({ result, exportsFor, narrow, locate }) {
  const [selected, select] = useState(null);
  const groups = useMemo(() => groupRules(result.rows), [result]);
  const entries = useMemo(() => groups.flatMap((g) => g.rows.map((row) => ({ ...row, group: g }))), [groups]);
  const list = useList(entries);
  const counts = levels.map((level) => entries.filter((e) => e.severity === level).length);
  const current = list.visible.find((item) => item.id === selected) ?? list.visible[0];
  // Revealing the hint adds a line. Keep its pointer visible locally without
  // stealing focus back from the source editor.
  useLayoutEffect(() => {
    const pane = list.pane.current;
    const row = pane?.querySelector('.oa-row[data-active]');
    if (!row || selected === null) return;
    const bounds = pane.getBoundingClientRect();
    const pos = row.getBoundingClientRect();
    if (pos.top < bounds.top) pane.scrollTop += pos.top - bounds.top;
    else if (pos.bottom > bounds.bottom) pane.scrollTop += pos.bottom - bounds.bottom;
  }, [selected]);
  return (
    <section className="dk-card oa-report" data-dense={entries.length > 5 || undefined}>
      <div className="dk-bar dk-head">
        <h2>{entries.length ? '规则诊断 · ' + entries.length + ' 项' : '所选规则未发现问题'}</h2>
        {levels.map((label, i) => (
          <span key={label} className={counts[i] ? 'dk-tag ' + color[label] : 'dk-muted'}>
            {label} {counts[i]}
          </span>
        ))}
      </div>
      {entries.length > 0 && (
        <div className="dk-pane" ref={list.pane}>
          {list.visible.map((item, i) => {
            const { id, group, rule, line, reason, severity, pointer, hint } = item;
            const path = <code className="oa-pointer">#{pointer}</code>;
            return (
              <div key={id}>
                {list.visible[i - 1]?.group !== group && (
                  <div className="dk-bar oa-route">
                    <h3>{group.title}</h3>
                    <small className="dk-end">{group.rows.length} 项</small>
                  </div>
                )}
                <div className="oa-row" data-active={current === item || undefined}>
                  <button
                    type="button"
                    className="dk-button oa-issue"
                    aria-pressed={current === item}
                    onClick={() => select(id)}
                  >
                    <span className={'dk-tag ' + color[severity]} title={severity}>
                      {rule}
                    </span>
                    <strong>{reason}</strong>
                  </button>
                  <button
                    type="button"
                    className="dk-button oa-location"
                    onClick={() => {
                      select(id);
                      locate(line);
                    }}
                  >
                    第 {line} 行
                  </button>
                  {(current === item || severity === '未核实') && <div className="dk-muted">{hint}</div>}
                  {narrow && pointer.length > 32 ? (
                    <details>
                      <summary>JSON 指针</summary>
                      {path}
                    </details>
                  ) : (
                    path
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {entries.length > 30 && <div className="dk-foot">{list.pager}</div>}
      <div className="dk-bar dk-foot">
        <span className="dk-end" />
        {exportsFor('全部诊断')}
      </div>
    </section>
  );
}

export function Preview(w) {
  const {
    o,
    task,
    result,
    busy,
    option,
    source,
    pick,
    locate,
    actions: { status, error, sample, execute, receipt, headingActions },
  } = w;
  const root = useRef(null);
  const narrow = useNarrow(root, 940);
  const json = task.input.trimStart().startsWith('{');
  const version = result?.summary.split(' · ')[0];
  const badLine = task.status === 'error' ? Number(/第 (\d+) 行/.exec(task.error)?.[1]) : 0;
  return (
    <TaskSurface
      root={root}
      className="oa"
      actions={
        <>
          <label className="dk-check">
            规则集
            <select
              aria-label="规则集"
              disabled={busy}
              value={o.rules}
              onChange={(e) => option('rules', e.target.value)}
            >
              <option value="all">交付前检查</option>
              <option value="spec">仅规范错误与未核实项</option>
            </select>
          </label>
          {execute}
          <div className="dk-end dk-bar">
            {sample}
            {result ? <TaskStatus status="success">检查完成</TaskStatus> : status}
            {headingActions}
          </div>
        </>
      }
    >
      {error}
      <div className={result ? 'dk-split' : ''}>
        {source({
          title: '规范文档',
          extraLine: true,
          rows: 28,
          showPick: false,
          hint: task.input.trim() && (
            <>
              <small>{json ? 'JSON' : 'YAML'}</small>
              {version && <span className="dk-tag">OpenAPI {version}</span>}
            </>
          ),
          tools: (
            <>
              {badLine > 0 && (
                <button type="button" className="dk-button" onClick={() => locate(badLine)}>
                  第 {badLine} 行
                </button>
              )}
              {pick(false, '导入', '.json,.yaml,.yml,application/json,text/yaml,application/yaml')}
            </>
          ),
          placeholder: '粘贴 OpenAPI 3.0 或 3.1 的 YAML / JSON，或拖入文件',
          footer: (
            <div className="dk-foot">
              {result?.message ?? '检查路径参数、操作 ID、响应说明与本地引用。外部引用不下载。'}
            </div>
          ),
        })}
        {result && <Results {...w} narrow={narrow} />}
      </div>
      {receipt}
    </TaskSurface>
  );
}
