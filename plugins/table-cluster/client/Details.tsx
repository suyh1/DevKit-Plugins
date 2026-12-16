import { useState } from 'devkit:react';
import { exportTable } from '../export';
export function Details({ result: r, save }) {
  const [decisions, set] = useState({}),
    [page, go] = useState(0);
  const count = Object.keys(decisions).length,
    ext = r.delimiter === '\t' ? 'tsv' : 'csv';
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <strong>
          已确认 {count} / {r.groups.length} 组
        </strong>
        <button
          className="secondary-button"
          disabled={!count}
          onClick={() => save(exportTable(r, decisions).copy, 'cleaned.' + ext)}
        >
          另存清洗副本 .{ext}
        </button>
        <button
          className="secondary-button"
          disabled={!count}
          onClick={() => save(exportTable(r, decisions).map, 'replacements.csv')}
        >
          另存映射 .csv
        </button>
        <button disabled={!page} onClick={() => go(page - 1)}>
          上一页
        </button>
        <span>第 {page + 1} 页</span>
        <button disabled={(page + 1) * 10 >= r.groups.length} onClick={() => go(page + 1)}>
          下一页
        </button>
      </div>
      {r.groups.slice(page * 10, page * 10 + 10).map((group, j) => {
        const i = page * 10 + j;
        return (
          <details key={i}>
            <summary>
              第 {i + 1} 组 · {group.length} 项 ·{' '}
              {decisions[i] === undefined ? '未归并，建议 ' + group[0].value : '已归并到 ' + decisions[i]}
            </summary>
            <div style={{ maxHeight: 220, overflow: 'auto' }}>
              <button
                className="secondary-button"
                onClick={() => {
                  const next = { ...decisions };
                  delete next[i];
                  set(next);
                }}
              >
                保留原文
              </button>
              {group.map(({ value, rows }) => (
                <p key={value}>
                  <button className="secondary-button" onClick={() => set({ ...decisions, [i]: value })}>
                    归并到此值
                  </button>{' '}
                  <code style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(value)}</code> · {rows.length} 次 ·
                  第 {rows.join('、')} 行
                </p>
              ))}
            </div>
          </details>
        );
      })}
    </>
  );
}
