import { useEffect, useMemo, useState } from 'devkit:react';
import type { TextDesk } from '../../../tool-ui/tool-types';
import { DataActions, SelectMode, useSources } from '../../../tool-ui/TextReports';
import { profileIndex, pathTo, timeBlocks, type ProfileIndex } from '../profile-model';

function ms(n: number) {
  return String(Number((n / 1000).toFixed(4))) + ' ms';
}
function functionName(view: ProfileIndex, id: number) {
  return view.nodes.get(id)?.callFrame.functionName || '(anonymous)';
}
function Stack({
  model,
  selected,
  choose,
}: {
  model: ProfileIndex;
  selected: number;
  choose: (index: number) => void;
}) {
  const { layers, from, until } = useMemo(
    () => timeBlocks(model, Math.floor(selected / 180) * 180),
    [model, Math.floor(selected / 180)],
  );
  const span = until - from;
  // Keep the common 180 ms window on 30 ms ticks. The grid and the
  // labels use the same time axis, independent of the number of digits.
  const intervals = span % 6 === 0 ? 6 : 5;
  const percent = (n: number) => (100 * n) / span + '%';
  const position =
    selected < model.samples.length ? (model.offsets[selected] + model.offsets[selected + 1]) / 2 : from;
  function point(e: { currentTarget: HTMLElement; clientX: number }, start: number, end: number) {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const us = model.offsets[start] + ratio * (model.offsets[end + 1] - model.offsets[start]);
    let index = start;
    while (index < end && model.offsets[index + 1] <= us) index++;
    choose(index);
  }
  if (!span) return <p className="tr-pad">这段采样的时长为零，可逐条查看调用栈。</p>;
  return (
    <div className="cpu-plot">
      <div className="cpu-ticks">
        {Array.from({ length: intervals + 1 }, (_, i) => (
          <span key={i} style={{ left: (100 * i) / intervals + '%' }}>
            {ms(from + (i * span) / intervals)}
          </span>
        ))}
      </div>
      <div
        className="cpu-chart"
        style={{ backgroundSize: 100 / intervals + '% 100%' }}
        role="group"
        tabIndex={0}
        aria-label="调用栈火焰图"
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            choose(Math.min(model.samples.length - 1, Math.max(0, selected + (e.key === 'ArrowRight' ? 1 : -1))));
          }
        }}
      >
        {layers.map((layer, i) => (
          <div className="cpu-layer" key={i}>
            {layer
              .filter((b) => b.until > b.from)
              .map((b) => {
                const name = functionName(model, b.id);
                const title = `${name} · ${ms(b.from)} – ${ms(b.until)}`;
                return (
                  <button
                    key={b.first}
                    type="button"
                    tabIndex={-1}
                    data-first={b.first}
                    data-last={b.last}
                    title={title}
                    aria-label={title}
                    aria-pressed={selected >= b.first && selected <= b.last}
                    style={{ left: percent(b.from - from), width: percent(b.until - b.from) }}
                    onPointerEnter={(e) => point(e, b.first, b.last)}
                    onPointerMove={(e) => point(e, b.first, b.last)}
                    onClick={(e) => point(e, b.first, b.last)}
                  >
                    <span>{name}</span>
                    <small>{ms(b.until - b.from)}</small>
                  </button>
                );
              })}
          </div>
        ))}
        <i
          className="cpu-pointer"
          aria-hidden
          style={{
            left: 'clamp(0px, calc(' + percent(position - from) + ' - 1px), 100% - 2px)',
            height: layers.length * 42,
          }}
        />
      </div>
      {layers.length === 35 && <p className="tr-note">图中最多显示 35 层，可在下方逐层查看完整调用栈。</p>}
    </div>
  );
}
function Ranking({
  model,
  selected,
  choose,
  short = false,
}: {
  model: ProfileIndex;
  selected: number;
  choose: (id: number) => void;
  short?: boolean;
}) {
  const max = model.sums.get(model.ordered[0]) || 1;
  const [page, setPage] = useState(0);
  const start = Math.min(page, Math.floor((model.ordered.length - 1) / 180)) * 180;
  return (
    <>
      <div className="tr-list cpu-rank">
        {model.ordered.slice(start, start + 180).map((id) => {
          const self = model.sums.get(id) ?? 0;
          return (
            <button type="button" key={id} aria-pressed={selected === id} onClick={() => choose(id)}>
              <span>{functionName(model, id)}</span>
              <span className="cpu-track">
                <i style={{ width: (100 * self) / max + '%' }} />
              </span>
              <span className="tr-amount">{ms(self)}</span>
              {!short && (
                <span className="tr-note tr-amount">
                  累计 {model.cumulative ? ms(model.cumulative.get(id)!) : '不可用'}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {model.ordered.length > 180 && (
        <footer className="tr-foot">
          <button
            type="button"
            className="text-button"
            disabled={!start}
            onClick={() => {
              setPage(page - 1);
              choose(model.ordered[start - 180]);
            }}
          >
            上一段
          </button>
          {start + 1}–{Math.min(start + 180, model.ordered.length)} / {model.ordered.length} 个函数
          <button
            type="button"
            className="text-button"
            disabled={start + 180 >= model.ordered.length}
            onClick={() => {
              setPage(page + 1);
              choose(model.ordered[start + 180]);
            }}
          >
            下一段
          </button>
        </footer>
      )}
    </>
  );
}

function Summary({
  model,
  id,
  copy,
  sample,
}: {
  model: ProfileIndex;
  id: number;
  copy: TextDesk['copy'];
  sample?: number;
}) {
  const self = model.sums.get(id) ?? 0;
  const node = model.nodes.get(id)?.callFrame;
  const share = model.offsets.at(-1)! ? (100 * self) / model.offsets.at(-1)! : 0;
  const source = node?.url && node.url + ':' + ((node.lineNumber ?? 0) + 1);
  const copySource = source && (
    <button type="button" title={source} className="text-button" onClick={() => copy(source)}>
      复制源码位置
    </button>
  );
  if (sample !== undefined) {
    // One pager on the timeline. Function totals and their own pager remain in the ranking view.
    return (
      <section className="report-card cpu-sample">
        <header className="tr-head">
          <span className="tr-amount">第 {sample + 1} 次采样</span>
          <h2>{functionName(model, id)}</h2>
          <span>
            本次自身耗时 <strong>{ms(model.offsets[sample + 1] - model.offsets[sample])}</strong>
          </span>
          {copySource}
        </header>
      </section>
    );
  }
  return (
    <section className="report-card">
      <header className="tr-head">
        <h2>{functionName(model, id)}</h2>
        {copySource}
      </header>
      <div className="cpu-summary tr-pad">
        <div className="cpu-pie" style={{ background: `conic-gradient(var(--accent) ${share}%,var(--soft) 0)` }}>
          <span>
            {Number(share.toFixed(2))}%<small>自身占比</small>
          </span>
        </div>
        <span>
          自身用时<strong>{ms(self)}</strong>
        </span>
        <span>
          累计用时<strong>{model.cumulative ? ms(model.cumulative.get(id)!) : '不可用'}</strong>
        </span>
      </div>
      {source && (
        <footer className="tr-foot">
          源码 <code>{source}</code>
        </footer>
      )}
    </section>
  );
}

export function Profile(desk: TextDesk) {
  const { Frame, Code, task, ready, maximized } = desk;
  const [cursor, set] = useState(0);
  const [node, choose] = useState<number>();
  useEffect(() => {
    set(0);
    choose(undefined);
  }, [task.input]);
  const model = useMemo(() => (ready ? profileIndex(task.input) : undefined), [task.input, ready]);
  const timeline = task.options.mode === 'timeline';
  const count = model?.samples.length ?? 0;
  const paged = timeline && count > 180;
  const selected = Math.min(cursor, Math.max(0, count - 1));
  const start = Math.floor(selected / 180) * 180;
  const id =
    model &&
    (timeline ? model.samples[selected] : node !== undefined && model.sums.has(node) ? node : model.ordered[0]);
  const path = model && id !== undefined ? pathTo(model, id).map((key) => functionName(model, key)) : [];
  const docs = useSources(desk, {
    title: 'CPU 采样',
    meta: model ? count + ' 次采样 · ' + ms(model.offsets.at(-1)!) : '',
  });
  const exportLabel = timeline ? '导出时间线' : '导出耗时统计';
  const mode = (
    <SelectMode
      active={timeline ? 'timeline' : 'rank'}
      label="采样视图"
      choices={[
        ['timeline', '采样时间线'],
        ['rank', '自身耗时'],
      ]}
      disabled={desk.busy}
      change={(mode) => {
        if (mode !== (timeline ? 'timeline' : 'rank')) {
          if (!timeline && model && id != null) set(model.samples.indexOf(id));
          else choose(id);
          desk.option({ mode }, ready);
        }
      }}
    />
  );
  return (
    <Frame
      inputLabel="采样原文"
      outputLabel="分析结果"
      accept=".cpuprofile,.json,.txt"
      onShow={docs.onShow}
      commands={desk.largeReport}
      settings={ready ? docs.strip : mode}
      showRouting={false}
    >
      <Code
        side="input"
        title="CPU 采样"
        language="json"
        hidden={!docs.visible('input')}
        placeholder="打开 .cpuprofile 或粘贴采样 JSON"
      />
      {model && id !== undefined && !maximized && (
        <>
          <section tabIndex={-1} className="report-card output-card cpu-main" aria-label="采样分析">
            <header className="tr-head">
              {mode}
              <DataActions
                desk={desk}
                label={timeline ? '复制时间线' : '复制耗时统计'}
                exportLabel={exportLabel}
              />
            </header>
            {timeline ? (
              <Stack model={model} selected={selected} choose={set} />
            ) : (
              <Ranking model={model} selected={id} choose={choose} />
            )}
            <footer className="tr-foot cpu-cursor">
              {timeline && (
                <>
                  <label>
                    第 {selected + 1} / {count} 次
                    {count > 1 && (
                      <input
                        type="range"
                        aria-label="采样游标"
                        min={start}
                        max={Math.min(start + 179, count - 1)}
                        value={selected}
                        onChange={(e) => set(Number(e.target.value))}
                      />
                    )}
                  </label>
                  {paged && (
                    <>
                      <button
                        type="button"
                        className="text-button"
                        disabled={!start}
                        onClick={() => set(start - 180)}
                      >
                        上一段
                      </button>
                      <span>
                        {start + 1}–{Math.min(count, start + 180)} 次
                      </span>
                      <button
                        type="button"
                        className="text-button"
                        disabled={start + 180 >= count}
                        onClick={() => set(start + 180)}
                      >
                        下一段
                      </button>
                    </>
                  )}
                  <span>
                    {ms(model.offsets[selected])} – {ms(model.offsets[selected + 1])}
                  </span>
                </>
              )}
              <output>{path.join(' → ')}</output>
              <details>
                <summary>逐层查看调用栈</summary>
                <ol>
                  {path.map((name, i) => (
                    <li key={i}>{name}</li>
                  ))}
                </ol>
              </details>
            </footer>
          </section>
          <div className={timeline && !paged ? 'tr-columns' : 'tr-stack'}>
            <Summary model={model} id={id} copy={desk.copy} sample={paged ? selected : undefined} />
            {timeline && !paged && (
              <section className="report-card">
                <header className="tr-head">
                  <h2>自身耗时</h2>
                  <small>点击函数定位到首次采样</small>
                </header>
                <Ranking short model={model} selected={id} choose={(n) => set(model.samples.indexOf(n))} />
              </section>
            )}
          </div>
        </>
      )}
    </Frame>
  );
}
