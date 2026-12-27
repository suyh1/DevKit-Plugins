import { useMemo, useState, useRef } from 'devkit:react';
import { TextInput } from 'devkit:TextControl';
import type { TextDesk } from '../../../tool-ui/tool-types';
import { DataActions, SelectMode, useSources, reportRows } from '../../../tool-ui/TextReports';
import { treemap, type Size } from '../treemap';

const signed = (n: number) => (n > 0 ? '+' : '') + n.toLocaleString('en-US');
const kib = (n: number) => (n > 0 && n < 1024 ? n + ' B' : Number((n / 1024).toFixed(2)) + ' KiB');
const sum = (items: Size[], key: keyof Omit<Size, 'name'>) => items.reduce((a, b) => a + b[key], 0);

function Sizes({ items, selected, choose }: { items: Size[]; selected?: Size; choose: (s: Size) => void }) {
  const aspect = items.length > 4 ? 1.55 : 2.05;
  const { boxes, group } = useMemo(() => {
    const plotted = items.filter((item) => item.after > 0).slice(0, 120);
    const omitted = items.filter((item) => item.after > 0).slice(120);
    const group = {
      name: '其他 ' + omitted.length + ' 项',
      before: sum(omitted, 'before'),
      after: sum(omitted, 'after'),
      delta: sum(omitted, 'delta'),
    };
    if (omitted.length) plotted.push(group);
    return { boxes: treemap(plotted, aspect, 1), group };
  }, [items, aspect]);
  if (!boxes.length) return <p className="tr-pad">当前范围没有正体积的产物。已移除项保留在明细中。</p>;
  return (
    <div className="bs-boxes" style={{ aspectRatio: String(aspect) }} aria-label="按本次字节划分的矩形树图">
      {boxes.map(({ x, y, w, h, item }, i) => (
        <button
          key={i}
          type="button"
          data-bytes={item.after}
          data-sign={Math.sign(item.delta)}
          aria-pressed={
            selected === item ||
            (group === item && !!selected && selected.after > 0 && !boxes.some((c) => c.item === selected))
          }
          title={item.name + ' · ' + item.after + ' 字节 · ' + signed(item.delta) + ' 字节'}
          style={{
            left: (100 * x) / aspect + '%',
            top: 100 * y + '%',
            width: (100 * w) / aspect + '%',
            height: 100 * h + '%',
          }}
          aria-label={item.name + ' · ' + item.after + ' 字节'}
          onClick={() => choose(item === group ? items[120] : item)}
        >
          <strong>{item.name}</strong>
          <span>{kib(item.after)}</span>
          {items.length <= 4 && (
            <small>{item.delta ? (item.delta > 0 ? '+' : '−') + kib(Math.abs(item.delta)) : '无变化'}</small>
          )}
        </button>
      ))}
    </div>
  );
}

