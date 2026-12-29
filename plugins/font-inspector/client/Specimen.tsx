import { useMemo, useState, useEffect, useRef } from 'devkit:react';
import { TextInput } from 'devkit:TextControl';
import { FileFrame, Export } from '../../../tool-ui/FileReports';
import { csvRows } from '../../../tool-ui/RecordGrid';
import type { FileDesk } from '../../../tool-ui/tool-types';
import { example, sampleRuns, scale, type FontDetails } from '../preview';

type Desk = FileDesk<FontDetails>;
type Count = 4 | 6 | 8;
const countFor = (width: number): Count => (width >= 1370 ? 8 : width >= 950 ? 6 : 4);

function useLocalFace(file?: File) {
  const [loaded, set] = useState<{ file: File; name?: string }>();
  useEffect(() => {
    if (!file) {
      set(undefined);
      return;
    }
    if (typeof FontFace === 'undefined' || file.size > 128 * 1024 * 1024) {
      set({ file });
      return;
    }
    let active = true;
    let face: FontFace | undefined;
    const name = 'devkit-font-' + crypto.randomUUID();
    void file
      .arrayBuffer()
      .then((bytes) => new FontFace(name, bytes).load())
      .then((f) => {
        if (!active) return;
        document.fonts.add(f);
        face = f;
        set({ file, name });
      })
      .catch(() => {
        if (active) set({ file });
      });
    return () => {
      active = false;
      if (face) document.fonts.delete(face);
    };
  }, [file]);
  return loaded?.file === file ? loaded : undefined;
}

