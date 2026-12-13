import {useMemo, useState} from 'devkit:react';
import {MotionDetails} from 'devkit:Motion';
import {parseCsv} from 'devkit:practical';
export function PlanTree({ text }: { text: string }) {
  const rows = useMemo(() => parseCsv(text, ',').slice(1), [text]),
    [hidden, setHidden] = useState<string[]>([]),
    [nodeId, setNodeId] = useState('');
  const childParents = new Set(rows.map((r) => r[0].split('.').slice(0, -1).join('.')));
  const tree = rows.filter((r) => !hidden.some((k) => r[0].startsWith(k + '.')));
  const current = tree.find(row => row[0] === nodeId) ?? tree[0];
  return (
    <MotionDetails className="workbench-disclosure" open>
      <summary>执行计划树</summary>
      {current && <div className="analysis-node-readout" role="status"><strong>{current[1].trim()}</strong> · {current[2]} · {current[3] ? current[3] + ' ms' : '估计成本 ' + current[4]} · 实际 {current[6] || '—'} 行 · 估计 {current[5] || '—'} 行</div>}
      <div className="analysis-plan">
        {tree.slice(0, 400).map((r, i) => {
          const expandable = childParents.has(r[0]),
            level = r[0].split('.').length;
          return (
            <div key={r[0]} style={{ marginInlineStart: Math.min(level - 1, 12) * 15 }}>
              {expandable ? (
                <button className="icon-button"
                  aria-label={'展开或折叠节点 ' + r[0]}
                  aria-expanded={!hidden.includes(r[0])}
                  onClick={() =>
                    setHidden(hidden.includes(r[0]) ? hidden.filter((x) => x !== r[0]) : [...hidden, r[0]])
                  }
                >
                  {hidden.includes(r[0]) ? '▸' : '▾'}
                </button>
              ) : (
                <span>·</span>
              )}
              <button type="button" className="text-button" aria-pressed={current?.[0] === r[0]} onClick={() => setNodeId(r[0])}>{r[1].trim()}</button> {r[2]} <small>{r[3] ? r[3] + ' ms' : '成本 ' + r[4]}</small>
              {r[3] && (
                <meter
                  min={0}
                  max={100}
                  value={Math.min(100, parseFloat(r[9]) || 0)}
                  aria-label={'耗时占比 ' + r[9]}
                />
              )}{' '}
              {i > 0 && Number(r[7]) >= 10 && <small>实际行数为估计的 {r[7]} 倍</small>}
            </div>
          );
        })}
      </div>
    </MotionDetails>
  );
}
