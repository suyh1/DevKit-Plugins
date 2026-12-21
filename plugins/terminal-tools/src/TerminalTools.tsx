import { useState, useRef } from 'react';
import { MotionButton } from 'devkit:v1/Motion';
import { SessionToolGroup } from 'devkit:v1/SessionDock';
import { saveText } from 'devkit:v1/files';
import { TextInput } from 'devkit:v1/TextControl';
import { cachedSearch, cellRange, stepLine } from './search';
import './search.css';

interface TerminalView {
  lines(): string[];
  reveal(row: number, column: number, length: number): void;
}

export default function TerminalTools({ view, notify }: { view: TerminalView; notify: (text: string) => void }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(true);
  const [count, setCount] = useState('');
  const cursor = useRef(-1);
  const [saving,setSaving] = useState(false);
  const search = useRef(cachedSearch());
  const lastFocus = useRef<HTMLElement | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLDivElement>(null);
  function find(step: -1 | 1) {
    const lines = view.lines();
    const hits = search.current(lines, query);
    const index = stepLine(hits, cursor.current, step);
    const target = hits[index];
    setCount(target ? `${index + 1} / ${hits.length} 行` : '0 行');
    if (!target) {
      cursor.current = -1;
      notify('当前缓冲区没有匹配的行。');
      return;
    }
    cursor.current = target.row;
    const cells = cellRange(lines[target.row],target);
    view.reveal(target.row, cells.column, cells.length);
    notify('已定位到第 ' + (target.row + 1) + ' 行');
  }
  function close() {
    cursor.current = -1;
    search.current = cachedSearch();
    setOpen(false);
    setQuery('');
    setCount('');
    notify('');
    const previous = lastFocus.current;
    lastFocus.current = null;
    requestAnimationFrame(() => {
      if (previous?.isConnected && previous.getClientRects().length) previous.focus({preventScroll: true});
      else opener.current?.focus();
    });
  }
  return <SessionToolGroup label="高级终端">
    <div className="session-search" ref={form} onFocus={event => {
      if (event.relatedTarget instanceof HTMLElement && !event.currentTarget.contains(event.relatedTarget)) lastFocus.current = event.relatedTarget;
    }}>
      {open ? <>
        <TextInput aria-label="查找终端输出" placeholder="查找终端输出" value={query} onChange={event => {
          cursor.current = -1;
          setQuery(event.target.value);
          setCount('');
        }} onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
          if (event.key === 'Enter' && query) { event.preventDefault(); find(event.shiftKey ? -1 : 1); }
        }} />
        <div className="session-search-controls">
          <output aria-live="polite">{count}</output>
          <button type="button" disabled={!query} className="text-button" onClick={() => find(-1)}>上一行</button>
          <button type="button" disabled={!query} className="text-button" onClick={() => find(1)}>下一行</button>
          <button type="button" className="text-button" onClick={close}>关闭查找</button>
        </div>
      </> : <button type="button" ref={opener} className="text-button" onClick={() => {
        setOpen(true);
        requestAnimationFrame(() => form.current?.querySelector('input')?.focus());
      }}>查找终端输出</button>}
    </div>
    <MotionButton type="button" busy={saving} disabled={saving} className="text-button" title="另存当前终端缓冲区为 terminal.txt，文件可能包含敏感信息" onClick={() => {
      setSaving(true);
      const lines = view.lines();
      notify('正在保存当前缓冲区的 ' + lines.length + ' 行，文件可能包含敏感信息。');
      void saveText(lines.join('\n'), 'terminal.txt').then(notify, error => notify(error.message)).finally(() => setSaving(false));
    }}>另存终端输出为 TXT</MotionButton>
  </SessionToolGroup>;
}
