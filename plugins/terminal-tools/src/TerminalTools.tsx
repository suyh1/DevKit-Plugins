import { useState, useRef } from 'react';
import { SessionToolGroup } from 'devkit:v1/SessionDock';
import { saveText } from 'devkit:v1/files';
import { TextInput } from 'devkit:v1/TextControl';

interface TerminalView {
  lines(): string[];
  reveal(row: number, column: number, length: number): void;
}

export default function TerminalTools({ view, notify }: { view: TerminalView; notify: (text: string) => void }) {
  const [query, setQuery] = useState('');
  const cursor = useRef(-1);
  function find(next: number) {
    const lines = view.lines();
    const needle = query.toLowerCase();
    const start = cursor.current < 0 ? next > 0 ? -1 : 0 : cursor.current;
    for (let n = 1; n <= lines.length; n++) {
      const index = (start + n * next + lines.length) % lines.length;
      const column = lines[index].toLowerCase().indexOf(needle);
      if (column < 0) continue;
      cursor.current = index;
      view.reveal(index, column, query.length);
      notify('已定位到第 ' + (index + 1) + ' 行');
      return;
    }
    notify('当前缓冲区没有匹配的行。');
  }
  return <SessionToolGroup label="高级终端">
    <TextInput aria-label="查找终端输出" placeholder="查找终端输出" value={query} onChange={event => { cursor.current = -1; setQuery(event.target.value); }}
      onKeyDown={event => { if (event.key === 'Enter' && query && !event.nativeEvent.isComposing) { event.preventDefault(); find(event.shiftKey ? -1 : 1); } }} />
    <button type="button" disabled={!query} className="text-button" onClick={() => find(-1)}>上一行</button>
    <button type="button" disabled={!query} className="text-button" onClick={() => find(1)}>下一行</button>
    <button type="button" className="text-button" title="保存当前终端缓冲区，文件可能包含敏感信息" onClick={() => {
      void saveText(view.lines().join('\n'), 'terminal.txt').then(notify, error => notify(error.message));
    }}>另存终端输出为 TXT</button>
  </SessionToolGroup>;
}
