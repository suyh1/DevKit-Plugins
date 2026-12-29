import { useLayoutEffect, useMemo, useRef, useState } from 'devkit:react';
import SegmentedControl from 'devkit:SegmentedControl';
import { TextInput } from 'devkit:TextControl';
import { Copy, Download } from 'devkit:icons';
import type { TextDesk } from '../../../tool-ui/tool-types';
import type { Opt } from '../../../sdk/tool';
import { samples } from './samples';
import RecordList, { RecordFields } from './RecordList';

export type View = 'detail' | 'table' | 'source';
type Props = {
  text: string;
  options: Opt;
  onCopy: (text: string) => void;
  desk?: TextDesk;
  onView?: (view: View) => void;
  edit?: (side: 'input' | 'target') => void;
};
function RecordPicker({
  cursor,
  count,
  choose,
}: {
  cursor: number;
  count: number;
  choose: (n: number) => void;
}) {
  const [draft, set] = useState<string>();
  function jump(n: number) {
    choose(Math.max(0, Math.min(count - 1, n - 1)));
    set(undefined);
  }
  function commit() {
    if (draft === undefined) return;
    const n = Number(draft);
    if (draft && Number.isInteger(n)) jump(n);
    else set(undefined);
  }
  return (
    <div className="rp-line mock-picker">
      <button
        type="button"
        className="icon-button"
        aria-label="上一条记录"
        disabled={!cursor}
        onClick={() => jump(cursor)}
      >
        ‹
      </button>
      <TextInput
        type="number"
        min={1}
        max={count}
        aria-label="记录序号"
        value={draft ?? String(cursor + 1)}
        onChange={(e) => {
          const text = e.target.value;
          set(text);
          if (Number.isInteger(+text) && +text >= 1 && +text <= count) choose(+text - 1);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          }
          if (event.key === 'Escape') set(undefined);
        }}
      />
      <span>/ {count}</span>
      {count > 1 && (
        <input
          type="range"
          aria-label="选择记录"
          min={1}
          max={count}
          step={1}
          value={cursor + 1}
          onChange={(e) => jump(+e.target.value)}
        />
      )}
      <button
        type="button"
        className="icon-button"
        aria-label="下一条记录"
        disabled={cursor + 1 >= count}
        onClick={() => jump(cursor + 2)}
      >
        ›
      </button>
    </div>
  );
}

