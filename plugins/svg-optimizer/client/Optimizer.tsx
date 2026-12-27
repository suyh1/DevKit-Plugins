import { useEffect, useMemo, useRef, useState } from 'devkit:react';
import { Download } from 'devkit:icons';
import { SelectMode } from '../../../tool-ui/TextReports';
import { usePan, VectorImage } from '../../../tool-ui/VectorImage';
import type { TextDesk } from '../../../tool-ui/tool-types';
import { compareSvg, savings, type Change, type Comparison } from '../difference';
import { Differences, type Side } from './Differences';

type Mode = 'both' | 'before' | 'after';
type Pan = { x: number; y: number };
const middle = { x: 0.5, y: 0.5 };
const bytes = (n: number) => n.toLocaleString('en-US') + ' B';

function moveTo(el: HTMLDivElement, position: Pan) {
  const left = Math.max(0, el.scrollWidth - el.clientWidth) * position.x;
  const top = Math.max(0, el.scrollHeight - el.clientHeight) * position.y;
  if (Math.abs(left - el.scrollLeft) > 0.75 || Math.abs(top - el.scrollTop) > 0.75) el.scrollTo(left, top);
}

function ImagePanel({
  before,
  open,
  toggle,
  text,
  result,
  zoom,
  border,
  background,
  viewport,
  align,
  trigger,
  position,
}: {
  before: boolean;
  open: boolean;
  toggle(): void;
  text: string;
  result: Comparison;
  zoom: number;
  border: boolean;
  background: string;
  viewport: React.RefObject<HTMLDivElement | null>;
  align(el: HTMLDivElement): void;
  trigger: React.RefObject<HTMLButtonElement | null>;
  position: React.RefObject<Pan>;
}) {
  const label = before ? '原图' : '优化后';
  const pan = usePan();
  const [bounds, measure] = useState({ width: 360, height: 360 });
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) measure({ width: Math.floor(width), height: Math.floor(height) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const ratio = result.box ? result.box.width / result.box.height : 1;
  const width = Math.max(1, (Math.min(bounds.width, bounds.height * ratio) * 0.8 * zoom) / 100);
  const height = Math.max(1, (Math.min(bounds.height, bounds.width / ratio) * 0.8 * zoom) / 100);
  useEffect(() => {
    const el = viewport.current;
    if (el) moveTo(el, position.current);
  }, [width, height, bounds]);
  return (
    <section className={'report-card svo-image' + (before || open ? '' : ' output-card')} tabIndex={-1}>
      <header className="rp-line">
        <h2>{label}</h2>
        <span>{bytes(before ? result.original : result.optimized)}</span>
        <button
          ref={trigger}
          type="button"
          aria-expanded={open}
          className="text-button rp-end"
          aria-label={(open ? '收起' : '核对') + label + '源码'}
          onClick={toggle}
        >
          <span aria-hidden="true">{open ? '⌄' : '›'}</span>
          {open ? '收起源码' : '核对源码'}
        </button>
      </header>
      <div
        ref={viewport}
        className="svo-window"
        style={{ maxHeight: Math.max(165, Math.min(860, Math.round(bounds.width / ratio) + 20)) }}
        data-background={background}
        data-pan={zoom > 100}
        onScroll={(e) => align(e.currentTarget)}
        role="region"
        aria-label={label + '画布'}
        tabIndex={0}
        {...pan}
      >
        <div>
          <div className="svo-boundary" data-active={border}>
            <VectorImage
              svg={text}
              alt={before ? '原始图像' : '优化结果'}
              width={Math.round(width)}
              height={Math.round(height)}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

export function Optimizer(desk: TextDesk) {
  const { Frame, Code, task, ready, maximized, busy } = desk;
  const [mode, select] = useState<Mode>('both');
  const [expanded, reveal] = useState({ input: false, output: false });
  const [loaded, load] = useState(false);
  const [mark, highlight] = useState<{ side: Side; line: number }>();
  const [zoom, scale] = useState('');
  const [border, outline] = useState(false);
  const [background, theme] = useState('light');
  const changes = useRef<HTMLElement>(null);
  const position = useRef<Pan>(middle);
  const inputToggle = useRef<HTMLButtonElement>(null),
    outputToggle = useRef<HTMLButtonElement>(null);
  const original = useRef<HTMLDivElement>(null),
    optimized = useRef<HTMLDivElement>(null);
  const result = useMemo(
    () => (ready ? compareSvg(task.input, task.output) : undefined),
    [ready, task.input, task.output],
  );

  useEffect(() => {
    if (!ready) {
      select('both');
      reveal({ input: false, output: false });
      highlight(undefined);
      load(false);
      position.current = middle;
    }
  }, [ready]);
  function align(el: HTMLDivElement) {
    if (!el.clientWidth) return;
    const width = el.scrollWidth - el.clientWidth,
      height = el.scrollHeight - el.clientHeight;
    position.current = { x: width > 0 ? el.scrollLeft / width : 0.5, y: height > 0 ? el.scrollTop / height : 0.5 };
    const other = el === original.current ? optimized.current : original.current;
    if (other?.clientWidth) moveTo(other, position.current);
  }
  function toggle(side: Side) {
    if (!expanded[side]) return locate(side);
    reveal((prev) => ({ ...prev, [side]: false }));
    const before = document.activeElement;
    requestAnimationFrame(() => {
      if (document.activeElement === document.body || document.activeElement === before)
        (side === 'input' ? inputToggle : outputToggle).current?.focus();
    });
  }
  function locate(side: Side, change?: Change) {
    if (side === 'output') load(true);
    const point = side === 'input' ? change?.from : change?.to;
    if ((side === 'input' && mode === 'after') || (side === 'output' && mode === 'before')) select('both');
    reveal((prev) => ({ ...prev, [side]: true }));
    highlight(point ? { side, line: point.line } : undefined);
    desk.focusDocument(side, point?.offset);
  }
  const panels = { zoom: Number(zoom) || 100, background, border, align, position };
  const toolbar = (
    <div className="report-card svo-toolbar">
      <div className="rp-line">
        <strong title={task.fileName}>{task.fileName || '输入 SVG'}</strong>
        {desk.openInput && (
          <button type="button" className="text-button" onClick={() => desk.openInput?.()}>
            导入 SVG
          </button>
        )}
        {ready && (
          <button type="button" className="text-button" onClick={() => locate('input')}>
            编辑原文
          </button>
        )}
        {result?.viewport && <span>viewBox {result.viewport}</span>}
        <div className="rp-line rp-end">
          {task.status !== 'idle' && desk.status}
          {desk.run}
          {result && (
            <>
              <strong>
                {bytes(result.original)} → {bytes(result.optimized)}
              </strong>
              <span className="svo-delta" data-smaller={result.optimized < result.original}>
                {savings(result)}
              </span>
            </>
          )}
        </div>
      </div>
      {ready && (
        <div className="rp-line">
          <SelectMode<Mode>
            label="预览方式"
            active={mode}
            change={select}
            choices={[
              ['both', '并排'],
              ['before', '原图'],
              ['after', '优化图'],
            ]}
          />
          <select
            aria-label="两图倍率"
            value={zoom}
            onChange={(e) => {
              position.current = middle;
              scale(e.target.value);
            }}
          >
            <option value="">适应窗口</option>
            {[25, 50, 75, 100, 125, 150, 200, 250, 300].map((n) => (
              <option key={n} value={n}>
                {n}%
              </option>
            ))}
          </select>
          <label>
            <input type="checkbox" checked={border} onChange={(e) => outline(e.target.checked)} />
            边界框
          </label>
          <select aria-label="两图背景" value={background} onChange={(e) => theme(e.target.value)}>
            <option value="light">浅色背景</option>
            <option value="dark">深色背景</option>
            <option value="grid">棋盘背景</option>
          </select>
          <button type="button" className="svo-download rp-end" onClick={desk.download} disabled={busy}>
            <Download size={14} />
            另存优化 SVG
          </button>
        </div>
      )}
    </div>
  );
  return (
    <Frame
      inputLabel="编辑原文"
      footer={
        ready ? (
          <>
            <button
              type="button"
              onClick={() => {
                const element = (mode === 'after' ? optimized : original).current;
                element?.focus();
                element?.scrollIntoView({ block: 'center' });
              }}
            >
              回到画布
            </button>
            <button type="button" onClick={() => changes.current?.focus()}>
              源码变化
            </button>
          </>
        ) : undefined
      }
      outputLabel="优化图"
      accept=".svg,.xml,.txt"
      commands={ready && desk.resultRouting}
      showRouting={false}
      settings={toolbar}
      inlineRun={!!desk.run}
      onShow={(side) => {
        if (side === 'input') {
          locate('input');
          return true;
        }
        if (mode === 'before') select('both');
      }}
    >
      <div
        className="svo-grid"
        data-pair={!!result && mode === 'both' && !maximized}
        data-many={!!result && result.count > 1}
      >
        <div className="svo-column" hidden={maximized === 'output' || (!maximized && ready && mode === 'after')}>
          {result && !maximized && (
            <ImagePanel
              {...panels}
              result={result}
              text={task.input}
              before
              viewport={original}
              trigger={inputToggle}
              open={expanded.input}
              toggle={() => toggle('input')}
            />
          )}
          <Code
            side="input"
            language="xml"
            title="原始 SVG"
            hideTools={!!desk.openInput}
            hidden={ready && !expanded.input}
            placeholder="粘贴 SVG 源码或导入 .svg 文件"
            highlight={mark?.side === 'input' ? mark.line : undefined}
            actions={
              ready &&
              !maximized && (
                <button type="button" className="text-button" onClick={() => toggle('input')}>
                  收起原文
                </button>
              )
            }
          />
        </div>
        <div className="svo-column" hidden={!ready || maximized === 'input' || (!maximized && mode === 'before')}>
          {result && !maximized && (
            <ImagePanel
              {...panels}
              result={result}
              text={task.output}
              before={false}
              viewport={optimized}
              trigger={outputToggle}
              open={expanded.output}
              toggle={() => toggle('output')}
            />
          )}
          {loaded && (
            <Code
              side="output"
              language="xml"
              title="优化后 SVG"
              copyLabel="复制优化源码"
              hidden={!expanded.output}
              highlight={mark?.side === 'output' ? mark.line : undefined}
              actions={
                !maximized && (
                  <button type="button" className="text-button" onClick={() => toggle('output')}>
                    收起结果源码
                  </button>
                )
              }
            />
          )}
        </div>
      </div>
      {result && !maximized && <Differences desk={desk} result={result} locate={locate} panel={changes} />}
    </Frame>
  );
}
