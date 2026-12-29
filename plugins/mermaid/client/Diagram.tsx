import { useEffect, useMemo, useRef, useState } from 'devkit:react';
import { Download } from 'devkit:icons';
import { saveText } from 'devkit:files';
import { usePan, VectorImage } from '../../../tool-ui/VectorImage';
import type { TextDesk } from '../../../tool-ui/tool-types';
import { diagramError, diagramInfo, diagramSize } from '../geometry';

const scales = Array.from({ length: 10 }, (_, i) => 25 * (i + 1));
type Graphic = { svg: string; info: ReturnType<typeof diagramInfo> };

function Canvas({
  svg,
  info,
  initial = 100,
  restore,
  extra,
}: Graphic & {
  initial?: number;
  restore?: () => void;
  extra?: React.ReactNode;
}) {
  const [zoom, change] = useState(initial);
  const [host, resize] = useState({ width: 700, height: 900 });
  const [full, expand] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const magnify = useRef<HTMLButtonElement>(null);
  const pan = usePan();
  const size = diagramSize(info.box, host, zoom, !!restore, info.nodes > 4);
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    function update() {
      if (el?.clientWidth) resize({ width: el.clientWidth, height: window.innerHeight });
    }
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener('resize', update);
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    el.scrollTo((el.scrollWidth - el.clientWidth) / 2, (el.scrollHeight - el.clientHeight) / 2);
  }, [zoom, size.width, size.height]);

  return (
    <>
      <header className="rp-line mm-tools">
        <input
          type="range"
          aria-label="图表缩放"
          min={25}
          max={250}
          step={25}
          value={zoom}
          onChange={(e) => change(+e.target.value)}
        />
        <select aria-label="图表倍率" value={zoom} onChange={(e) => change(+e.target.value)}>
          {scales.map((n) => (
            <option key={n} value={n}>
              {n}%
            </option>
          ))}
        </select>
        <button type="button" className="text-button" onClick={() => change(100)}>
          适配
        </button>
        <button
          type="button"
          className="text-button"
          ref={magnify}
          onClick={() => (restore ? restore() : expand(true))}
        >
          {restore ? '还原画布' : '放大画布'}
        </button>
        {extra}
      </header>
      <div
        className="mm-viewport"
        role="region"
        aria-label="Mermaid 图表"
        tabIndex={0}
        ref={viewport}
        style={{ height: size.canvas }}
        data-pan={zoom > 100}
        {...pan}
      >
        <div>
          <VectorImage alt="Mermaid 图" svg={svg} width={size.width} height={size.height} />
        </div>
      </div>
      {full && (
        <Expanded
          svg={svg}
          info={info}
          initial={zoom}
          dismiss={() => {
            expand(false);
            requestAnimationFrame(() => magnify.current?.focus({ preventScroll: true }));
          }}
        />
      )}
    </>
  );
}

function Expanded({ svg, info, initial, dismiss }: Graphic & { initial: number; dismiss(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label="放大图表"
      className="mm-full"
      onClose={dismiss}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.stopPropagation();
      }}
    >
      <Canvas svg={svg} info={info} initial={initial} restore={() => dialog.current?.close()} />
    </dialog>
  );
}

function Drawing({ desk, definition }: { desk: TextDesk; definition(): void }) {
  const { task, Code, maximized } = desk;
  const svg = task.output;
  const filename = (task.fileName?.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') || '流程图') + '.svg';
  const info = useMemo(() => diagramInfo(svg), [svg]);
  const [notice, message] = useState('');
  const [markup, show] = useState(false);
  const [loaded, load] = useState(false);
  const view = useRef<HTMLButtonElement>(null);
  async function download() {
    message('');
    try {
      message(await saveText(svg, filename));
    } catch (error) {
      desk.onNotice(error instanceof Error ? error.message : '无法导出 SVG', 'error');
    }
  }
  return (
    <>
      <section className="report-card mm-card output-card" tabIndex={-1} hidden={!!maximized || markup}>
        <Canvas
          svg={svg}
          info={info}
          extra={
            <button type="button" className="mm-export rp-end" title={filename} onClick={download}>
              <Download size={14} />
              导出 SVG
            </button>
          }
        />
        <footer className="rp-line">
          <span>
            {info.nodes
              ? `${info.nodes} 个节点 · ${info.edges} 条连线`
              : `${Math.round(info.box.width)} × ${Math.round(info.box.height)}`}
          </span>
          {notice && <span role="status">{notice}</span>}
          <div className="rp-line rp-end">
            <button className="text-button" type="button" onClick={definition}>
              核对定义
            </button>
            <button
              className="text-button"
              ref={view}
              type="button"
              onClick={() => {
                load(true);
                show(true);
                desk.focusDocument('output');
              }}
            >
              查看 SVG
            </button>
          </div>
        </footer>
      </section>
      {loaded && (
        <Code
          side="output"
          title="生成的 SVG"
          copyLabel="复制 SVG"
          language="xml"
          hidden={!markup}
          actions={
            !maximized && (
              <button
                className="text-button"
                type="button"
                onClick={() => {
                  show(false);
                  requestAnimationFrame(() => view.current?.focus());
                }}
              >
                返回图表
              </button>
            )
          }
        />
      )}
    </>
  );
}

export function Diagram(desk: TextDesk) {
  const { Frame, Code, Pair, task, ready, narrow, maximized } = desk;
  const [definition, select] = useState(false);
  const chartOnly = ready && narrow && !definition && !maximized;
  const inputOnly = !ready || !!(ready && narrow && definition && !maximized);
  const problem = diagramError(task.error, task.input);
  useEffect(() => {
    if (ready) select(false);
  }, [ready]);
  function check(offset?: number) {
    select(true);
    desk.focusDocument('input', offset);
  }
  return (
    <Frame
      inputLabel="定义"
      outputLabel="图表"
      accept=".mmd,.mermaid,.txt"
      allowLayout={!narrow}
      inlineSample={!!desk.onSample}
      inlineRun={!!desk.run}
      showRouting={false}
      hidePrevious
      onShow={(side) => {
        select(side === 'input');
      }}
      commands={ready && desk.resultRouting}
      problem={
        problem && (
          <button type="button" className="text-button" onClick={() => check(problem.offset)}>
            定位到第 {problem.line} 行
          </button>
        )
      }
      footer={
        ready ? (
          <>
            <button type="button" aria-pressed={definition} onClick={() => check()}>
              定义
            </button>
            <button
              type="button"
              aria-pressed={!definition}
              onClick={() => {
                select(false);
                desk.focusDocument('output');
              }}
            >
              图表
            </button>
          </>
        ) : undefined
      }
    >
      <Pair className="mm-pair" single={!ready || narrow} initialRatio={30}>
        <Code
          side="input"
          title="Mermaid 定义"
          placeholder="粘贴图表定义，或打开 .mmd 文件"
          hidden={chartOnly}
          language="text"
          highlight={problem?.line}
          actions={
            <>
              {desk.onSample && (
                <button type="button" className="text-button" onClick={() => desk.onSample?.()}>
                  填入示例
                </button>
              )}
              {desk.run}
            </>
          }
          footer={
            <>
              <span>{task.input ? task.input.split('\n').length : 0} 行</span>
              {task.status !== 'idle' && <span className="rp-end">{desk.status}</span>}
            </>
          }
        />
        {ready && (
          <div className="mm-output" hidden={inputOnly || maximized === 'input'}>
            <Drawing desk={desk} definition={() => check()} />
          </div>
        )}
      </Pair>
    </Frame>
  );
}