export function Bundles(desk: TextDesk) {
  const { Frame, Code, task, ready, busy, maximized, option, edit } = desk;
  const { options: o } = task;
  const output = o.mode === 'output';
  const [query, search] = useState('');
  const [filter, change] = useState('all');
  const [limit, show] = useState(40);
  const [item, pick] = useState<string>();
  const area = useRef<HTMLDivElement>(null);
  const all = useMemo(
    () =>
      reportRows(ready ? task.output : '')
        .map(([name, a, b, d]) => ({ name, before: +a, after: +b, delta: +d }))
        .sort((a, b) => b.after - a.after),
    [ready, task.output],
  );
  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return all.filter(
      (row) =>
        (filter === 'all' || (filter === 'growth' ? row.delta > 0 : row.delta < 0)) &&
        row.name.toLocaleLowerCase().includes(needle),
    );
  }, [all, filter, query]);
  const selected = visible.find((r) => r.name === item) ?? visible.find((r) => r.delta > 0) ?? visible[0];
  function choose(row: Size) {
    pick(row.name);
    const index = visible.indexOf(row);
    if (index >= limit) show(Math.ceil((index + 1) / 40) * 40);
    requestAnimationFrame(() =>
      area.current?.querySelector('button[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' }),
    );
  }
  const docs = useSources(
    desk,
    { title: '基准统计', meta: kib(sum(all, 'before')) },
    { title: '本次统计', meta: kib(sum(all, 'after')) },
  );
  function swap() {
    pick(selected?.name);
    edit(
      {
        input: o.target,
        fileName: o.targetFileName,
        encoding: o.targetEncoding,
        options: {
          ...o,
          target: task.input,
          targetFileName: task.fileName ?? '',
          targetEncoding: task.encoding ?? '',
        },
      },
      ready,
    );
  }
  const mode = (
    <SelectMode
      label="归因方式"
      active={output ? 'output' : 'package'}
      choices={[
        ['package', '依赖'],
        ['output', '产物'],
      ]}
      disabled={busy}
      change={(mode) => {
        if (mode !== (output ? 'output' : 'package')) {
          search('');
          change('all');
          show(40);
          option({ mode }, ready);
        }
      }}
    />
  );
  const delta = sum(all, 'delta');
  return (
    <Frame
      outputLabel="归因明细"
      inputLabel="基准统计"
      second="新版构建统计"
      accept=".json,.txt"
      commands={desk.largeReport}
      onShow={docs.onShow}
      showRouting={false}
      settings={
        <>
          {mode}
          {ready && (
            <>
              <select
                aria-label="变化方向"
                value={filter}
                onChange={(e) => {
                  change(e.target.value);
                  show(40);
                }}
              >
                <option value="all">全部变化</option>
                <option value="growth">仅增长</option>
                <option value="decline">仅减少</option>
              </select>
              <TextInput
                type="search"
                aria-label="筛选路径"
                value={query}
                placeholder="筛选路径"
                onChange={(e) => {
                  search(e.target.value);
                  show(40);
                }}
              />
            </>
          )}
          <button type="button" className="text-button" disabled={busy || !task.input || !o.target} onClick={swap}>
            交换方向
          </button>
        </>
      }
      extra={<DataActions desk={desk} exportLabel="导出归因明细" label="复制全部" />}
    >
      {docs.strip}
      <div
        className={ready || maximized ? 'tr-stack' : 'tr-columns'}
        hidden={ready && !docs.visible('input') && !docs.visible('target')}
      >
        <Code
          side="input"
          title="基准构建统计"
          language="json"
          hidden={!docs.visible('input')}
          placeholder="打开基准 esbuild metafile 或 webpack stats"
        />
        <Code
          side="target"
          title="新版构建统计"
          language="json"
          hidden={!docs.visible('target')}
          placeholder="打开本次构建统计"
        />
      </div>
      {ready && !maximized && (
        <div className="tr-columns bs-desk">
          <section className="report-card output-card" tabIndex={-1}>
            <header className="tr-head">
              <h2>{output ? '产物' : '依赖'}占比</h2>
              <small>面积按本次字节数</small>
              <div className="rp-line">
                <span className="tr-value" data-tone="good">
                  减少
                </span>
                <span className="tr-value" data-tone="warn">
                  增长
                </span>
                <span className="tr-value">不变</span>
              </div>
            </header>
            {visible.length ? (
              <Sizes items={visible} selected={selected} choose={choose} />
            ) : (
              <p className="tr-pad">没有符合筛选条件的条目。</p>
            )}
          </section>
          <section className="report-card">
            <header className="tr-head">
              <h2>总体净变化 {signed(delta)} B</h2>
              <small>
                {visible.length !== all.length
                  ? '筛选小计 ' + signed(sum(visible, 'delta')) + ' B'
                  : '共 ' + all.length + ' 项'}
              </small>
            </header>
            <div className="bs-row bs-label" aria-hidden>
              <span>名称</span>
              <span>基准 KiB</span>
              <span>本次 KiB</span>
              <span>增减 KiB</span>
            </div>
            <div className="tr-list bs-list" ref={area}>
              {visible.slice(0, limit).map((row) => (
                <button
                  type="button"
                  className="bs-row"
                  key={row.name}
                  aria-pressed={selected === row}
                  onClick={() => pick(row.name)}
                >
                  <strong title={row.name}>{row.name}</strong>
                  {[row.before, row.after, row.delta].map((n, i) => (
                    <span title={signed(n) + ' 字节'} key={i} data-sign={i === 2 ? Math.sign(n) : undefined}>
                      {i === 2 && n > 0 ? '+' : ''}
                      {Math.abs(n) > 0 && Math.abs(n) < 10
                        ? (n < 0 ? '−' : '') + '<0.01'
                        : Number((n / 1024).toFixed(2))}
                    </span>
                  ))}
                </button>
              ))}
            </div>
            {selected && (
              <section className="bs-detail" aria-label="所选项字节数">
                <h3>{selected.name}</h3>
                <dl>
                  {(
                    [
                      ['基准', selected.before],
                      ['本次', selected.after],
                      ['增减', selected.delta],
                    ] as const
                  ).map(([title, n]) => (
                    <div key={title}>
                      <dt>{title}</dt>
                      <dd>{title === '增减' ? signed(n) : n.toLocaleString('en-US')} B</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
            <footer className="tr-foot">
              已显示 {Math.min(visible.length, limit)} / {visible.length} 项
              {visible.length > limit && (
                <button type="button" className="text-button" onClick={() => show(limit + 40)}>
                  再显示 40 项
                </button>
              )}
              {!visible.length && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    search('');
                    change('all');
                  }}
                >
                  清除筛选
                </button>
              )}
            </footer>
          </section>
        </div>
      )}
    </Frame>
  );
}
