import { useEffect, useMemo, useRef, useState } from 'devkit:react';
import { batchSize, closedRing, position, validPosition, type FeatureRow } from './map-view';

type Props = { features: FeatureRow[]; current: FeatureRow; select(id: number): void };
function listed(value: string) {
  if (!value) return '—';
  const n = Number(value);
  return Number.isFinite(n)
    ? n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '—';
}
export function Metrics({ feature: f }: { feature: FeatureRow }) {
  return (
    <dl className="gm-metrics" role="status" aria-label={'第 ' + (f.id + 1) + ' 项几何量测'}>
      <div>
        <dt>几何检查</dt>
        <dd data-state={f.status === '通过' ? 'ok' : 'issue'}>{f.status}</dd>
      </div>
      {f.type === 'Point' ? (
        <>
          <div>
            <dt>要素</dt>
            <dd>
              {f.number} · {f.title || 'Point'}
            </dd>
          </div>
          <div>
            <dt>首点经纬度</dt>
            <dd>{position(f.first)}</dd>
          </div>
        </>
      ) : (
        <>
          <div>
            <dt>{f.type === 'Polygon' ? '周长' : '长度'}（米）</dt>
            <dd>{listed(f.length)}</dd>
          </div>
          {f.type === 'Polygon' ? (
            <div>
              <dt>面积（平方米）</dt>
              <dd>{listed(f.area)}</dd>
            </div>
          ) : (
            <div>
              <dt>坐标点数</dt>
              <dd>{f.count}</dd>
            </div>
          )}
        </>
      )}
    </dl>
  );
}

function PositionList({ item, expanded }: { item: FeatureRow; expanded: boolean }) {
  const [ring, setRing] = useState(0);
  const [page, change] = useState(0);
  if (!item.paths.length || item.type === 'Point') return null;
  const path = item.paths[ring] ?? [];
  const polygon = item.type === 'Polygon';
  const label = polygon ? (ring ? '内环 ' + ring : '外环') : '折线';
  return (
    <details className="gm-path" open={expanded}>
      <summary>
        {label}坐标 · {path.length}
      </summary>
      {item.paths.length > 1 && (
        <select
          aria-label="核对边界"
          value={ring}
          onChange={(e) => {
            setRing(+e.target.value);
            change(0);
          }}
        >
          {item.paths.map((_, n) => (
            <option key={n} value={n}>
              {n ? '内环 ' + n : '外环'}
            </option>
          ))}
        </select>
      )}
      <ol start={page * batchSize + 1} key={page}>
        {path.slice(page * batchSize, (page + 1) * batchSize).map((p, i) => (
          <li key={i}>
            <code>
              {Array.isArray(p)
                ? p
                    .slice(0, 2)
                    .map((x) => (typeof x === 'number' ? x : '—'))
                    .join(', ')
                : '—'}
            </code>
            {!validPosition(p) && <strong>坐标无效</strong>}
          </li>
        ))}
      </ol>
      {path.length > batchSize && (
        <div className="rp-line">
          <button className="text-button" disabled={!page} onClick={() => change(page - 1)}>
            上一组
          </button>
          <span>
            {page + 1} / {Math.ceil(path.length / batchSize)}
          </span>
          <button
            className="text-button"
            disabled={(page + 1) * batchSize >= path.length}
            onClick={() => change(page + 1)}
          >
            下一组
          </button>
        </div>
      )}
      {polygon && (
        <p data-state={closedRing(path) ? 'ok' : 'issue'}>
          {closedRing(path) ? '首尾点已闭合' : '环未闭合或顶点不足'}
        </p>
      )}
    </details>
  );
}

