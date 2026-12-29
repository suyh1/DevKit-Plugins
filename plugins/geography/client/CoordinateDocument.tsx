import { useEffect, useMemo, useRef, useState } from 'devkit:react';
import { parseCsv } from 'devkit:practical';
import { Copy, Download } from 'devkit:icons';
import type { TextDesk, TextRole } from '../../../tool-ui/tool-types';
import { coordinateFormats, pairText, pairMode, pointRows } from './coordinate-view';

const systems = { wgs84: 'WGS84', gcj02: 'GCJ-02', bd09: 'BD-09' };
const orderNames = { lnglat: '经度、纬度', latlng: '纬度、经度' };
const perPage = 50;

export function CoordinateDocument(desk: TextDesk) {
  const { task, ready, busy, option, Frame, Code, maximized } = desk;
  const { from = 'wgs84', to = 'gcj02', format = 'auto', order = 'lnglat' } = task.options;
  const [cursor, select] = useState(0);
  const [raw, showRaw] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const points = useMemo(
    () =>
      ready && pairMode(format, task.output)
        ? pointRows(parseCsv(task.output, ',', true, Number.MAX_SAFE_INTEGER), task.input)
        : [],
    [ready, task.output, task.input, format],
  );
  const byLine = useMemo(() => new Map(points.map((p, index) => [p.line, index])), [points]);
  const count = points.length;
  const index = Math.min(cursor, count - 1);
  const point = points[index];
  const start = Math.floor(index / perPage) * perPage;
  const latFirst = order === 'latlng';
  const pairs = !!count;
  const wireFormat = task.output.trimStart().startsWith('{') ? 'JSON' : 'CSV';
  const label = coordinateFormats.find((item) => item[0] === format)?.[1];
  const outputName =
    wireFormat === 'CSV' ? 'CSV 坐标对' : format === 'polyline-encode' ? 'Polyline · JSON' : 'GeoJSON 与 WKT';
  useEffect(() => {
    if (!point || !list.current) return;
    const row = list.current.querySelector<HTMLElement>('[aria-pressed=true]');
    if (!row) return;
    const { top, bottom } = row.getBoundingClientRect(),
      bounds = list.current.getBoundingClientRect();
    if (top < bounds.top || bottom > bounds.bottom)
      list.current.scrollTop += top < bounds.top ? top - bounds.top - 4 : bottom - bounds.bottom + 4;
  }, [point]);
  function jump(next: number, focus = false) {
    select(next);
    if (focus)
      requestAnimationFrame(() =>
        list.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({ preventScroll: true }),
      );
  }
  const choose = (
    key: string,
    title: string,
    current: string,
    choices: readonly (readonly [string, string])[],
  ) => (
    <select
      aria-label={title}
      title={title}
      value={current}
      disabled={busy}
      onChange={(event) => option({ [key]: event.target.value })}
    >
      {choices.map(([value, name]) => (
        <option value={value} key={value}>
          {name}
        </option>
      ))}
    </select>
  );
  const settings = (
    <div className="rp-line gc-params">
      {choose('from', '源坐标系', from, Object.entries(systems))}
      <button
        className="text-button"
        disabled={busy}
        onClick={() => option({ from: to, to: from })}
        aria-label="交换源和目标坐标系"
        title="交换源和目标坐标系"
      >
        ⇄
      </button>
      {choose('to', '目标坐标系', to, Object.entries(systems))}
      {format !== 'wkt' && format !== 'polyline-decode' ? (
        choose('order', '坐标顺序', order, Object.entries(orderNames))
      ) : (
        <span className="gc-muted">{format === 'wkt' ? 'WKT · 经度 纬度' : 'Polyline · 5 位小数'}</span>
      )}
      {choose('format', '输出格式', format, coordinateFormats)}
    </div>
  );
  const source = (
    <Code
      side="input"
      title={format === 'polyline-decode' ? 'Polyline 原文' : format === 'wkt' ? 'WKT 原文 · 经度、纬度' : '来源坐标 · ' + orderNames[order]}
      label="来源坐标"
      language="text"
      highlight={point?.line}
      onCursor={(_, __, line) => {
        const next = byLine.get(line);
        if (next !== undefined) select(next);
      }}
      placeholder={
        format === 'wkt'
          ? 'POINT (116.3913 39.9075)'
          : format === 'polyline-decode'
            ? '粘贴 Google Polyline 编码'
            : latFirst
              ? '一行一对，例如 39.9075, 116.3913'
              : '一行一对，例如 116.3913, 39.9075'
      }
    />
  );
  const rawOutput = (
    <Code
      side="output"
      title={outputName}
      language={wireFormat === 'JSON' ? 'json' : 'text'}
      copyLabel="复制转换结果"
      hidden={!ready || (pairs && !raw && maximized !== 'output')}
      actions={
        <button className="text-button" disabled={!ready} onClick={desk.download}>
          <Download size={14} />
          导出 {wireFormat}
        </button>
      }
    />
  );
  const alternate = (
    <section className="report-card gc-formats" hidden={!!maximized}>
      <header className="rp-line">
        <h2>输出格式</h2>
        <span>{ready ? outputName : label}</span>
        {pairs && (
          <button className="text-button rp-end" aria-expanded={raw} onClick={() => showRaw(!raw)}>
            {raw ? '收起 CSV' : '查看 CSV'}
          </button>
        )}
      </header>
      <div className="rp-line gc-switch">
        {coordinateFormats.map(([value, title]) => (
          <button
            disabled={busy}
            className="text-button"
            aria-pressed={format === value}
            key={value}
            onClick={() => option({ format: value })}
          >
            {title}
          </button>
        ))}
      </div>
      {!pairs && (
        <p>
          {format === 'wkt'
            ? '输入 POINT、LINESTRING 或 POLYGON，返回目标 GeoJSON 和转换后的 WKT。'
            : format === 'polyline-encode'
              ? '按选定顺序输入一行一对坐标，返回含点数、目标坐标系和折线编码的 JSON。'
              : format === 'polyline-decode'
                ? '从 Polyline 解码原始点，转换为目标坐标系，导出含偏移米数的 CSV。'
                : '选择源坐标系与目标坐标系。WGS84 常用于 GPS，GCJ-02 用于高德和腾讯地图，BD-09 用于百度地图。'}
        </p>
      )}
    </section>
  );
  const result = useRef<HTMLElement>(null);
  function onShow(side: TextRole) {
    if (side === 'output' && result.current) {
      result.current.focus({ preventScroll: true });
      result.current.scrollIntoView({ block: 'nearest' });
      return true;
    }
  }
  const layout = maximized
    ? 'gc-full'
    : !pairs
      ? ready
        ? 'gc-raw'
        : 'gc-empty'
      : count <= 3
        ? 'gc-short'
        : 'gc-batch';
  return (
    <Frame
      inputLabel="来源坐标"
      outputLabel="转换结果"
      settings={settings}
      commands={desk.largeReport}
      onShow={onShow}
      accept=".txt,.wkt,.csv,.tsv,.log"
      help={
        <p>
          WGS84 常用于 GPS，GCJ-02 用于高德与腾讯地图，BD-09 用于百度地图。坐标对按所选经纬顺序输入，CSV
          固定分列导出经度和纬度，偏移以米计。
        </p>
      }
    >
      <div className={'gc-conversion ' + layout}>
        {pairs && !maximized && (
          <>
            <section className="report-card gc-points">
              <header className="rp-line">
                <h2>输入点</h2>
                <span>{count} 个</span>
                <button className="text-button rp-end" onClick={() => desk.focusDocument('input')}>
                  编辑输入坐标
                </button>
              </header>
              <div className="gc-list" ref={list} role="group" aria-label="按输入顺序选择点">
                {points.slice(start, start + perPage).map((row, i) => (
                  <button
                    key={row.line}
                    aria-pressed={start + i === index}
                    tabIndex={start + i === index ? 0 : -1}
                    onClick={() => jump(start + i)}
                    onKeyDown={(event) => {
                      const next = {
                        ArrowUp: Math.max(index - 1, 0),
                        ArrowDown: Math.min(index + 1, count - 1),
                        Home: 0,
                        End: count - 1,
                      }[event.key];
                      if (next !== undefined) {
                        event.preventDefault();
                        jump(next, true);
                      }
                    }}
                  >
                    <strong>{String(start + i + 1).padStart(2, '0')}</strong>
                    <span>{row.label || '第 ' + row.line + ' 行'}</span>
                    <code>{pairText(row.source, latFirst)}</code>
                    {count <= 3 && <small>偏移 {row.meters} 米</small>}
                  </button>
                ))}
              </div>
              {count > perPage && (
                <footer className="rp-line">
                  <button disabled={!start} className="text-button" onClick={() => jump(start - perPage)}>
                    上一页
                  </button>
                  <span>
                    {start + 1}–{Math.min(start + perPage, count)} / {count}
                  </span>
                  <button
                    disabled={start + perPage >= count}
                    className="text-button"
                    onClick={() => jump(start + perPage)}
                  >
                    下一页
                  </button>
                </footer>
              )}
            </section>
            <section className="report-card gc-compare" ref={result} tabIndex={-1} aria-label="当前点转换结果">
              <header className="rp-line">
                <h2>
                  第 {index + 1} / {count} 点
                </h2>
                {count > 1 && (
                  <div className="rp-line gc-cursor">
                    <input
                      type="range"
                      aria-label="当前点"
                      min={1}
                      max={count}
                      step={1}
                      value={index + 1}
                      onChange={(e) => jump(Number(e.target.value) - 1)}
                    />
                    <button
                      className="text-button"
                      disabled={!index}
                      aria-label="上一个点"
                      onClick={() => jump(index - 1)}
                    >
                      ‹
                    </button>
                    <button
                      className="text-button"
                      disabled={index === count - 1}
                      aria-label="下一个点"
                      onClick={() => jump(index + 1)}
                    >
                      ›
                    </button>
                  </div>
                )}
                <button
                  className="text-button rp-end"
                  title={orderNames[order]}
                  onClick={() => desk.copy(pairText(point.target, latFirst))}
                >
                  <Copy size={14} />
                  复制此点
                </button>
              </header>
              <div className="gc-readout" role="status">
                <table>
                  <thead>
                    <tr>
                      <th>轴向</th>
                      <th>来源 · {systems[from]}</th>
                      <th>目标 · {systems[to]}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(latFirst ? [1, 0] : [0, 1]).map((axis) => (
                      <tr key={axis}>
                        <th scope="row">{axis === 0 ? '经度' : '纬度'}</th>
                        <td>
                          <code>{point.source[axis]}</code>
                        </td>
                        <td>
                          <code>{point.target[axis]}</code>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <footer className="rp-line">
                <span aria-live="polite">
                  当前点偏移 <strong>{point.meters} 米</strong>
                </span>
                <button className="text-button rp-end" onClick={() => desk.copy(task.output)}>
                  复制全部
                </button>
                <button className="secondary-button" onClick={desk.download}>
                  <Download size={14} />
                  导出 {count} 个点 · CSV
                </button>
              </footer>
            </section>
          </>
        )}
        {source}
        {alternate}
        {rawOutput}
      </div>
    </Frame>
  );
}
