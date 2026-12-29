import { useLayoutEffect, useState } from 'devkit:react';
import type { FileDesk } from '../../../tool-ui/tool-types';
import type { DiffDetails } from '../contour';
import {
  CopyInfo,
  definition,
  Execute,
  Guide,
  Messages,
  rangeField,
  SaveImage,
  Source,
  useRaster,
} from './ImageBase';
import { ImageCompare, type CompareMode } from './ImageCompare';
import { dimensions, pixelStats } from './image-view';

const tool = definition('pixel-diff');
const tolerance = { key: 'tolerance', label: '色差容差', default: '0.10', min: 0, max: 1 };

function PixelCount({
  data,
  checked,
  change,
  heat,
}: {
  data: DiffDetails;
  checked: boolean;
  change(v: boolean): void;
  heat: boolean;
}) {
  const { width, height, different } = data;
  const { percent, same, text } = pixelStats(width, height, different);
  return (
    <aside className="im-card im-stat" aria-label="差异摘要">
      <h2>差异摘要</h2>
      <div
        className="im-ring"
        style={{ backgroundImage: 'conic-gradient(var(--warning) ' + percent + '%,var(--line) 0)' }}
      >
        <div aria-live="polite">
          <strong>{percent.toFixed(2)}%</strong>
          <span>{different.toLocaleString('zh-CN')} 个不同像素</span>
        </div>
      </div>
      <dl>
        <div>
          <dt>相同像素</dt>
          <dd>{same.toLocaleString('zh-CN')} px</dd>
        </div>
        <div>
          <dt>图像尺寸</dt>
          <dd>{dimensions(data)}</dd>
        </div>
      </dl>
      <label className="im-row im-check">
        <input
          type="checkbox"
          checked={checked && !heat}
          disabled={!different || heat}
          onChange={(e) => change(e.target.checked)}
        />
        显示热图轮廓
      </label>
      <CopyInfo label="复制差异统计" content={text} />
    </aside>
  );
}

export function Difference(desk: FileDesk<DiffDetails>) {
  const { images, options, option, busy } = desk;
  const data = images?.details;
  const slider = rangeField(desk, tolerance, 0.01);
  const [mode, setMode] = useState<CompareMode>('swipe');
  const [contour, setContour] = useState(false);
  const left = useRaster(desk.file),
    right = useRaster(desk.right);
  const heat = useRaster(images?.files[0]?.blob),
    edge = useRaster(data?.edge);
  // Clear presentation changes on a new analysis without retaining the old image Blobs.
  useLayoutEffect(() => {
    setMode('swipe');
    setContour(false);
  }, [data]);
  const mismatch =
    left?.size && right?.size && (left.size.width !== right.size.width || left.size.height !== right.size.height);
  const issue = left?.error || right?.error || (mismatch ? '图片尺寸不同，换成同尺寸截图后再比较。A ' + dimensions(left.size) + ' · B ' + dimensions(right.size) : undefined);
  return (
    <div className="im-desk im-pixel">
      <div className="im-pair">
        <div className="im-card im-sourcebar">
          <Source label="A 原图" asset={left} desk={desk} pair />
        </div>
        <div className="im-card im-sourcebar">
          <Source label="B 对照图" asset={right} desk={desk} other />
        </div>
      </div>
      <header className="im-card im-sourcebar im-row">
        {desk.file && desk.right && (
          <button type="button" className="secondary-button" disabled={busy} onClick={() => {
            desk.pick(desk.right);
            desk.pick(desk.file, true);
          }}>交换 A、B</button>
        )}
        {slider.control}
        <label className="im-check im-row">
          <input
            type="checkbox"
            disabled={busy}
            checked={options.aa === 'on'}
            onChange={(e) => option('aa', e.target.checked ? 'on' : 'off')}
          />
          计入抗锯齿像素
        </label>
        <div className="im-row im-end">
          <Execute desk={desk} tool={tool} disabled={!desk.right || !slider.valid || !!issue} />
          <SaveImage desk={desk}>下载差异热图</SaveImage>
        </div>
        <Guide desk={desk} tool={tool}>
          <p>两张图片需同尺寸。容差越小，差异判断越严格。修改阈值后重新比较，视图和轮廓不影响热图文件。</p>
        </Guide>
      </header>
      <Messages desk={desk} error={issue || heat?.error || edge?.error} />
      {left?.url && (
        <div className={'im-layout' + (!data ? ' im-wide' : '')}>
          <ImageCompare
            left={left}
            right={right}
            title="图像对照"
            caption="对照图"
            heat={heat}
            edge={contour ? edge : undefined}
            mode={mode}
            changeMode={setMode}
          />
          {data && <PixelCount data={data} checked={contour} heat={mode === 'heat'} change={setContour} />}
        </div>
      )}
    </div>
  );
}