export function KeyPanel({ features, current, select,compact }: Props & {compact:boolean}) {
  const begin = Math.floor(current.id / batchSize) * batchSize;
  const items = features.slice(begin, begin + batchSize);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const pane = list.current;
    const row = pane?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (!pane || !row) return;
    const rect = row.getBoundingClientRect(),
      box = pane.getBoundingClientRect();
    if (rect.top < box.top || rect.bottom > box.bottom)
      pane.scrollTop += rect.top < box.top ? rect.top - box.top - 4 : rect.bottom - box.bottom + 4;
  }, [current]);
  return (
    <aside className="report-card gm-key" aria-label="地图要素详情">
      <header className="rp-line">
        <h2>地图要素</h2>
        <span className="rp-end">{features.length} 项</span>
      </header>
      {features.length > 1 && (
        <select
          className="gm-choose"
          aria-label="选择地图要素"
          value={current.id}
          onChange={(event) => select(+event.target.value)}
        >
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.number} · {item.title || item.type}
            </option>
          ))}
        </select>
      )}
      <div className="gm-key-list" ref={list} role="group" aria-label="地图要素">
        {items.map((f) => (
          <button
            key={f.id}
            aria-pressed={f === current}
            tabIndex={f === current ? 0 : -1}
            title={f.title}
            aria-label={`选择第 ${f.id + 1} 项 · ${f.title || f.type}`}
            onClick={() => select(f.id)}
            onKeyDown={(event) => {
              const index = {
                ArrowUp: Math.max(f.id - 1, 0),
                ArrowDown: Math.min(f.id + 1, features.length - 1),
                Home: 0,
                End: features.length - 1,
              }[event.key];
              if (index === undefined) return;
              event.preventDefault();
              select(index);
              requestAnimationFrame(() =>
                list.current
                  ?.querySelector<HTMLButtonElement>('[aria-pressed=true]')
                  ?.focus({ preventScroll: true }),
              );
            }}
          >
            <strong>
              {f.number} · {(f === current && f.title) || f.type}
            </strong>
            <span>{(f !== current && f.title) || f.count + ' 个点'}</span>
            {f === current && (
              <span className="gm-start">
                {f.title ? f.type + ' · ' : ''}起点　{position(f.first)}
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="gm-narrow-key">
        <strong>
          {current.number} · {current.title || current.type}
        </strong>
        <span>{current.count} 个点</span>
        <span className="gm-start">起点　{position(current.first)}</span>
      </div>
      <PositionList key={current.id} item={current} expanded={features.length === 1&&!compact} />
      {current.status !== '通过' && current.status !== '环未闭合或顶点不足' && (
        <p data-state="issue">{current.status}</p>
      )}
    </aside>
  );
}

export function FeatureList({ features, current, select }: Props) {
  const [filter, change] = useState('');
  const [kind, setKind] = useState('');
  const [offset, setOffset] = useState(Math.floor(current.id / batchSize) * batchSize);
  const filtered = useMemo(() => {
    const term = filter.trim().toLowerCase();
    return features.filter(
      (f) =>
        (!kind || kind === f.type) &&
        (!term || [f.number, f.name, f.title, f.type, f.status].join(' ').toLowerCase().includes(term)),
    );
  }, [features, filter, kind]);
  const start = offset < filtered.length ? offset : 0;
  const next = start + batchSize;
  return (
    <div className="gm-list">
      <div className="rp-line gm-search">
        <input
          type="search"
          aria-label="筛选要素"
          placeholder="名称、编号或检查结果"
          value={filter}
          onChange={(e) => {
            change(e.target.value);
            setOffset(0);
          }}
        />
        <select
          aria-label="几何类型"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            setOffset(0);
          }}
        >
          <option value="">全部类型</option>
          {['Point', 'LineString', 'Polygon'].map((type) => (
            <option key={type}>{type}</option>
          ))}
        </select>
        <span role="status">
          匹配 {filtered.length} / {features.length} 项
        </span>
      </div>
      <div className="gm-table" key={start + kind + filter}>
        <table>
          <thead>
            <tr>
              <th>编号 · 要素</th>
              <th>类型</th>
              <th>坐标点</th>
              <th>长度或周长（米）</th>
              <th>面积（平方米）</th>
              <th>检查</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(start, next).map((f) => (
              <tr key={f.id} aria-selected={current === f} onClick={() => select(f.id)}>
                <td>
                  <button
                    className="text-button"
                    onClick={(event) => {
                      event.stopPropagation();
                      select(f.id);
                    }}
                  >
                    {f.number} · {f.title || f.type}
                  </button>
                </td>
                <td>{f.type}</td>
                <td>{f.count}</td>
                <td>{f.type === 'Point' ? '—' : listed(f.length)}</td>
                <td>{listed(f.area)}</td>
                <td data-state={f.status === '通过' ? 'ok' : 'issue'}>{f.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length && <p>没有匹配的要素。请更换关键词或几何类型。</p>}
      </div>
      {filtered.length > batchSize && (
        <nav className="rp-line" aria-label="要素清单分页">
          <button className="text-button" disabled={!start} onClick={() => setOffset(start - batchSize)}>
            上一批
          </button>
          <span>
            {start + 1}–{Math.min(next, filtered.length)} / {filtered.length}
          </span>
          <button className="text-button" disabled={next >= filtered.length} onClick={() => setOffset(next)}>
            下一批
          </button>
        </nav>
      )}
    </div>
  );
}
