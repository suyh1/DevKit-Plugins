import { useId } from 'devkit:react';
import type { FileDesk } from '../../../tool-ui/tool-types';
import {
  definition,
  Execute,
  Format,
  Guide,
  Messages,
  rangeField,
  SaveImage,
  Source,
  useRaster,
} from './ImageBase';
import { ImageCompare } from './ImageCompare';
import { bytes, version } from './image-view';

const tool = definition('image-compress');
const format = tool.fields.find((field) => field.key === 'format')!;
const quality = tool.fields.find((field) => field.key === 'quality')!;
export function Compression(desk: FileDesk) {
  const { file, images, selected = 0, selectResult } = desk;
  const name = useId();
  const requested = desk.options.format ?? format.default;
  const choice = format.entries?.find(([value]) => value === requested) ?? format.entries![0];
  const slider = rangeField(desk, quality);
  const hide = quality.hideWhen?.key === 'format' && quality.hideWhen.value === choice[0];
  const chosen = images?.files[selected];
  const left = useRaster(file),
    right = useRaster(chosen?.blob);
  return (
    <div className="im-desk im-compression">
      <header className="im-row im-card im-sourcebar">
        <Source label="原始图片" asset={left} desk={desk} />
        <div className="im-row file-options">
          <Format field={format} value={choice[0]} desk={desk} />
          {!hide && slider.control}
        </div>
        <Execute desk={desk} tool={tool} disabled={(!hide && !slider.valid) || !!left?.error} />
        <Guide tool={tool} desk={desk}>
          <p>切换版本保留分界位置。修改质量或格式后需重新压缩。JPEG 的透明区域填充白色。</p>
        </Guide>
      </header>
      <Messages desk={desk} error={left?.error || right?.error} />
      {left?.url && file && (
        <div className={'im-layout' + (!images ? ' im-wide' : '')}>
          <ImageCompare left={left} right={right} title="图像对照" caption="压缩版" />
          {images && chosen && (
            <aside className="im-card im-versions" aria-label="压缩版本">
              <header className="im-row">
                <h2>{choice[1]} 版本</h2>
                <span className="im-end">{images.files.length} 项</span>
              </header>
              <div className="im-choices" role="radiogroup" aria-label="选择压缩版本">
                {images.files.map(({ name: fileName, blob }, i) => {
                  const v = version(fileName, file.size, blob.size);
                  return (
                    <label className="im-version" key={fileName} data-selected={i === selected || undefined}>
                      <input
                        type="radio"
                        name={name}
                        aria-label={v.title}
                        value={i}
                        checked={selected === i}
                        onChange={() => selectResult?.(i)}
                      />
                      <strong>{v.title}</strong>
                      <b>{bytes(blob.size)}</b>
                      <progress max={1} value={Math.min(1, v.ratio)} aria-label={v.title + '剩余体积'} />
                      <small>{v.saving}</small>
                    </label>
                  );
                })}
              </div>
              <footer>
                <div className="im-row im-bytes">
                  <span>原图 {bytes(file.size)}</span>→<strong>副本 {bytes(chosen.blob.size)}</strong>
                </div>
                <strong className="im-filename">{chosen.name}</strong>
                {choice[0] === 'jpeg' && <small>透明区域已填充白色</small>}
                <small>{choice[1]} · {version(chosen.name, file.size, chosen.blob.size).title} · {bytes(chosen.blob.size)}</small>
                <SaveImage desk={desk}>下载所选版本</SaveImage>
              </footer>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
