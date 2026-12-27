import { useMemo } from 'devkit:react';
import Papa from 'papaparse';
import { TaskSurface } from '../../../tool-ui/TaskSurface';
import { normalize } from '../rules';
import { Details } from './Details';

const rules = [
  ['width', '统一全半角'],
  ['space', '忽略空白'],
  ['case', '忽略大小写'],
];

function Column({ input, o, busy, option, result }) {
  const header = o.header !== 'no';
  // Column hints need only the first records. Full parsing and validation stay in the worker.
  const rows = useMemo(
    () =>
      result?.data ??
      (input && input.length <= 800000
        ? Papa.parse(input, { delimitersToGuess: [',', '\t'], preview: 2 }).data
        : []),
    [input, result],
  );
  const line = rows[0] ?? [];
  const id = o.column || '1';
  const index = /^\d+$/.test(id) ? Number(id) - 1 : header ? line.indexOf(id) : -1;
  const title = header ? line[index] : null;
  const sample = rows[Number(header)]?.[index];
  return (
    <div className="dk-bar cluster-column">
      <label className="dk-check">
        <input
          type="checkbox"
          checked={header}
          disabled={busy}
          onChange={(e) => option('header', e.target.checked ? 'yes' : 'no')}
        />
        首行是表头
      </label>
      <label className="dk-check">
        列名或列号
        <input
          value={o.column}
          placeholder="1"
          className="dk-mono"
          disabled={busy}
          onChange={(e) => option('column', e.target.value)}
        />
      </label>
      {line.length > 0 &&
        (index >= 0 && index < line.length ? (
          <>
            <b>第 {index + 1} 列</b>
            {title && <span title={title}>{title}</span>}
            {sample !== undefined && <small title={sample}>样值　{sample || '（空值）'}</small>}
          </>
        ) : (
          <span className="dk-tag dk-caution">请检查列名或列号</span>
        ))}
    </div>
  );
}

export function Preview(props) {
  const {
    actions: { sample, status, execute, error, receipt, headingActions },
    task,
    o,
    source,
    busy,
    result,
    option,
    pick,
  } = props;
  const widths = [normalize('ＳＨ', o), normalize('sh', o)];
  const load = pick(false, '导入 CSV / TSV', '.csv,.tsv,text/csv,text/tab-separated-values');
  return (
    <TaskSurface
      className="cluster"
      actions={
        <>
          <Column input={task.input} {...{ o, busy, result, option }} />
          <div className="dk-bar dk-end">
            {sample}
            {status}
            {headingActions}
          </div>
          <div className="dk-bar cluster-rules">
            {rules.map(([id, name]) => (
              <label key={id} className="dk-check">
                <input
                  type="checkbox"
                  checked={o[id] !== 'no'}
                  disabled={busy}
                  onChange={(e) => option(id, e.target.checked ? 'yes' : 'no')}
                />
                {name}
              </label>
            ))}
            <small>ＳＨ / sh　→　{widths[0] === widths[1] ? widths[0] : widths.join(' / ')}</small>
            <span className="dk-end" />
            {execute}
          </div>
        </>
      }
    >
      {error}
      {!result ? (
        source({ tools: load, showPick: false, rows: 22, placeholder: '粘贴 CSV 或 TSV 数据，或拖入本地文件' })
      ) : (
        <Details {...props} load={load} />
      )}
      {receipt}
    </TaskSurface>
  );
}
