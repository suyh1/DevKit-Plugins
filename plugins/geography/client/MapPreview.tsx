import { useMemo, useState } from 'devkit:react';
import { shapes } from '../geojson';

export default function MapPreview({source}: {source:string}) {
  const features = useMemo(
    () =>
      shapes(source).map((s) => ({
        ...s,
        paths: s.paths
          .map((path) =>
            path.filter(
              (p) =>
                Array.isArray(p) &&
                Number.isFinite(p[0]) &&
                Number.isFinite(p[1]) &&
                Math.abs(p[0]) <= 180 &&
                Math.abs(p[1]) <= 90,
            ),
          )
          .filter((path) => path.length),
      })),
    [source, shapes],
  );
  const [selected, setSelected] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [view, show] = useState('map');
  const [limit, more] = useState(50);
  const index = Math.min(selected, features.length - 1);
  const feature = features[index];
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const feature of features)
    for (const path of feature.paths)
      for (const [x, y] of path) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
  const scale = Math.min(560 / (maxX - minX || 1), 230 / (maxY - minY || 1));
  const pt = ([x, y]: number[]) => [
    300 + (x - (maxX + minX) / 2) * scale,
    125 - (y - (maxY + minY) / 2) * scale,
  ];
  return (
    <section className="geography-preview">
    <nav aria-label="地图展示方式">
      <button type="button" className="secondary-button" aria-pressed={view==='map'} onClick={()=>show('map')}>地图</button>
      <button type="button" className="secondary-button" aria-pressed={view==='list'} onClick={()=>show('list')}>要素 · {features.length}</button>
      <label>缩放 · {zoom}%<input type="range" min="100" max="400" step="25" value={zoom} onChange={e=>setZoom(Number(e.target.value))}/></label>
    </nav>
    <div hidden={view!=='list'} className="geography-list">
      {features.slice(0,limit).map((item,i)=><button type="button" className="secondary-button" key={i} aria-pressed={i===index}
        onClick={()=>{setSelected(i);show('map')}}>{i+1}. {item.name} · {item.type} · {item.paths.reduce((n,path)=>n+path.length,0)} 个点</button>)}
      {limit<features.length&&<button type="button" className="text-button" onClick={()=>more(limit+50)}>再显示 50 条</button>}
    </div>
    <div hidden={view!=='map'}>
    {feature && <label className="analysis-cursor">地图要素<select value={index} onChange={e => setSelected(Number(e.target.value))}>
      {features.map((item, i) => <option key={i} value={i}>{i + 1}. {item.name} · {item.type}</option>)}
    </select><output>{feature.paths.reduce((count, path) => count + path.length, 0)} 个点 · 首点经纬度 {feature.paths[0]?.[0]?.join(', ') || '无有效坐标'}</output></label>}
    <div className="geography-scene" tabIndex={0}><svg style={{width:zoom+'%',maxWidth:'none'}} viewBox="0 0 600 250" role="img" aria-label="经纬坐标平面预览">
      {features.map(({ type, paths, name }, i) =>
        type === 'Point' && paths.length ? (
          <circle key={i} onClick={() => setSelected(i)} cx={pt(paths[0][0])[0]} cy={pt(paths[0][0])[1]} r={index === i ? 6 : 4} fill={index === i ? "var(--text)" : "var(--accent)"} />
        ) : (
          <path
            key={i} onClick={() => setSelected(i)}
            d={paths
              .map(
                (path) =>
                  'M' + path.map((p) => pt(p).join(',')).join(' L') + (type === 'Polygon' ? ' Z' : ''),
              )
              .join(' ')}
            fill={type === 'Polygon' ? 'var(--soft)' : 'none'}
            fillRule="evenodd"
            stroke="var(--accent)"
            strokeWidth={i === index ? 4 : 2}
          >
            <title>
              {name+' · '+type}
            </title>
          </path>
        ),
      )}
    </svg></div></div></section>
  );
}
