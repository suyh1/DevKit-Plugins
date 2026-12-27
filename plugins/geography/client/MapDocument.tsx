import { useEffect,useMemo, useRef, useState } from 'devkit:react';
import SegmentedControl from 'devkit:SegmentedControl';
import { Download } from 'devkit:icons';
import { parseCsv } from 'devkit:practical';
import type { TextDesk, TextRole } from '../../../tool-ui/tool-types';
import { batchSize, featureRows } from './map-view';
import { MapCanvas } from './MapCanvas';
import { FeatureList, KeyPanel, Metrics } from './MapFeatures';

export function MapDocument(desk: TextDesk) {
  const { task, Frame, Code, ready, maximized } = desk;
  const [source, showSource] = useState(false);
  const [selected, setSelected] = useState(0);
  const [view, show] = useState<'map' | 'list'>('map');
  const [zoom, scale] = useState(100);
  const [draft, edit] = useState<string>();
  const map = useRef<HTMLElement>(null);
  const features = useMemo(
    () => (ready ? featureRows(task.input, parseCsv(task.output, ',', true, Number.MAX_SAFE_INTEGER)) : []),
    [ready, task.input, task.output],
  );
  const index = Math.min(selected, features.length - 1);
  const current = features[index];
  const start = Math.floor(index / batchSize) * batchSize;
  const first = start + 1;
  const last = Math.min(start + batchSize, features.length);
  const valid = draft === undefined || (Number.isInteger(+draft) && +draft >= 1 && +draft <= features.length);
  function focusMap() {
    requestAnimationFrame(() => {
      map.current?.focus({ preventScroll: true });
      map.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  function select(id: number) {
    setSelected(id);
    if (view === 'list') {
      show('map');
      focusMap();
    }
  }
  function onShow(side: TextRole) {
    if (side === 'input') {
      showSource(true);
    }
    if (side === 'output' && map.current) {
      show('map');
      focusMap();
      return true;
    }
  }
  // A redraw returns to the map. Reopening the source is always explicit.
  useEffect(()=>{
    if(ready)showSource(false);
  },[ready]);
  const actions = (
    <>
      <strong className="gm-name" title={task.fileName}>
        {task.fileName || 'GeoJSON 原文'}
      </strong>
      {ready && <span>{features.length} 个要素</span>}
      {ready && (
        <button
          className="text-button"
          aria-expanded={source}
          onClick={() => {
            showSource(!source);
            if (!source) desk.focusDocument('input');
          }}
        >
          {source ? '收起原文' : '编辑原文'}
        </button>
      )}
    </>
  );
  return (
    <Frame
      settings={actions}
      commands={desk.largeReport}
      outputLabel="地图与检查"
      inputLabel="原文"
      accept=".geojson,.json,.txt"
      onShow={onShow}
      extra={
        ready && (
          <button className="secondary-button" onClick={desk.download}>
            <Download size={14} />
            导出检查表
          </button>
        )
      }
      help={
        <p>
          本地经纬坐标示意图。按 WGS84
          计算距离和面积。选中编号可查看起点和量测。放大后拖动或用方向键平移，选择全图还原。
        </p>
      }
    >
      <Code
        side="input"
        title="地理要素"
        language="json"
        label="GeoJSON 原文"
        placeholder="粘贴 GeoJSON 或打开本地文件"
        hidden={ready && !source && maximized !== 'input'}
      />
      {ready &&
        !maximized &&
        (!current ? (
          <section className="report-card">
            <p>没有可绘制的要素。请核对 GeoJSON 的几何类型和坐标。</p>
          </section>
        ) : (
          <div className={'gm-desk ' + (view === 'list' ? 'gm-list-only' : '')}>
            {view === 'map' && <KeyPanel compact={desk.width<=790} features={features} current={current} select={select} />}
            <section className="report-card gm-main" tabIndex={-1} ref={map} aria-label="地图与检查">
              <header className="rp-line">
                <SegmentedControl
                  label="地图展示方式"
                  value={view}
                  options={[
                    { value: 'map', label: '地图' },
                    { value: 'list', label: '要素清单' },
                  ]}
                  onChange={(value) => show(value)}
                />
                <span className="gm-selection" role="status">
                  当前要素　{current.number} · {current.title || current.type}
                </span>
                {features.length > batchSize && (
                  <label className="gm-jump">
                    定位
                    <input
                      type="number"
                      aria-label="按序号定位"
                      max={features.length}
                      min={1}
                      aria-invalid={!valid}
                      value={draft ?? index + 1}
                      onChange={(event) => edit(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && valid) {
                          event.preventDefault();
                          select(+(draft ?? index + 1) - 1);
                          edit(undefined);
                        }
                        if (event.key === 'Escape') {
                          event.preventDefault();
                          event.stopPropagation();
                          edit(undefined);
                        }
                      }}
                    />
                    <button
                      className="text-button"
                      disabled={!valid}
                      onClick={() => {
                        select(+(draft ?? index + 1) - 1);
                        edit(undefined);
                      }}
                    >
                      前往
                    </button>
                    {!valid && <span data-state="issue">1–{features.length}</span>}
                  </label>
                )}
                {view === 'map' && (
                  <div className="rp-line rp-end gm-scale">
                    <button
                      className="text-button"
                      disabled={zoom === 100}
                      aria-label="缩小地图"
                      onClick={() => scale(zoom - 25)}
                    >
                      −
                    </button>
                    <input
                      type="range"
                      min="100"
                      max="400"
                      step="25"
                      aria-label="地图缩放"
                      value={zoom}
                      onChange={(event) => scale(+event.target.value)}
                    />
                    <button
                      className="text-button"
                      disabled={zoom === 400}
                      aria-label="放大地图"
                      onClick={() => scale(zoom + 25)}
                    >
                      +
                    </button>
                    <output>{zoom}%</output>
                    <button className="text-button" onClick={() => scale(100)}>
                      全图
                    </button>
                  </div>
                )}
              </header>
              {view === 'map' ? (
                <>
                  <MapCanvas features={features} index={index} zoom={zoom} choose={select} />
                  <Metrics feature={current} />
                  {features.length > batchSize && (
                    <footer>
                      可选第 {first}–{last} 项。灰色为全部要素的空间范围。
                    </footer>
                  )}
                </>
              ) : (
                <FeatureList features={features} current={current} select={select} />
              )}
            </section>
          </div>
        ))}
    </Frame>
  );
}
