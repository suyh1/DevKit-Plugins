import { useMemo, useState, useEffect, useRef } from 'react';
import { buildDriftMatrix } from '../drift-matrix.mjs';
import { ChevronRight, Server, Search } from 'lucide-react';
import {
  type RadarScan,
  type DriftRow,
  type Host,
  evidence,
  displayDigest,
  filterMatrix,
  matrixHosts,
  statusLabel,
} from './matrix';

function Cell({ host, row, base, full = false }: { host: Host; row: DriftRow; base: string; full?: boolean }) {
  const { value, status, reason } = evidence(row, host, base);
  const hint = reason === '与基准不同' ? '不同' : reason;
  return (
    <span data-state={status} className="radar-value">
      <code>{full ? value : displayDigest(value)}</code>
      {hint && (full || !['不同', '未找到'].includes(hint)) && <small>{full ? reason : hint}</small>}
    </span>
  );
}

export default function DriftPanel({
  scan,
  reference,
  narrow,
  onReference,
  busy,
}: {
  scan: RadarScan;
  reference: string;
  narrow: boolean;
  onReference: (id: string) => void;
  busy: boolean;
}) {
  const original = scan.matrix.referenceId;
  const originalName = scan.hosts.find((h) => h.id === original)?.name;
  // Review the evidence in memory. History, counts and both exports stay bound to the saved scan.
  const matrix = useMemo(() => {
    if (!reference || reference === original || !scan.hosts.some((h) => h.id === reference && h.reachable))
      return scan.matrix;
    return buildDriftMatrix(scan.hosts, reference);
  }, [scan, reference, original]);
  const { referenceId: base, rows, driftCount } = matrix;
  const hosts = useMemo(() => matrixHosts({ ...scan, matrix }), [scan, matrix]);
  const [onlyDrift, changed] = useState(true);
  const [query, search] = useState('');
  const [page, setPage] = useState(0);
  const [choice, choose] = useState('');
  const [expanded, expand] = useState(false);
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const result = useMemo(() => filterMatrix(rows, onlyDrift, query), [rows, onlyDrift, query]);
  const pages = Math.ceil(result.length / 64);
  const current = Math.min(page, Math.max(0, pages - 1));
  const pageRows = result.slice(current * 64, (current + 1) * 64);
  const selected = pageRows.find((row) => row.key === choice) ?? pageRows[0];
  const target = selected && (hosts.slice(1).find((host) => evidence(selected, host, base).status !== 'match') ?? hosts[1]);
  const position = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (position.current) position.current.scrollTop = 0;
  }, [current, query, onlyDrift]);
  function reset() {
    setPage(0);
    choose('');
    expand(false);
    setOpened(new Set());
  }
  return (
    <>
      <div className="radar-hosts" style={{ '--total': Math.max(1, Math.min(hosts.length, 4)) } as React.CSSProperties}>
        {hosts.map((host) => {
          const observations = rows.map((row) => ({ row, ...evidence(row, host, base) }));
          const differences = observations.filter((o) => o.status !== 'match');
          const count = differences.length;
          const summary = host.reachable
            ? differences
                .slice(0, 2)
                .map((o) => o.row.label)
                .join('、') + (count > 2 ? ' 等' : '') || rows.length + ' 项检查'
            : host.error || '未收到响应';
          return (
            <article key={host.id} className="ops-card radar-host" data-base={host.id === base}>
              <header>
                <Server size={17} />
                <strong title={host.address}>{host.name}</strong>
                <span
                  className="ops-badge"
                  data-tone={!host.reachable ? 'danger' : host.id === base ? 'accent' : count ? 'warn' : 'ok'}
                >
                  {host.id === base ? '基准 ' : ''}
                  {!host.reachable ? '不可达' : count ? count + ' 项异常' : host.id === base ? '' : '一致'}
                </span>
              </header>
              <div className="radar-scale" aria-hidden="true">
                {observations.map((o) => (
                  <span key={o.row.key} data-state={o.status} title={o.row.label + ' · ' + o.value} />
                ))}
              </div>
              <small title={summary}>{summary}</small>
            </article>
          );
        })}
      </div>
      <div className="ops-toolbar radar-summary">
        <span>
          <strong>{hosts.length} 台主机</strong> · {rows.length} 项检查 · {driftCount} 项差异或告警
        </span>
        <label>
          基准主机
          <select aria-label="比较基准主机" value={base} disabled={busy} onChange={(e) => { reset(); onReference(e.target.value); }}>
            {hosts.map((h) => (
              <option key={h.id} value={h.id} disabled={!h.reachable && h.id !== original}>
                {h.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <small>
        导出范围 · {new Date(scan.scannedAt).toLocaleString()} · 原基准 {originalName || original || '未记录'} ·
        已响应 {hosts.filter(host => host.reachable).length} / {hosts.length} 台
        {hosts.some(host => !host.reachable) && '，未响应的主机无法核对'}
      </small>
      {base !== original && (
        <small role="status">仅切换当前视图。历史记录和导出仍使用原基准「{originalName || original}」。</small>
      )}
      <section className="ops-card radar-evidence">
        <header className="ops-toolbar">
          <strong>
            漂移矩阵{' '}
            <small>
              {result.length} / {rows.length} 项
            </small>
          </strong>
          <div className="ops-row-actions">
            <label className="radar-search">
              <Search size={14} />
              <input
                type="search"
                placeholder="搜索检查项"
                aria-label="搜索检查项"
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  reset();
                }}
              />
            </label>
            <label className="ops-check-row">
              <input
                type="checkbox"
                className="form-check"
                checked={onlyDrift}
                onChange={(e) => {
                  changed(e.target.checked);
                  reset();
                }}
              />
              仅显示差异
            </label>
          </div>
        </header>
        {pages > 1 && (
          <nav className="ops-row-actions">
            <button type="button" className="secondary-button" disabled={!current} onClick={() => setPage(current - 1)}>
              上一页
            </button>
            <span role="status">
              第 {current + 1} / {pages} 页
            </span>
            <button
              type="button"
              className="secondary-button"
              disabled={current + 1 >= pages}
              onClick={() => setPage(current + 1)}
            >
              下一页
            </button>
          </nav>
        )}
        {!pageRows.length ? (
          <p role="status">{query ? '没有匹配的检查项。' : onlyDrift ? '没有漂移或告警项。' : '本次扫描没有检查数据。'}</p>
        ) : narrow ? (
          <div className="ops-list radar-dimensions">
            {pageRows.map((row) => (
              <details
                key={row.key}
                open={opened.has(row.key)}
                className="ops-list-item"
                onToggle={(e) => {
                  const show = e.currentTarget.open;
                  setOpened((old) => {
                    const next = new Set(old);
                    if (show) next.add(row.key);
                    else next.delete(row.key);
                    return next;
                  });
                }}
              >
                <summary>
                  {row.label} · {statusLabel[row.status].text}
                </summary>
                {opened.has(row.key) &&
                  hosts.map((h) => (
                    <div className="radar-cell" key={h.id}>
                      <strong>
                        {h.name}
                        {h.id === base ? ' · 基准' : ''}
                      </strong>
                      <Cell host={h} base={base} row={row} full />
                    </div>
                  ))}
              </details>
            ))}
          </div>
        ) : (
          <>
            <div className="ops-table-wrap radar-matrix" ref={position} tabIndex={0} aria-label="按主机比对检查结果">
              <table className="ops-table" style={{ minWidth: 168 + hosts.length * 145 }}>
                <thead>
                  <tr>
                    <th scope="col">检查维度</th>
                    {hosts.map((h) => (
                      <th scope="col" key={h.id} data-reference={h.id === base} title={h.address}>
                        {h.name}
                        {h.id === base ? ' (基准)' : ''}
                        {!h.reachable && (
                          <details>
                            <summary>不可达</summary>
                            <small>{h.error || '未收到响应'}</small>
                          </details>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row) => (
                    <tr
                      data-selected={selected === row}
                      key={row.key}
                      onClick={() => {
                        choose(row.key);
                        expand(false);
                      }}
                    >
                      <th scope="row">
                        <button type="button" aria-pressed={row === selected}>
                          {row.label}
                          <span className="ops-badge" data-tone={statusLabel[row.status].tone}>
                            {statusLabel[row.status].text}
                          </span>
                        </button>
                      </th>
                      {hosts.map((h) => (
                        <td key={h.id} data-reference={h.id === base}>
                          <Cell row={row} base={base} host={h} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {selected && hosts[0] && (
              <footer className="radar-inspect">
                <div className="ops-toolbar">
                  <span>
                    {target?.name ?? hosts[0].name} · {selected.label}　
                    <code>{displayDigest(evidence(selected, hosts[0], base).value)}</code>
                    {target && (
                      <>
                        {' '}
                        → <code>{displayDigest(evidence(selected, target, base).value)}</code>
                      </>
                    )}
                  </span>
                  <button className="text-button" type="button" aria-expanded={expanded} onClick={() => expand(!expanded)}>
                    <ChevronRight size={14} />
                    {expanded ? '收起详情' : '查看详情'}
                  </button>
                </div>
                {expanded && (
                  <div className="radar-hosts">
                    {hosts.map((h) => (
                      <div className="radar-cell" key={h.id}>
                        <b>
                          {h.name}
                          {h.id === base ? ' · 基准' : ''}
                        </b>
                        <small>{h.address}</small>
                        <Cell row={selected} host={h} base={base} full />
                      </div>
                    ))}
                  </div>
                )}
              </footer>
            )}
          </>
        )}
      </section>
    </>
  );
}
