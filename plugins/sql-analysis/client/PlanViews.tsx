import { useEffect, useRef } from 'devkit:react';
import { SelectMode } from '../../../tool-ui/TextReports';
import type { TextDesk } from '../../../tool-ui/tool-types';

type TableProps = { rows: string[][]; labels: string[]; path: string; pick: (key: string) => void };
export function Pager({
  current,
  count,
  change,
}: {
  current: number;
  count: number;
  change: (page: number) => void;
}) {
  if (count < 2) return null;
  return (
    <nav className="rp-line" aria-label="执行计划分页">
      <button type="button" className="text-button" disabled={current === 0} onClick={() => change(current - 1)}>
        上一页
      </button>
      <label>
        第{' '}
        <select aria-label="跳转到计划页" value={current} onChange={(e) => change(+e.target.value)}>
          {Array.from({ length: count }, (_, i) => (
            <option key={i} value={i}>
              {i + 1}
            </option>
          ))}
        </select>{' '}
        / {count} 页
      </label>
      <button
        type="button"
        className="text-button"
        disabled={current + 1 === count}
        onClick={() => change(current + 1)}
      >
        下一页
      </button>
    </nav>
  );
}

export function PlanTable({ rows, labels, path, pick }: TableProps) {
  const selected = rows.findIndex((row) => row[0] === path);
  const size = 80;
  const page = Math.max(0, Math.floor(selected / size));
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    const active = box?.querySelector<HTMLTableRowElement>('tr[data-selected=true]');
    if (box && active) box.scrollTop = Math.max(0, active.offsetTop - box.clientHeight / 2);
  }, [path]);
  return (
    <section className="report-card sql-plan-table output-card" tabIndex={-1}>
      <header className="tr-head">
        <h2>完整表 · {rows.length} 个节点</h2>
        <Pager current={page} count={Math.ceil(rows.length / size)} change={(p) => pick(rows[p * size][0])} />
      </header>
      <div ref={ref}>
        <table>
          <thead>
            <tr>
              {labels.map((name) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(page * size, (page + 1) * size).map((row) => (
              <tr key={row[0]} data-selected={row[0] === path} onClick={() => pick(row[0])}>
                <th scope="row">
                  <button type="button" className="text-button" aria-pressed={row[0] === path}>
                    {row[0]}
                  </button>
                </th>
                {row.slice(1).map((value, i) => (
                  <td key={i}>{value || '—'}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function PlanMode({ tree, change }: { tree: boolean; change: (value: boolean) => void }) {
  return (
    <SelectMode
      label="计划展示"
      choices={[
        ['tree', '计划树'],
        ['table', '完整表'],
      ]}
      active={tree ? 'tree' : 'table'}
      change={(v) => change(v === 'tree')}
    />
  );
}

export function PlanExport({ desk, count }: { desk: TextDesk; count: number }) {
  if (!desk.ready) return null;
  return (
    <div className="rp-line">
      <button type="button" className="text-button" title="复制结果" onClick={() => desk.copy(desk.task.output)}>
        复制全部
      </button>
      <button type="button" className="secondary-button" title="导出结果文件" onClick={desk.download}>
        导出 {count} 个节点
      </button>
      {desk.resultRouting}
    </div>
  );
}