export default function Preview({ text, options, onCopy, desk, onView, edit }: Props) {
  const [index, choose] = useState(0);
  const [mode, change] = useState<View>('detail');
  const [loaded, loadTable] = useState(false);
  const [origin, remember] = useState<{ index: number; restore: () => void }>();
  const pending = useRef<(() => void) | undefined>(undefined);
  const { records, ranges, keys } = useMemo(() => {
    try {
      return samples(text, options.format);
    } catch {
      return { records: [], ranges: [], keys: [] };
    }
  }, [text, options.format]);
  const cursor = Math.max(0, Math.min(index, records.length - 1));
  const current = records[cursor];
  const serialized = JSON.stringify(current, null, 2);
  const range = ranges[cursor];
  const Code = desk?.Code;
  const format = options.format === 'csv' ? 'CSV' : 'JSON';
  const count = records.length || Number(options.count);
  const show = records.length ? mode : 'source';
  const full = desk?.maximized;
  useLayoutEffect(() => {
    if (show === 'table') {
      pending.current?.();
      pending.current = undefined;
    }
  }, [show]);
  function view(next: View, focus = false) {
    if (next === 'table') {
      loadTable(true);
      remember(undefined);
    }
    change(next);
    onView?.(next);
    if (next === 'source') desk?.focusDocument('output', range?.from ?? 0);
    else if (focus && desk) desk.focusDocument('output');
  }
  function inspect(next: 'detail' | 'source', restore: () => void) {
    remember({ index: cursor, restore });
    view(next, true);
  }
  function back() {
    if (!origin) return;
    choose(origin.index);
    pending.current = origin.restore;
    view('table');
  }
  // In the stacked layout focusing JSON scrolls the mode switcher away.
  // Put the return action next to the document the user just opened.
  const backToTable = origin && show !== 'table' && !full && (
    <button type="button" className="text-button" onClick={back} title={'返回第 ' + (origin.index + 1) + ' 条'}>
      返回表格
    </button>
  );
  const one = (
    <button type="button" className="text-button" onClick={() => onCopy(serialized)}>
      <Copy size={14} />
      复制第 {cursor + 1} 条 JSON
    </button>
  );
  return (
    <>
      <div className="rp-line mock-views" aria-label="单条、表格预览和源码" hidden={!!full}>
        {records.length ? (
          <SegmentedControl
            label="预览方式"
            value={mode}
            options={[
              { value: 'detail', label: '单条' },
              { value: 'table', label: '表格' },
              { value: 'source', label: '源码' },
            ]}
            onChange={(value) => view(value as View)}
          />
        ) : (
          <span>未找到预览记录，已显示源码。</span>
        )}
        {!Code && backToTable}
        {desk && (
          <div className="rp-line rp-end">
            {desk.resultRouting}
            <button
              className="text-button"
              type="button"
              aria-label="复制结果"
              aria-description={`复制全部 ${count} 条 · ${format}`}
              onClick={() => onCopy(text)}
            >
              <Copy size={14} />
              复制全部 {count} 条
            </button>
            <button
              className="primary-button"
              type="button"
              aria-label="导出结果文件"
              aria-description={`导出全部 ${count} 条 · ${format}`}
              onClick={() => desk.download()}
            >
              <Download size={14} />
              导出 {count} 条 · {format}
            </button>
          </div>
        )}
      </div>
      {show === 'detail' && (
        <div className="mock-detail" data-expanded={!!full} hidden={!!full && full !== 'output'}>
          <section className="report-card mock-record" hidden={!!full}>
            <header className="rp-line">
              <h2>单条预览</h2>
              {desk ? (
                <RecordPicker cursor={cursor} count={count} choose={choose} />
              ) : (
                <label>
                  示例 · {cursor + 1} / {count}
                  <input
                    type="range"
                    min={1}
                    max={count}
                    value={cursor + 1}
                    onChange={(e) => choose(+e.target.value - 1)}
                  />
                </label>
              )}
            </header>
            <RecordFields key={cursor} record={current} />
            <footer className="rp-line">
              <span>正在查看第 {cursor + 1} 条</span>
              <button type="button" className="text-button rp-end" onClick={() => view('source')}>
                定位整批源码
              </button>
            </footer>
          </section>
          {Code ? (
            <Code
              side="output"
              title="当前记录"
              subtitle={<span>第 {cursor + 1} 条 · JSON</span>}
              value={serialized}
              language="json"
              actions={backToTable}
              copyLabel={'复制第 ' + (cursor + 1) + ' 条 JSON'}
              regionName="当前记录"
              label="当前记录 JSON"
              footer={
                <span>
                  第 {cursor + 1} / {count} 条 · {serialized.length.toLocaleString()} 字符
                </span>
              }
            />
          ) : (
            <section className="report-card">
              <header className="rp-line">
                <h2>当前记录 · JSON</h2>
                {one}
              </header>
              <pre>{serialized}</pre>
            </section>
          )}
        </div>
      )}
      {loaded && (
        <RecordList
          records={records}
          keys={keys}
          selected={cursor}
          choose={choose}
          open={(restore) => inspect('detail', restore)}
          source={(restore) => inspect('source', restore)}
          edit={edit ? () => edit('target') : undefined}
          hidden={show !== 'table' || !!full}
        />
      )}
      {show === 'source' &&
        (Code ? (
          <Code
            side="output"
            title={'整批源码 · ' + format}
            language={format === 'CSV' ? 'text' : 'json'}
            value={text}
            highlight={range?.line}
            highlightEnd={range?.last}
            actions={
              records.length ? (
                <>
                  {backToTable}
                  <button className="text-button" type="button" onClick={() => view('detail', true)}>
                    查看第 {cursor + 1} 条
                  </button>
                </>
              ) : undefined
            }
            subtitle={
              range ? (
                <span>
                  第 {cursor + 1} 条 · 第 {range.line}
                  {range.last !== range.line ? '–' + range.last : ''} 行
                </span>
              ) : undefined
            }
            hideTools
            regionName="整批源码"
            label="整批源码"
          />
        ) : (
          <pre>{text}</pre>
        ))}
    </>
  );
}
