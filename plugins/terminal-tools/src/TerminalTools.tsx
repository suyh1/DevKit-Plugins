import { useState, useRef, useEffect } from 'react';
import { Download, ArrowUp, ArrowDown, Search, X } from 'lucide-react';
import { MotionButton } from 'devkit:v1/Motion';
import { SessionToolGroup } from 'devkit:v1/SessionDock';
import { saveText } from 'devkit:v1/files';
import { TextInput } from 'devkit:v1/TextControl';
import { Modal, ModalCancel } from 'devkit:v1/forms';
import { cachedSearch, cellRange, stepLine, type LineMatch } from './search';
import './search.css';

interface TerminalView {
  lines(): string[];
  reveal(row: number, column: number, length: number): void;
  cells?(row: number, column: number, length: number): { column: number; length: number } | undefined;
  mark?(ranges: (LineMatch & { active: boolean })[]): void;
  watch?(changed: () => void): () => void;
  focus?(): void;
  hint?(message: string): void;
}

export default function TerminalTools({ view, notify }: { view: TerminalView; notify: (text: string) => void }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(true);
  const [found, setFound] = useState<{ index: number; total: number; line?: number }>();
  const cursor = useRef(-1);
  const [saving, setSaving] = useState(false);
  const search = useRef(cachedSearch());
  const lastFocus = useRef<HTMLElement | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const [snapshot, setSnapshot] = useState<string[]>();
  const composing = useRef(false);
  const hint = 'Enter 下一行　Shift+Enter 上一行';

  // Repaint matches after output, keeping the current selection and scroll.
  // Count a row once even if the same text appears repeatedly in it.
  function show(hits: LineMatch[], index: number) {
    const target = hits[index];
    setFound((old) =>
      old?.index === index && old.total === hits.length && old.line === target?.row
        ? old
        : { index, total: hits.length, line: target?.row },
    );
    view.mark?.(hits.map((hit, i) => ({ ...hit, active: i === index })));
  }
  useEffect(() => {
    if (open) view.hint?.(hint);
    return () => view.hint?.('');
  }, [open, view]);
  useEffect(() => {
    if (!query || !open) return;
    const refresh = () => {
      if (composing.current) return;
      const hits = search.current(view.lines(), query);
      show(
        hits,
        hits.findIndex((hit) => hit.row === cursor.current),
      );
    };
    const timer = setTimeout(refresh, 100);
    const unsubscribe = view.watch?.(refresh);
    return () => {
      clearTimeout(timer);
      unsubscribe?.();
      view.mark?.([]);
    };
  }, [query, open, view]);
  function find(step: -1 | 1) {
    if (composing.current || !query) return;
    const lines = view.lines();
    const hits = search.current(lines, query);
    const index = stepLine(hits, cursor.current, step);
    const target = hits[index];
    cursor.current = target?.row ?? -1;
    if (target) {
      const cells = view.cells?.(target.row, target.column, target.length) ?? cellRange(lines[target.row], target);
      view.reveal(target.row, cells.column, cells.length);
    }
    show(hits, index);
    notify('');
  }
  function close() {
    cursor.current = -1;
    search.current = cachedSearch();
    setOpen(false);
    setQuery('');
    setFound(undefined);
    notify('');
    const previous = lastFocus.current;
    lastFocus.current = null;
    const before = document.activeElement;
    requestAnimationFrame(() => {
      // Never redirect typing into a terminal after the user has moved away.
      if (!opener.current?.isConnected || opener.current.closest('[hidden],[inert]')) return;
      if (document.activeElement !== document.body && document.activeElement !== before) return;
      if (view.focus) view.focus();
      else if (previous?.isConnected && previous.getClientRects().length) previous.focus({ preventScroll: true });
      else opener.current?.focus();
    });
  }
  const [filename, setFilename] = useState('terminal.txt');
  function prepare() {
    const lines = view.lines();
    if (!lines.length) {
      notify('当前会话没有可保存的缓冲区。');
      return;
    }
    const now = new Date();
    const stamp = [now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()]
      .map(part => String(part).padStart(2, '0')).join('-');
    setFilename('terminal-' + stamp + '.txt');
    setSnapshot([...lines]);
  }
  async function save() {
    if (saving || !snapshot) return;
    const lines = snapshot;
    const count = lines.length;
    setSaving(true);
    try {
      const message = await saveText(lines.join('\n'), filename);
      if (message === '已取消保存') {
        notify(message);
        return;
      }
      const target = message
        .match(/^已保存[：:]\s*(.+)$/)?.[1]
        ?.split(/[\\/]/)
        .pop();
      notify(target ? `已保存 ${target} · ${count} 行` : `${message} · ${count} 行`);
    } catch (error) {
      notify((error as Error).message);
    } finally {
      setSaving(false);
      setSnapshot(undefined);
    }
  }
  return (
    <SessionToolGroup label="高级终端">
      <div className="terminal-tools">
        <div
          className="session-search"
          ref={form}
          onFocus={(event) => {
            if (event.relatedTarget instanceof HTMLElement && !event.currentTarget.contains(event.relatedTarget))
              lastFocus.current = event.relatedTarget;
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || composing.current) return;
            if (event.key === 'Escape' && open) {
              event.preventDefault();
              event.stopPropagation();
              close();
            }
          }}
        >
          {open ? (
            <>
              <label className="session-query">
                <Search size={15} />
                <TextInput
                  embedded
                  aria-label="查找终端输出"
                  placeholder="查找终端输出"
                  value={query}
                  onChange={(event) => {
                    cursor.current = -1;
                    setQuery(event.target.value);
                    setFound(undefined);
                  }}
                  onCompositionStart={() => {
                    composing.current = true;
                  }}
                  onCompositionEnd={() => {
                    composing.current = false;
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing && !composing.current && query) {
                      event.preventDefault();
                      find(event.shiftKey ? -1 : 1);
                    }
                  }}
                />
              </label>
              <output aria-live="polite" className="session-match">
                {found &&
                  (found.total ? (
                    <>
                      <strong>
                        匹配 {found.index < 0 ? '–' : found.index + 1} / {found.total}
                      </strong>
                      {found.line !== undefined && <span>终端第 {found.line + 1} 行</span>}
                    </>
                  ) : (
                    '没有匹配的行'
                  ))}
              </output>
              <div className="session-search-controls">
                <button
                  type="button"
                  disabled={!query}
                  className="text-button"
                  aria-label="上一行"
                  title="Shift+Enter 上一行"
                  onClick={() => find(-1)}
                >
                  <ArrowUp size={14} />
                  <span>上一行</span>
                </button>
                <button
                  type="button"
                  disabled={!query}
                  className="text-button"
                  aria-label="下一行"
                  title="Enter 下一行"
                  onClick={() => find(1)}
                >
                  <ArrowDown size={14} />
                  <span>下一行</span>
                </button>
                <button type="button" className="text-button" aria-label="关闭查找" title="Esc 关闭查找" onClick={close}>
                  <X size={15} />
                  <span>关闭查找</span>
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              ref={opener}
              className="text-button"
              onClick={() => {
                setOpen(true);
                const before = document.activeElement;
                requestAnimationFrame(() => {
                  if (document.activeElement === document.body || document.activeElement === before)
                    form.current?.querySelector('input')?.focus();
                });
              }}
            >
              <Search size={15} />
              查找终端输出
            </button>
          )}
        </div>
        <MotionButton
          type="button"
          busy={saving}
          disabled={saving}
          className="text-button terminal-export"
          title="按本地时间命名并另存完整缓冲区，文件可能包含敏感信息"
          aria-label="另存终端输出为 TXT"
          onClick={prepare}
        >
          <Download size={15} />
          <span>另存终端输出为 TXT</span>
        </MotionButton>
      </div>
      {snapshot && (
        <Modal
          title="另存终端输出"
          className="terminal-save"
          closeLabel="关闭另存终端输出"
          icon={<Download size={18} />}
          close={() => setSnapshot(undefined)}
          busy={saving}
          footer={
            <footer>
              <ModalCancel />
              <button type="button" className="run-button" onClick={() => void save()}>
                选择保存位置
              </button>
            </footer>
          }
        >
          <div className="buffer-summary">
            <strong>
              当前会话快照 · {snapshot.length} 行 · {filename}
            </strong>
            保存当前会话的完整缓冲区，包括未命中的行。内容可能含敏感信息，请核对保存位置。
          </div>
        </Modal>
      )}
    </SessionToolGroup>
  );
}
