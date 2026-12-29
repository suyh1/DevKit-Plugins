import { useState } from 'devkit:react';
import { TaskSurface, FileName } from '../../../tool-ui/TaskSurface';
import { Details } from './Details';

const fields = ['秒', '分', '时', '日', '月', '星期', '年'];

function meaning(index, value) {
  if (!value) return index === 6 ? '年份未指定，按任意年预演。' : '请补全字段。';
  if (value === '?') return '不限定当前字段，由另一日期字段决定。';
  if (value === '*') return '在该字段的完整范围内匹配。';
  if (index === 5 && value.includes('#')) {
    const [day, n] = value.split('#');
    return '每月第 ' + n + ' 个 ' + day + '，当月没有该日期时跳过。';
  }
  if (index === 3 && value.endsWith('W')) return '只匹配当月距离目标日最近的工作日。';
  if (index === 3 && value.startsWith('L'))
    return value === 'L' ? '本月最后一天。' : '本月最后一天往前 ' + value.slice(2) + ' 天。';
  if (index === 5 && value.endsWith('L'))
    return value === 'L' ? '周六。' : '每月最后一个 ' + value.slice(0, -1) + '。';
  if (value.includes('/')) return '按斜线后的步长依次触发。';
  if (value.includes(',')) return '匹配逗号分隔的各项。';
  if (value.includes('-')) return '匹配起点至终点的闭区间。';
  return fields[index] + '的指定值为 ' + value + '。';
}

export function Preview(props) {
  const {
    actions: { sample, execute, status, error, receipt, headingActions },
    o,
    d,
    edit,
    pick,
    option,
    busy,
    task,
    result,
    load,
  } = props;
  // A previous worker returned the resolved zone in its summary, but did
  // not record the start instant. Never reinterpret old rows using today's clock.
  const basis = result?.basis ?? {
    zone: result?.summary?.split(' · ')[0] || '时区未记录',
    start: '旧版结果未记录',
    changes: [],
  };
  const [field, select] = useState(5);
  const segments = task.input.trim().toUpperCase().split(/\s+/);
  const recognized = [6, 7].includes(segments.length);
  return (
    <TaskSurface
      className="qt"
      actions={
        <>
          <select
            aria-label={d.fields[0].label}
            disabled={busy}
            value={o.form}
            onChange={(e) => option('form', e.target.value)}
          >
            {d.fields[0].entries.map(([v, name]) => (
              <option key={v} value={v}>
                Quartz · {name}
              </option>
            ))}
          </select>
          <textarea
            aria-label={d.input}
            placeholder="0 30 9 ? * FRI#2"
            rows={1}
            spellCheck={false}
            wrap="off"
            value={task.input}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void load(e.dataTransfer.files[0], false);
            }}
            readOnly={busy}
            className="dk-field dk-grow dk-mono"
            onChange={(e) => edit({ input: e.target.value, fileName: '' }, 0)}
          />
          {sample}
          {pick()}
          <FileName name={task.fileName} />
          {o.form === 'auto' && recognized && <span className="dk-tag">自动识别 · {segments.length} 段</span>}
          {status}
          <div className="dk-end">{headingActions}</div>
          <div className="qt-config dk-bar">
            <div className="qt-segments" role="group" aria-label="Quartz 字段解释">
              {fields.map((name, i) => (
                <button
                  type="button"
                  key={i}
                  className="dk-button"
                  aria-pressed={i === field}
                  onClick={() => select(i)}
                >
                  <small>{name}</small>
                  <code>{segments[i] || (i === 6 ? '未指定' : '—')}</code>
                </button>
              ))}
            </div>
            <div className="dk-end dk-bar">
              <label className="dk-bar">
                时区
                <input
                  aria-label={d.fields[1].label}
                  placeholder="本地"
                  disabled={busy}
                  value={o.zone}
                  onChange={(e) => option('zone', e.target.value)}
                />
              </label>
              <label className="dk-bar">
                起点
                <input
                  aria-label={d.fields[2].label}
                  placeholder="现在"
                  disabled={busy}
                  value={o.start}
                  onChange={(e) => option('start', e.target.value)}
                />
              </label>
              <label className="dk-bar">
                次数
                <input
                  type="number"
                  min={1}
                  max={100}
                  disabled={busy}
                  aria-label={d.fields[3].label}
                  value={o.count}
                  onChange={(e) => option('count', e.target.value)}
                />
              </label>
              {execute}
            </div>
          </div>
        </>
      }
    >
      <div className="dk-bar qt-help dk-line">
        <span className="dk-tag">仅预演 · 不创建任务</span>
        <strong>{fields[field]}</strong>
        <span>{meaning(field, segments[field])}</span>
        {result && (
          <span className="dk-end">
            起点 {basis.start} · {basis.zone}
          </span>
        )}
      </div>
      {error}
      {result && <Details {...props} basis={basis} />}
      {receipt}
      {result?.rows.length > 0 && <small className="dk-line">{result.message}</small>}
    </TaskSurface>
  );
}
