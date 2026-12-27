import { modShortcut } from 'devkit:platform-keys';
import FloatingDetails from 'devkit:FloatingDetails';
import { TextArea, TextInput } from 'devkit:TextControl';
import type { Notify } from 'devkit:ToastStack';
import type { ReactNode } from 'react';
import { copyText } from 'devkit:motion-primitives';
import { MotionButton, MotionPresence } from 'devkit:Motion';
import { useEffect, useMemo, useRef, useState } from 'devkit:react';
import { ArrowRight, FlaskConical, Square, Upload, Undo2 } from 'devkit:icons';
import SegmentedControl from 'devkit:SegmentedControl';
import type { Options } from 'devkit:tools';
import type { Task } from 'devkit:workbench';
import { geoDefaults, geoSample, geoSignature } from '../geo-config';
import type { GeoMode } from '../geo-config';
import { issueSelection, readGeoCache } from './results';
import { coordinateInput, splitCoordinatePair } from '../geography';
import { Compass, Disclosure, Selection, Precision, orders } from './GeoFields';
import { Point, Extracted, CoordinateExport, Distance } from './GeoResults';
import type { GeoIssue, GeoPoint } from './results';
import { readText, saveText } from 'devkit:files';

type Props = {
  headingActions?: ReactNode;
  task: Task;
  onEdit: (patch: Partial<Task>) => void;
  onRun: () => void;
  onCancel: () => void;
  onNotice: Notify;
};
const actions = { convert: '转换坐标', circle: '计算圆周点', extract: '提取坐标', inverse: '计算距离与方位' };
const statuses = {
  idle: '等待处理',
  running: '正在处理',
  success: '已完成',
  error: '处理失败',
  stale: '参数已修改',
  cancelled: '已取消',
};

function ReviewIssues({
  issues,
  current,
  locate,
}: {
  issues: GeoIssue[];
  current: boolean;
  locate: (issue: GeoIssue) => void;
}) {
  const [page, setPage] = useState(0);
  const pager = useRef<HTMLDivElement>(null);
  useEffect(() => setPage(0), [issues]);
  useEffect(() => {
    const controls = pager.current;
    controls?.parentElement?.scrollTo({ top: 0 });
    // The page-turn button becomes disabled at either boundary. Keep Escape in the popover.
    if (
      controls?.closest('details[open]') &&
      (!controls.contains(document.activeElement) || document.activeElement?.matches(':disabled'))
    )
      controls.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true });
  }, [page, issues]);
  const floating = issues.length > 4;
  const IssueDetails = floating ? FloatingDetails : 'details';
  const title = `待核对 ${issues.length} 项`;
  const first = issues[0];
  return (
    <IssueDetails className="geo-issues" {...(floating ? { panelTitle: title } : {})}>
      <summary>
        <strong>{title}</strong> · 不参与复制和导出
        <span className="geo-review-lead">
          第 {first.line} 行 · {first.reason}
        </span>
        <code className="geo-review-lead">{first.source}</code>
      </summary>
      {issues.length > 100 && (
        <div ref={pager} className="geo-issue-pager">
          <button type="button" className="text-button" disabled={!page} onClick={() => setPage(page - 1)}>
            上一页问题
          </button>
          <span>
            {page + 1} / {Math.ceil(issues.length / 100)} 页
          </span>
          <button
            type="button"
            className="text-button"
            disabled={(page + 1) * 100 >= issues.length}
            onClick={() => setPage(page + 1)}
          >
            下一页问题
          </button>
        </div>
      )}
      <div className={floating ? 'geo-issue-list' : 'geo-issue-list disclosure-scroll'}>
        {issues.slice(page * 100, page * 100 + 100).map((issue, i) => (
          <div className="geo-issue" key={i}>
            <div>
              <strong>
                第 {issue.line} 行 · {issue.reason}
              </strong>
              <button
                type="button"
                className="text-button"
                disabled={!current}
                aria-label={`定位原文第 ${issue.line} 行`}
                onClick={(event) => {
                  const details = event.currentTarget.closest('details');
                  if (details && floating) details.open = false;
                  locate(issue);
                }}
              >
                定位原文
              </button>
            </div>
            <code>{issue.source}</code>
          </div>
        ))}
      </div>
    </IssueDetails>
  );
}

