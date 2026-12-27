import { useEffect, useState } from 'devkit:react';
import { MotionButton } from 'devkit:Motion';
import { Copy, Download } from 'devkit:icons';
import { saveText } from 'devkit:files';
import type { Notify } from 'devkit:ToastStack';
import {
  coordinateCells,
  coordinatesText,
  decimalText,
  dmsText,
  distanceCells,
  distanceCsv,
  distanceLabels,
} from '../geography';
import type { GeoPoint, Inverse } from '../geography';
import { Disclosure, orders, Selection, type Settings } from './GeoFields';

const names: Record<string, string> = { north: '正北', east: '正东', south: '正南', west: '正西' };
const labels = { lon: '经度', lat: '纬度' };
type Transfer = (point: GeoPoint, mode: 'circle' | 'convert') => void;
type Actions = { ready: boolean; copy(text: string): void };
type ResultProps = Actions & { settings: Settings; usePoint: Transfer };

export function Point({ point, settings, ready, copy, usePoint }: ResultProps & { point: GeoPoint }) {
  const o = settings.options;
  const axes: ('lon' | 'lat')[] = o.order === 'lat-lon' ? ['lat', 'lon'] : ['lon', 'lat'];
  return (
    <article className="geo-point">
      {point.direction && (
        <div className="geo-inline">
          <h3>{names[point.direction]}</h3>
          <button className="text-button" disabled={!ready} onClick={() => usePoint(point, 'convert')}>
            送到格式转换
          </button>
          <button
            className="text-button"
            disabled={!ready}
            onClick={() => copy(coordinatesText([point], { ...o, headers: 'off' }))}
          >
            复制此点
          </button>
        </div>
      )}
      <div className="geo-value-head">
        <span>方位</span>
        <span>十进制度</span>
        <span>度分秒</span>
      </div>
      {axes.map((axis) => {
        const hemisphere = axis === 'lon' ? (point.lon < 0 ? 'W' : 'E') : point.lat < 0 ? 'S' : 'N';
        const decimal = decimalText(point[axis], Number(o.decimals)),
          dms = dmsText(point[axis], axis, Number(o.seconds), o.style);
        return (
          <div key={axis} className="geo-value" data-axis={axis}>
            <strong>
              {labels[axis]} {hemisphere}
            </strong>
            {(
              [
                ['十进制度', decimal],
                ['度分秒', dms],
              ] as const
            ).map(([format, value]) => (
              <MotionButton
                key={format}
                variant="copy"
                className="geo-copy-value"
                aria-label={`复制${labels[axis]}${format}`}
                title={`复制${format}`}
                disabled={!ready}
                onClick={() => copy(value)}
              >
                <code>
                  {value}
                  {format === '十进制度' && '°'}
                </code>
                <Copy size={13} aria-hidden />
              </MotionButton>
            ))}
          </div>
        );
      })}
    </article>
  );
}

