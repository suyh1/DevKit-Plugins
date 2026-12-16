import { useState } from 'devkit:react';
export function Details({ result }) {
  const [i, index] = useState(0),
    [scale, zoom] = useState(1),
    [service, choose] = useState(''),
    [order,setOrder] = useState('service'),
    [page, go] = useState(0);
  const t = result.timelines[i] || result.timelines[0];
  const visible = t.spans.filter((s) => !service || s.service === service);
  const counts = new Map();
  for (const s of visible) counts.set(s.service,(counts.get(s.service)??0)+1);
  if (order==='service') visible.sort((a,b)=>a.service.localeCompare(b.service)||a.offset-b.offset);
  const slice = visible.slice(page * 50, page * 50 + 50);
  return (
    <>
      <label>
        调用链{' '}
        <select
          style={{maxWidth:'100%',minWidth:0}}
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
          style={{maxWidth:'100%',minWidth:0}}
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
      <div style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'center'}}>
        <label>
          排列 <select value={order} onChange={e=>{setOrder(e.target.value);go(0)}}>
            <option value="service">按服务分组</option>
            <option value="time">按开始时间</option>
          </select>
        </label>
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
      <div key={JSON.stringify([i,page,service,order])} style={{ overflow: 'auto', maxHeight: '55vh',minWidth:0,scrollPaddingBlock:10 }}>
        {slice.map((s,j) => (
          <div key={s.id}>
          {order==='service' && slice[j-1]?.service!==s.service &&
            <strong style={{display:'block',padding:'6px',background:'var(--soft)'}}>{s.service} · {counts.get(s.service)} 条</strong>}
          <details style={{ padding: '6px 0' }}>
            <summary>
              {s.service} / {s.op} · {s.duration} μs {s.failed ? '错误' : ''} {s.issues.join('、')}
              <div style={{ width: scale * 100 + '%' }}>
                <div
                  style={{
                    height: 8,
                    minWidth: 2,
                    borderRadius: 4,
                    background: s.failed ? 'var(--error,#c34043)' : 'var(--accent,#5368cd)',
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
            <div><button className="secondary-button" onClick={e=>{
              const detail=e.currentTarget.closest('details');
              detail.open=false;
              detail.querySelector('summary').focus({preventScroll:true});
              detail.querySelector('summary').scrollIntoView({block:'nearest',inline:'nearest'});
            }}>收起跨度详情</button></div>
          </details>
          </div>
        ))}
      </div>
    </>
  );
}