export default function GeoWorkbench({ headingActions, task, onEdit, onRun, onCancel, onNotice }: Props) {
  const o = { ...geoDefaults, ...task.options },
    mode = o.mode as GeoMode,
    busy = task.status === 'running';
  const [feedback, show] = useState<{ text: string }>();
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => show(undefined), 2500);
    return () => window.clearTimeout(timer);
  }, [feedback]);
  useEffect(() => show(undefined), [mode, task.input, task.options, task.output]);
  const notifyResult: Notify = (text, kind) => {
    if (kind === 'error') onNotice(text, kind);
    else show({ text });
  };
  const [paste, setPaste] = useState(false);
  const pasteButton = useRef<HTMLButtonElement>(null);
  const pairField = useRef<HTMLInputElement>(null);
  const [pairInput, setPairInput] = useState(''),
    [page, setPage] = useState(0),
    [undo, setUndo] = useState<Task | null>(null);
  const panel = useRef<HTMLElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const cache = useMemo(() => readGeoCache(task.output), [task.output]);
  const result = cache[mode];
  const current =
    !!result &&
    task.elapsed !== null &&
    result.signature === geoSignature(task.input, o) &&
    !['running', 'error', 'cancelled'].includes(task.status);
  const ready = current && !!result?.points.length;
  const reviewOnly = current && mode === 'extract' && !ready && !!result.issues.length;
  const status = current ? 'success' : task.status === 'success' ? 'idle' : task.status;
  // Changing modes or display precision must not lose the current source page.
  useEffect(() => setPage(0), [cache.extract?.signature]);
  useEffect(() => {
    if (paste) pairField.current?.focus();
  }, [paste]);
  function closePaste() {
    setPaste(false);
    pasteButton.current?.focus();
  }

  function locateIssue(issue: GeoIssue) {
    const field = input.current;
    if (!current || !field) return;
    const range = issueSelection(field.value, issue);
    if (!range) return;
    field.focus({ preventScroll: true });
    field.setSelectionRange(...range);
    if (field.scrollHeight > field.clientHeight) {
      // Chromium may keep the previous scroll position after setSelectionRange.
      // Measure the wrapped prefix without editing the input or its undo history.
      const prefix = document.createElement('textarea');
      prefix.className = 'geo-scroll-probe';
      prefix.style.width = field.offsetWidth + 'px';
      prefix.value = field.value.slice(0, range[0] + 1);
      field.after(prefix);
      field.scrollTop = prefix.scrollHeight - field.clientHeight / 2;
      prefix.remove();
    }
    field.scrollIntoView({ block: 'center' });
  }

  function update(patch: Options) {
    onEdit({ options: { ...task.options, ...patch } });
  }
  async function copy(text: string) {
    try {
      await copyText(text);
      notifyResult('已复制坐标', 'success');
    } catch {
      onNotice('剪贴板不可用，请选中结果后手动复制。', 'error');
    }
  }
  function sample() {
    setUndo(task);
    if (mode === 'extract') onEdit({ input: geoSample, fileName: undefined, encoding: undefined });
    else if (mode === 'inverse') update({ sourcePair: '116.3913,39.9075', targetPair: '121.4737,31.2304' });
    else if (mode === 'circle') update({ centerLon: '116.3913', centerLat: '39.9075', radius: '1000', unit: 'm' });
    else update({ lon: '东经116度23分28.68秒', lat: '北纬39度54分27秒' });
  }
  async function load(source?: File) {
    if (!source) return;
    try {
      const { text, encoding } = await readText(source);
      if (mode !== 'inverse' && text.length > 300_000) throw new Error('文本提取最多支持 300,000 字符。');
      setUndo(task);
      if (mode === 'inverse') update({ sourcePair: text });
      else onEdit({ input: text, fileName: source.name, encoding });
    } catch (error) {
      onNotice((error as Error).message, 'error');
    }
  }
  const field = (key: string, label: string, placeholder?: string) => (
    <label className="geo-field">
      <span>{label}</span>
      <TextInput
        aria-label={label}
        value={o[key]}
        placeholder={placeholder}
        disabled={busy}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => update({ [key]: e.target.value })}
      />
    </label>
  );
  function usePoint(point: GeoPoint, target: 'convert' | 'circle') {
    const fields = coordinateInput(point);
    requestAnimationFrame(() =>
      panel.current?.querySelector<HTMLInputElement>('.geo-input-grid .geo-field input')?.focus(),
    );
    setUndo(task);
    update(
      target === 'circle'
        ? { mode: target, centerLon: fields.lon, centerLat: fields.lat }
        : { mode: target, ...fields },
    );
  }
  const single = mode === 'convert' || mode === 'circle';
  const latFirst = o.inputOrder === 'lat-lon';
  const settings = { options: o, update, busy };
  const resultProps = { settings, ready, copy, usePoint };
  const applyPair = (raw: string) => {
    try {
      const p = splitCoordinatePair(raw, o.inputOrder);
      setUndo(task);
      update(mode === 'circle' ? { centerLon: p.lon, centerLat: p.lat } : p);
      setPairInput('');
      closePaste();
    } catch (error) {
      onNotice((error as Error).message, 'error');
    }
  };
  const center = mode === 'circle';
  const lon = center ? 'centerLon' : 'lon',
    lat = center ? 'centerLat' : 'lat';
  const geoField = (axis: string) =>
    axis === lon
      ? field(lon, center ? '圆心经度' : '经度', '116.3913 或 116°23′28.68″E')
      : field(lat, center ? '圆心纬度' : '纬度', '39.9075 或 39°54′27″N');
  const importFile = (
    <>
      <button className="file-pick-button" disabled={busy} onClick={() => file.current?.click()}>
        <Upload size={14} />
        {mode === 'inverse' ? '读取文件' : '导入文本'}
      </button>
      <input
        hidden
        type="file"
        ref={file}
        aria-label="导入坐标文本"
        accept={mode === 'extract' ? '.txt,.csv,.tsv,.log,.md' : undefined}
        onChange={(e) => {
          void load(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </>
  );
  const inputOrder = <Selection {...settings} field="inputOrder" label="原文无标识时的顺序" choices={orders} />;
  const origin = mode === 'inverse' && o.lon.trim() && o.lat.trim() ? `${o.lon},${o.lat}` : task.input;
  const outputLabel =
    mode === 'inverse' ? '测地线反算' : mode === 'extract' ? '已识别' : center ? '圆周点' : '坐标对';
  const point = ready ? result.points[0] : undefined;
  const numbered = useMemo(() => {
    if (mode !== 'extract' || !task.input) return '';
    const lines = task.input.match(/\r\n?|\n/g)?.length ?? 0;
    return lines > 5000 ? '' : Array.from({ length: lines + 1 }, (_, idx) => idx + 1).join('\n');
  }, [mode, task.input]);
  const gutter = useRef<HTMLPreElement>(null);
  return (
    <div className="text-workbench geo-workbench workflow-geography" data-tool="geo-coordinates">
      <header className="geo-toolbar geo-inline">
        <SegmentedControl
          label="经纬度功能"
          value={mode}
          disabled={busy}
          options={[
            { value: 'convert', label: '格式转换' },
            { value: 'circle', label: '圆周点计算' },
            { value: 'extract', label: '文本提取' },
            { value: 'inverse', label: '距离与方位' },
          ]}
          onChange={(value) => {
            setPaste(false);
            update({ mode: value });
          }}
        />
        <span role="status" className={`task-status status-${status}${reviewOnly ? ' geo-review-only' : ''}`}>
          <span />
          {reviewOnly ? '请核对原文' : statuses[status]}
          {current && task.elapsed !== null && ` · ${task.elapsed} ms`}
        </span>
        <div className="geo-inline geo-heading-actions">
          {mode !== 'inverse' && <Precision {...settings} />}
          <div className="editor-footer">
            <button disabled={busy} onClick={sample}>
              <FlaskConical size={14} />
              示例
            </button>
          </div>
          {headingActions}
        </div>
      </header>
      <MotionPresence kind="panel" present={!!task.error}>
        {task.error && (
          <div className="task-error" role="alert">
            {task.error}
          </div>
        )}
      </MotionPresence>
      <div className="geo-columns">
        <section ref={panel} className="geo-panel geo-input" aria-label="坐标输入">
          <div className="geo-inline geo-section-title">
            <h2>{single ? (center ? '圆心坐标' : '坐标输入') : mode === 'inverse' ? '起点与终点' : '输入文本'}</h2>
            {undo && (
              <button
                className="text-button"
                disabled={busy}
                title="撤销填入、示例或导入"
                onClick={() => {
                  onEdit({
                    input: undo.input,
                    options: undo.options,
                    fileName: undo.fileName,
                    encoding: undo.encoding,
                  });
                  setUndo(null);
                  closePaste();
                }}
              >
                <Undo2 size={14} />
                撤销
              </button>
            )}
            {single && (
              <button
                ref={pasteButton}
                className="text-button"
                aria-expanded={paste}
                disabled={busy}
                onClick={() => setPaste(!paste)}
              >
                粘贴坐标对
              </button>
            )}
            {mode === 'extract' && task.fileName && <span className="geo-filename">{task.fileName}</span>}
            {mode === 'inverse' && origin.trim() && (
              <button
                className="text-button"
                disabled={busy}
                onClick={() => {
                  setUndo(task);
                  update({ sourcePair: origin });
                }}
              >
                使用当前输入
              </button>
            )}
          </div>
          {single ? (
            <div className="geo-single">
              <div className="geo-input-grid">
                {inputOrder}
                {paste && (
                  <div className="geo-inline geo-paste-pair">
                    <TextInput
                      ref={pairField}
                      aria-label="粘贴坐标对"
                      value={pairInput}
                      disabled={busy}
                      placeholder={latFirst ? '39.9075, 116.3913' : '116.3913, 39.9075'}
                      onChange={(e) => setPairInput(e.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                          event.preventDefault();
                          event.stopPropagation();
                          closePaste();
                        }
                        if (
                          event.key === 'Enter' &&
                          !event.metaKey &&
                          !event.ctrlKey &&
                          !event.nativeEvent.isComposing
                        ) {
                          event.preventDefault();
                          applyPair(pairInput);
                        }
                      }}
                    />
                    <button
                      className="secondary-button"
                      disabled={busy || !pairInput.trim()}
                      onClick={() => applyPair(pairInput)}
                    >
                      填入经纬字段
                    </button>
                  </div>
                )}
                {geoField(latFirst ? lat : lon)}
                {geoField(latFirst ? lon : lat)}
              </div>
              <Compass lon={o[lon]} lat={o[lat]} />
            </div>
          ) : mode === 'inverse' ? (
            <>
              {(['sourcePair', 'targetPair'] as const).map((key) => (
                <label key={key} className="geo-field geo-vertical">
                  {key === 'sourcePair' ? '起点' : '终点'}（经度,纬度）
                  <TextArea
                    value={o[key]}
                    aria-label={key === 'sourcePair' ? '起点（经度,纬度）' : '终点（经度,纬度）'}
                    rows={2}
                    disabled={busy}
                    placeholder={key === 'sourcePair' ? '116.3913,39.9075' : '121.4737,31.2304'}
                    onChange={(event) => update({ [key]: event.target.value })}
                  />
                </label>
              ))}
              <div className="geo-inline">
                {importFile}
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => update({ sourcePair: o.targetPair, targetPair: o.sourcePair })}
                >
                  交换起终点
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="geo-field geo-source-edit">
                {numbered && (
                  <pre aria-hidden="true" ref={gutter}>
                    {numbered}
                  </pre>
                )}
                <TextArea
                  ref={input}
                  aria-label="包含度分秒坐标的文本"
                  value={task.input}
                  disabled={busy}
                  rows={4}
                  spellCheck={false}
                  wrap="off"
                  onScroll={(event) => {
                    if (gutter.current) gutter.current.scrollTop = event.currentTarget.scrollTop;
                  }}
                  placeholder="点位：东经116度23分28.68秒，北纬39度54分27秒"
                  onChange={(e) => onEdit({ input: e.target.value })}
                />
              </div>
              <div className="geo-extract-options">
                <Selection
                  {...settings}
                  field="dedupe"
                  label="重复点"
                  choices={[
                    ['off', '保留重复点'],
                    ['on', '按未舍入坐标去重'],
                  ]}
                />
                {importFile}
                <span className="geo-count">
                  {task.input.length.toLocaleString()} / 300,000 字符 · 最多 5,000 对
                </span>
              </div>
            </>
          )}
          {center && (
            <>
              <div className="geo-inline geo-radius">
                {field('radius', '半径', '例如 1000')}
                <Selection
                  {...settings}
                  field="unit"
                  label="半径单位"
                  choices={[
                    ['m', '米'],
                    ['km', '千米'],
                  ]}
                />
                <Selection
                  {...settings}
                  field="direction"
                  label="方向"
                  choices={[
                    ['north', '正北 · 0°'],
                    ['east', '正东 · 90°'],
                    ['south', '正南 · 180°'],
                    ['west', '正西 · 270°'],
                    ['all', '全部四方向'],
                  ]}
                />
              </div>
              <div className="geo-inline">
                <Selection
                  {...settings}
                  field="algorithm"
                  label="圆周算法"
                  choices={[
                    ['ellipsoid', '椭球测地线 · WGS84'],
                    ['sphere', '球面大圆 · 平均半径'],
                  ]}
                />
                <Disclosure summary="算法说明">
                  <small>
                    {o.algorithm === 'ellipsoid'
                      ? 'WGS84 参考椭球 · Karney 算法。请使用 WGS84 圆心坐标。'
                      : '球面半径 6,371,008.8 米。结果与椭球模型可能不同。'}
                    半径 0～10,000 km。正东、正西的终点纬度可能变化，不自动转换高德或百度坐标。
                  </small>
                </Disclosure>
              </div>
            </>
          )}
          <div className="geo-inline geo-run-row">
            {mode === 'extract' && inputOrder}
            {busy && (
              <button className="secondary-button" onClick={onCancel}>
                <Square size={13} />
                取消
              </button>
            )}
            <MotionButton
              trackBusy
              outcome={task.status === 'success' ? 'success' : task.status === 'error' ? 'error' : ''}
              busy={busy}
              className="run-button"
              disabled={busy}
              onClick={onRun}
            >
              <ArrowRight size={15} />
              {busy ? '正在处理' : actions[mode]}
              <kbd>{modShortcut('↵')}</kbd>
            </MotionButton>
          </div>
        </section>
        <section className="geo-panel geo-output" aria-label="坐标结果">
          <div className="geo-inline geo-result-heading geo-section-title">
            <h2>
              {outputLabel}
              {mode === 'extract' && result && ` ${result.points.length} 对坐标`}
            </h2>
            {mode === 'extract' && <span>{o.representation === 'decimal' ? '十进制度' : '度分秒'}</span>}
            {feedback && (
              <span role="status" className="geo-feedback">
                {feedback.text}
              </span>
            )}
            {!!result?.removed && <small>已去重 {result.removed} 对</small>}
            {point && mode === 'convert' && (
              <button className="text-button" onClick={() => usePoint(point, 'circle')}>
                用作圆心
              </button>
            )}
            {result && !current && <span>保留上次结果，重新处理后可复制。</span>}
          </div>
          {mode === 'extract' && !!result?.issues.length && (
            <ReviewIssues issues={result.issues} current={current} locate={locateIssue} />
          )}
          {mode === 'inverse' ? (
            <Distance ready={current} copy={copy} onNotice={notifyResult} distance={result?.distance} />
          ) : (
            <>
              {result?.points.length ? (
                mode === 'extract' ? (
                  <Extracted
                    {...resultProps}
                    points={result.points}
                    page={page}
                    setPage={setPage}
                    locate={(item) => locateIssue({ line: item.line ?? 1, source: item.source ?? '', reason: '' })}
                  />
                ) : (
                  <div className="geo-point-grid">
                    {result.points.map((item, i) => (
                      <Point {...resultProps} key={i} point={item} />
                    ))}
                  </div>
                )
              ) : (
                <p className="preview-note">
                  {!result
                    ? mode === 'extract'
                      ? '在原文中提取成对的度分秒坐标。无方向标识时按指定顺序识别。'
                      : '填写十进制度、度分秒或载入示例。格式转换保留原坐标基准。'
                    : result.issues.length
                      ? '展开待核对项，点「定位原文」检查对应内容。修改后请重新提取。'
                      : '未识别到完整的度分秒坐标对。请将经度和纬度放在一起，例如东经116度23分28.68秒，北纬39度54分27秒。'}
                </p>
              )}
              <CoordinateExport {...resultProps} points={result?.points ?? []} onNotice={notifyResult} />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