const PAGE_SIZE = 50;
export function Extracted({
  settings,
  ready,
  copy,
  usePoint,
  points,
  locate,
  page,
  setPage,
}: ResultProps & {
  points: GeoPoint[];
  locate(point: GeoPoint): void;
  page: number;
  setPage(page: number): void;
}) {
  const o = settings.options;
  const [index, setIndex] = useState(0);
  const start = Math.min(page, Math.ceil(points.length / PAGE_SIZE) - 1) * PAGE_SIZE;
  const selected = points[start + index] ?? points[start];
  const headers = o.order === 'lat-lon' ? [labels.lat, labels.lon] : [labels.lon, labels.lat];
  const pages = Math.ceil(points.length / PAGE_SIZE);
  useEffect(() => setIndex(0), [start]);
  return (
    <>
      <div
        className="geo-table-scroll"
        key={start}
        onKeyDown={(event) => {
          if (!ready) return;
          const end = Math.min(PAGE_SIZE, points.length - start) - 1;
          const next = { ArrowUp: Math.max(index - 1, 0), ArrowDown: Math.min(index + 1, end), Home: 0, End: end }[
            event.key
          ];
          if (next === undefined) return;
          event.preventDefault();
          setIndex(next);
          event.currentTarget.querySelectorAll<HTMLButtonElement>('tbody .text-button')[next]?.focus();
        }}
      >
        <table className="geo-table" data-dms={o.representation === 'dms' || undefined}>
          <thead>
            <tr>
              <th>原文行</th>
              {headers.map((label) => (
                <th key={label}>
                  {label}
                  {o.representation === 'decimal' && '（°）'}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {points.slice(start, start + PAGE_SIZE).map((point, i) => (
              <tr key={start + i} aria-selected={point === selected} onClick={() => setIndex(i)}>
                <td>
                  <button
                    className="text-button"
                    disabled={!ready}
                    tabIndex={point === selected ? 0 : -1}
                    title={point.source}
                    aria-label={`定位第 ${start + i + 1} 对坐标的原文第 ${point.line} 行`}
                    onClick={() => locate(point)}
                  >
                    {point.line} 行
                  </button>
                </td>
                {coordinateCells(point, o).map((value, j) => (
                  <td key={j} data-label={headers[j]}>
                    <button
                      disabled={!ready}
                      className="geo-cell"
                      tabIndex={-1}
                      aria-pressed={point === selected}
                      aria-label={`选择第 ${start + i + 1} 对坐标 · ${headers[j]} ${value}`}
                      onClick={() => setIndex(i)}
                    >
                      <code>{value}</code>
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="geo-inline" aria-label="坐标分页">
          <button className="text-button" disabled={!start} onClick={() => setPage(page - 1)}>
            上一页
          </button>
          <select aria-label="坐标页码" value={page} onChange={(event) => setPage(+event.target.value)}>
            {Array.from({ length: pages }, (_, i) => (
              <option key={i} value={i}>
                {i + 1} / {pages} 页
              </option>
            ))}
          </select>
          <button className="text-button" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
            下一页
          </button>
          <small>批量操作包含所有页</small>
        </nav>
      )}
      <div className="geo-inline geo-point-actions">
        <Disclosure summary={`原文第 ${selected.line} 行`}>
          <span className="geo-source">{selected.source}</span>
        </Disclosure>
        <button
          className="text-button"
          disabled={!ready}
          onClick={() => copy(coordinatesText([selected], { ...o, headers: 'off' }))}
        >
          复制此行
        </button>
        <button className="text-button" disabled={!ready} onClick={() => usePoint(selected, 'convert')}>
          送到格式转换
        </button>
        <button className="text-button" disabled={!ready} onClick={() => usePoint(selected, 'circle')}>
          用作圆心
        </button>
      </div>
    </>
  );
}

type Writer = Actions & { onNotice: Notify };
async function download(text: string, name: string, onNotice: Notify) {
  try {
    await saveText(text, name, onNotice);
  } catch (error) {
    onNotice(`导出失败：${String(error)}`, 'error');
  }
}

export function CoordinateExport({
  settings,
  ready,
  copy,
  points,
  onNotice,
}: Writer & { settings: Settings; points: GeoPoint[] }) {
  const o = settings.options;
  const column = o.columns === 'lon' || o.columns === 'lat' ? o.columns : undefined;
  const content = () => coordinatesText(points, o, column);
  const tsv = o.delimiter === 'tab';
  const copyLabel = column ? '复制' + labels[column] + '列' : '复制全部坐标';
  return (
    <footer className="geo-inline geo-export">
      <Selection
        {...settings}
        field="columns"
        label="输出列"
        choices={[
          ['both', '全部坐标'],
          ['lon', '仅经度'],
          ['lat', '仅纬度'],
        ]}
      />
      <Selection
        {...settings}
        field="representation"
        label="复制格式"
        choices={[
          ['decimal', '十进制度'],
          ['dms', '度分秒'],
        ]}
      />
      <Selection {...settings} field="order" label="复制顺序" choices={orders} />
      <Disclosure summary={`${tsv ? 'TSV' : 'CSV'} · ${o.headers === 'on' ? '带表头' : '无表头'}`}>
        <Selection
          {...settings}
          caption
          field="delimiter"
          label="分隔符"
          choices={[
            ['comma', '逗号 CSV'],
            ['tab', '制表符 TSV'],
          ]}
        />
        <Selection
          {...settings}
          caption
          field="headers"
          label="表头"
          choices={[
            ['off', '不带表头'],
            ['on', '带表头'],
          ]}
        />
      </Disclosure>
      <div className="geo-inline geo-copy-actions">
        <button
          className="text-button"
          disabled={!ready}
          onClick={() => download(content(), 'devkit-coordinates.' + (tsv ? 'tsv' : 'csv'), onNotice)}
        >
          <Download size={14} />
          导出坐标
        </button>
        <MotionButton
          key={copyLabel}
          variant="copy"
          className="geo-copy-main"
          aria-label={copyLabel}
          disabled={!ready}
          onClick={() => copy(content())}
        >
          <Copy size={14} />
          {column ? copyLabel : o.mode === 'convert' ? '复制坐标对' : '复制全部'}
        </MotionButton>
      </div>
    </footer>
  );
}

export function Distance({ ready, distance, copy, onNotice }: Writer & { distance?: Inverse }) {
  if (!distance) return <p className="preview-note">按 WGS84 椭球反算起点到终点的最短测地线和初始方位。</p>;
  return (
    <>
      <dl className="geo-distance">
        {distanceCells(distance).map((text, index) => (
          <div key={index}>
            <dt>{distanceLabels[index]}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <div className="geo-inline geo-copy-actions">
        <button
          className="text-button"
          disabled={!ready}
          onClick={() => download(distanceCsv(distance), 'geo-coordinates-result.csv', onNotice)}
        >
          <Download size={14} />
          导出 CSV
        </button>
        <MotionButton
          variant="copy"
          className="geo-copy-main"
          disabled={!ready}
          onClick={() => copy(distanceCsv(distance))}
        >
          <Copy size={14} />
          复制结果
        </MotionButton>
      </div>
    </>
  );
}