function PropertyList({ rows }: { rows: string[][] }) {
  const names = new Set(rows.map(([group]) => group));
  return (
    <div className="ft-groups">
      {[...names].map((name) => (
        <details key={name}>
          <summary>{name}</summary>
          <dl>
            {rows
              .filter((r) => r[0] === name)
              .map(([, key, value], i) => (
                <div key={i}>
                  <dt>{key}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
        </details>
      ))}
    </div>
  );
}
function Properties({ desk, family }: { desk: Desk; family?: string }) {
  const rows = useMemo(() => csvRows(desk.report?.rows ?? '').slice(1), [desk.report?.rows]);
  const values = new Map(rows.map(([, key, value]) => [key, value]));
  const label = values.get('首选家族名') || values.get('字体家族 (Family)') || desk.file?.name;
  const weight = values.get('字重 (OS/2 Weight)') || values.get('字重/样式 (Subfamily)');
  const groups = rows.map(([group, key, value]) => [/^版权|^许可证/.test(key) ? '授权' : group, key, value]);
  const count = (key: string) => (values.has(key) ? Number(values.get(key)).toLocaleString() : '未核实');
  return (
    <section className="report-card ft-info">
      <header className="fr-controls">
        <h2>{label}</h2>
        {weight && <span>{weight}</span>}
      </header>
      {family && <p style={{ fontFamily: family }}>Aa</p>}
      <dl className="ft-metrics">
        <div>
          <dt>格式</dt>
          <dd>{values.get('格式')}</dd>
        </div>
        <div>
          <dt>文件大小</dt>
          <dd>{values.get('文件大小')}</dd>
        </div>
        <div>
          <dt>字形总数</dt>
          <dd>{count('字形总数 (numGlyphs)')}</dd>
        </div>
        <div>
          <dt>Unicode 码点</dt>
          <dd>{count('映射 Unicode 码点总数')}</dd>
        </div>
      </dl>
      <Export desk={desk} label="导出字体信息" />
      <PropertyList rows={groups} />
    </section>
  );
}
export function Specimen(desk: Desk) {
  const { file, report, options, option } = desk;
  const face = useLocalFace(file);
  const [size, resize] = useState(28);
  const [weight, weigh] = useState(400);
  const [ladder, compare] = useState(true);
  const [count, setCount] = useState<Count>();
  const [fit, choose] = useState<Count>(8);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => choose(countFor(entry.contentRect.width)));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [file]);
  const text = options.previewText ?? example;
  const preview = useMemo(() => sampleRuns(text, report?.details?.ranges), [text, report]);
  const family = face?.name ? '"' + face.name + '", sans-serif' : undefined;
  const sizes = ladder ? scale[count ?? fit] : [size];
  const missing = preview.runs.some((item) => item.fallback);
  return (
    <FileFrame desk={desk} accept=".ttf,.otf,.woff,.woff2,.ttc" source="字体文件" action="检查字体">
      {file && (
        <div className="ft-view" ref={box} data-checked={!!report}>
          {report && <Properties desk={desk} family={family} />}
          <section className="report-card ft-preview">
            <header className="fr-controls">
              <div className="ft-modes">
                <button
                  type="button"
                  className="text-button"
                  aria-pressed={!ladder}
                  onClick={() => compare(false)}
                >
                  自定字号
                </button>
                <button type="button" className="text-button" aria-pressed={ladder} onClick={() => compare(true)}>
                  字号阶梯
                </button>
              </div>
              {ladder && (
                <select
                  aria-label="阶梯行数"
                  value={count ?? ''}
                  onChange={(e) => setCount(e.target.value ? (Number(e.target.value) as Count) : undefined)}
                >
                  <option value="">自动 · {fit} 行</option>
                  {[8, 6, 4].map((n) => (
                    <option key={n} value={n}>
                      {n} 行
                    </option>
                  ))}
                </select>
              )}
              <span className="ft-legend">
                {!face?.name || !report?.details?.ranges ? (
                  '覆盖未核实，样张可能使用系统字体'
                ) : missing ? (
                  <>
                    <u>下划线</u> 标出此字体未覆盖的字符，浏览器可能改用系统字体
                  </>
                ) : (
                  '未发现明显缺字，实际显示以浏览器为准'
                )}
              </span>
            </header>
            <div className="ft-control">
              <TextInput
                type="text"
                aria-label="自定义预览样字"
                value={text}
                placeholder={example}
                onChange={(e) => option('previewText', e.target.value)}
              />
              <div className="ft-note">
                <span>
                  {preview.limited ? '预览前 256 个字符，原输入保留' : preview.count + ' 个字符 · 最多预览 256 个'}
                </span>
                <span>字重由浏览器匹配或合成</span>
              </div>
            </div>
            {!face ? (
              <p role="status" className="ft-feedback">
                正在读取样字…
              </p>
            ) : !face.name ? (
              <p role="status" className="ft-feedback">
                此字体无法在当前浏览器中预览，仍可检查和导出文件信息。
              </p>
            ) : !text ? (
              <p className="ft-feedback">输入样字以预览。</p>
            ) : (
              <div className="font-preview-waterfall" tabIndex={0} role="region" aria-label="字体样张">
                {sizes.map((px) => (
                  <div key={px}>
                    <span>{px} px</span>
                    <p style={{ fontFamily: family, fontWeight: weight, fontSize: px }}>
                      {preview.runs.map((part, i) =>
                        part.fallback ? (
                          <u key={i} title="当前字体未覆盖，可能使用系统字体">
                            {part.text}
                          </u>
                        ) : (
                          part.text
                        ),
                      )}
                    </p>
                  </div>
                ))}
              </div>
            )}
            <footer className="ft-controls">
              <label>
                字号
                <input
                  type="range"
                  min={12}
                  max={96}
                  aria-label="预览字号"
                  value={size}
                  onChange={(e) => {
                    resize(+e.target.value);
                    compare(false);
                  }}
                />
                <span>{size} px</span>
              </label>
              <label>
                字重
                <input
                  type="range"
                  min={100}
                  max={900}
                  step={100}
                  aria-label="预览字重"
                  value={weight}
                  onChange={(e) => weigh(+e.target.value)}
                />
                <span>{weight}</span>
              </label>
            </footer>
          </section>
        </div>
      )}
    </FileFrame>
  );
}
