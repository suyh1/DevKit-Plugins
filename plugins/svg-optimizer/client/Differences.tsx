import { useState } from 'devkit:react';
import { SelectMode } from '../../../tool-ui/TextReports';
import type { TextDesk } from '../../../tool-ui/tool-types';
import { changeText, labelFor, type Change, type Comparison } from '../difference';

type Mode = 'pairs' | 'before' | 'after';
export type Side = 'input' | 'output';
const limit = 30;
type Props = {
  desk: TextDesk;
  result: Comparison;
  panel: React.RefObject<HTMLElement | null>;
  locate(side: Side, change: Change): void;
};

function snippet(value: string) {
  return value.length < 150 ? value : value.slice(0, 145) + '…';
}

export function Differences({ desk, result, locate, panel }: Props) {
  const [view, select] = useState<Mode>('pairs');
  const [page, go] = useState(0);
  const start = page * limit;
  const current = result.changes.slice(start, start + limit);
  const only = result.count === 1 && current[0];
  const original = view === 'before';
  function value(change: Change, side: Side) {
    const after = side === 'output';
    const text = changeText(change, after);
    const line = after ? change.to.line : change.from.line;
    return (
      <button
        type="button"
        className={after ? 'svo-after' : 'svo-before'}
        title={`核对${after ? '优化后' : '原图'}源码第 ${line} 行`}
        onClick={() => locate(side, change)}
      >
        <code>{snippet(text)}</code>
      </button>
    );
  }
  return (
    <section tabIndex={-1} ref={panel} className="report-card svo-diff" aria-label="源码变化">
      <header className="rp-line">
        <h2>源码变化</h2>
        <span>{result.count.toLocaleString()} 处属性值变化</span>
        <small>按元素顺序核对，不统计空白、注释和属性排序。</small>
        <div className="rp-line rp-end">
          <SelectMode<Mode>
            choices={[
              ['pairs', '变化'],
              ['before', '原文'],
              ['after', '优化后'],
            ]}
            active={view}
            change={select}
            label="差异片段"
          />
          <button
            type="button"
            className="text-button"
            title={original ? '复制原文' : '复制优化后源码'}
            onClick={() => void desk.copy(original ? desk.task.input : desk.task.output)}
          >
            复制源码
          </button>
        </div>
      </header>
      {only && view === 'pairs' ? (
        <div className="svo-direct">
          <button type="button" className="text-button" onClick={() => locate('input', only)}>
            原图 · 第 {only.from.line} 行
          </button>
          <div>
            {value(only, 'input')}
            <span aria-hidden="true">→</span>
            {value(only, 'output')}
          </div>
          <button type="button" className="text-button" onClick={() => locate('output', only)}>
            优化后 · 第 {only.to.line} 行
          </button>
        </div>
      ) : current.length ? (
        <div className="svo-details" role="region" aria-label="属性变化列表" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">位置</th>
                {view !== 'after' && <th scope="col">原图</th>}
                {!original && <th scope="col">优化后</th>}
              </tr>
            </thead>
            <tbody>
              {current.map((change, index) => {
                const source = view !== 'after';
                return (
                  <tr key={index + start}>
                    <td>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => locate(source ? 'input' : 'output', change)}
                      >
                        第 {source ? change.from.line : change.to.line} 行 · {labelFor(change)}
                      </button>
                    </td>
                    {source && <td>{value(change, 'input')}</td>}
                    {!original && <td>{value(change, 'output')}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        result.complete && <p>属性值没有变化。优化仍可能调整空白、注释或属性顺序。</p>
      )}
      {!result.complete && <p>元素位置不一致，仅展示能对应的属性。请核对完整源码。</p>}
      {result.count > result.changes.length && (
        <p>仅显示前 {result.changes.length.toLocaleString()} 处变化。完整内容保留在两侧源码中。</p>
      )}
      {result.changes.length > limit && (
        <footer className="rp-line">
          <span>
            第 {start + 1}–{start + current.length} 处
          </span>
          <div className="rp-line rp-end">
            <button type="button" className="text-button" disabled={!page} onClick={() => go(page - 1)}>
              上一页
            </button>
            <button
              type="button"
              className="text-button"
              disabled={start + current.length >= result.changes.length}
              onClick={() => go(page + 1)}
            >
              下一页
            </button>
          </div>
        </footer>
      )}
    </section>
  );
}
