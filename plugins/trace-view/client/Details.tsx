import { useState } from 'devkit:react';
export function Details({ result }) {
  const [i, index] = useState(0),
    [scale, zoom] = useState(1),
    [service, choose] = useState(''),
    [page, go] = useState(0);
  const t = result.timelines[i] || result.timelines[0];
  const visible = t.spans.filter((s) => !service || s.service === service);
  return (
    <>
      <label>
        调用链{' '}
        <select
          value={i}
          onChange={(e) => {
            index(+e.target.value);
            choose('');
            go(0);
          }}
        >
          {result.timelines.map((x, j) => (
            <option value={j} key={x.trace}>
              {x.trace}
            </option>
          ))}
        </select>{' '}
        · {t.roots} 个根节点 · {t.duration} μs
      </label>
      <label>
        服务{' '}
        <select
          value={service}
          onChange={(e) => {
            choose(e.target.value);
            go(0);
          }}
        >
          <option value="">全部服务</option>
          {[...new Set(t.spans.map((s) => s.service))].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <div>
        <label>
          放大 {scale} 倍{' '}
          <input type="range" min={1} max={10} value={scale} onChange={(e) => zoom(+e.target.value)} />
        </label>
        <button disabled={!page} onClick={() => go(page - 1)}>
          上一页
        </button>{' '}
        第 {page + 1} 页 · {visible.length} 条{' '}
        <button disabled={(page + 1) * 50 >= visible.length} onClick={() => go(page + 1)}>
          下一页
        </button>
      </div>
      <div style={{ overflow: 'auto', maxHeight: '55vh' }}>
        {visible.slice(page * 50, page * 50 + 50).map((s) => (
          <details key={s.id} style={{ padding: '6px 0' }}>
            <summary>
              {s.service} / {s.op} · {s.duration} μs {s.failed ? '错误' : ''} {s.issues.join('、')}
              <div style={{ width: scale * 100 + '%' }}>
                <div
                  style={{
                    height: 8,
                    minWidth: 2,
                    borderRadius: 4,
                    background: s.failed ? '#c34043' : '#5368cd',
                    marginLeft: (100 * s.offset) / (t.duration || 1) + '%',
                    width: (100 * s.duration) / (t.duration || 1) + '%',
                  }}
                />
              </div>
            </summary>
            <p>
              {s.id} · 父节点 {s.parent || '—'} · 起点 +{s.offset} μs · 自身{' '}
              {s.self === null ? '无法可靠估算' : s.self + ' μs'}
            </p>
            <code>{s.tags.join(' · ')}</code>
          </details>
        ))}
      </div>
    </>
  );
}
