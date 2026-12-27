import { useEffect, useState } from 'devkit:react';
import type { FileDesk } from '../../../tool-ui/tool-types';
import { jpegInfo } from '../jpeg-privacy';
import { bytes, dimensions, displayedSize, validCopy } from './image-view';
import { definition, Execute, Guide, Messages, rangeField, SaveImage, Source, useRaster } from './ImageBase';
import { ImageCompare } from './ImageCompare';

const tool = definition('jpeg-privacy');
const quality = tool.fields.find((field) => field.key === 'quality')!;
type Inspection = ReturnType<typeof jpegInfo>;

function useInspection(source?: Blob) {
  const [result, setResult] = useState<{ source: Blob; info?: Inspection; error?: string }>();
  useEffect(() => {
    if (!source || (source instanceof File && source.size > 64 * 1024 * 1024)) {
      setResult(undefined);
      return;
    }
    let current = true;
    void source
      .arrayBuffer()
      .then((buffer) => {
        if (current) setResult({ source, info: jpegInfo(buffer) });
      })
      .catch((error) => {
        if (current) setResult({ source, error: error instanceof Error ? error.message : '无法检查 JPEG 头部。' });
      });
    return () => {
      current = false;
    };
  }, [source]);
  return source === result?.source ? result : undefined;
}

function Markers({ info, copy = false }: { info: Inspection; copy?: boolean }) {
  return (
    <section className="im-markers" aria-label={copy ? '副本标记' : '原图标记'}>
      <header className="im-row">
        <h3>{copy ? 'B　清理后' : 'A　原图'}</h3>
        <span className="im-end">
          {copy && info.orientation === 1 ? '方向 1（正常）' : '方向 ' + info.orientation} · {dimensions(info)}
        </span>
      </header>
      {info.orientation > 4 && <p>按方向显示 {dimensions(displayedSize(info))}</p>}
      <p className={info.tags.length ? 'im-found' : undefined}>
        {info.tags.length ? '已识别 ' + info.tags.join('、') : '未发现已识别标记'}
      </p>
    </section>
  );
}

export function PrivateJpeg(desk: FileDesk) {
  const { file, images } = desk;
  const selected = images?.files[desk.selected ?? 0];
  const left = useRaster(file),
    right = useRaster(selected?.blob);
  // Read the copy independently. A result belongs to its Blob and cannot be reused after edits.
  const before = useInspection(file),
    after = useInspection(selected?.blob);
  const source = before?.info,
    copy = after?.info;
  const verified = !!source && !!copy && validCopy(source, copy);
  const problem = before?.error || left?.error;
  const invalidCopy =
    after?.error ||
    right?.error ||
    (source && copy && !verified ? '副本标记、尺寸或方向异常，请重新清理。' : undefined);
  const slider = rangeField(desk, quality);
  return (
    <div className="im-desk im-jpeg">
      <header className="im-row im-card im-sourcebar">
        <Source label="原始 JPEG" accept=".jpg,.jpeg,image/jpeg" desk={desk} asset={left} />
        {source && <span>原图方向 {source.orientation}</span>}
        <div className="im-row file-options">
          <small>重编码可能影响画质和色彩</small>
          {slider.control}
        </div>
        <Execute tool={tool} desk={desk} disabled={!slider.valid || !!problem} />
        <Guide desk={desk} tool={tool}>
          <p>按原图方向生成新的 JPEG，不修改原始文件。拖动分界或按左右键可在同一缩放比例下检查画质。</p>
        </Guide>
      </header>
      <Messages desk={desk} error={problem || invalidCopy} />
      {file && source && left?.url && (
        <div className="im-layout">
          <ImageCompare
            title="画质复核"
            caption="清理后"
            left={left}
            right={right}
            footer={
              <>
                <span>原图 {bytes(file.size)}</span>
                {selected && <span className="im-end">副本 {bytes(selected.blob.size)}</span>}
              </>
            }
          />
          <aside className="im-card im-review" aria-label="JPEG 隐私复查">
            <header className="im-row">
              <h2>JPEG 隐私复查</h2>
              <details className="im-scope">
                <summary>检查范围</summary>
                <p>仅检查 JPEG 头部的 EXIF、GPS、相机信息、缩略图、注释和其他 APP 段，不显示定位值。</p>
              </details>
            </header>
            <Markers info={source} />
            {copy && <Markers info={copy} copy />}
            <section className="im-verdict" role="status">
              {verified && !invalidCopy ? (
                <strong>副本方向、尺寸和标记复查通过</strong>
              ) : selected && !invalidCopy ? (
                <span>正在复查副本头部…</span>
              ) : null}
              <p>图中文字和人脸仍需另行遮挡。</p>
            </section>
            {selected && (
              <footer className="im-download">
                <div className="im-row">
                  <strong className="im-filename">{selected.name}</strong>
                  <small>{bytes(selected.blob.size)}</small>
                </div>
                <SaveImage desk={desk} disabled={!verified || !!invalidCopy}>
                  另存清理副本
                </SaveImage>
              </footer>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
