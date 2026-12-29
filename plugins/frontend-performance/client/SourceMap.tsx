import { useMemo, useState, useRef } from 'devkit:react';
import { DataActions, SelectMode, reportRows, useSources } from '../../../tool-ui/TextReports';
import type { TextDesk } from '../../../tool-ui/tool-types';

function frames(text: string, stack: string) {
  const numbers = stack.split(/\r?\n/).flatMap((line, i) => (line ? [i + 1] : []));
  return reportRows(text).map(([frame, status, source, line, column, symbol, code], index) => {
    const match = /([^\s()@]+):(\d+):(\d+)\)?\s*$/.exec(frame);
    const name = match
      ? frame
          .slice(0, match.index)
          .trim()
          .replace(/^at\s+/, '')
          .replace(/[\s(@]+$/, '')
      : '';
    const compiled = match ? match[1] + ':' + match[2] + ':' + match[3] : frame;
    const reason = source
      ? ''
      : !match
        ? '此行没有完整位置。请粘贴含脚本名、行号与列号的堆栈。'
        : status === '无映射'
          ? '该生成位置没有对应的映射。请核对行列号和构建版本。'
          : '脚本名不一致。请改用同一构建生成的 Source Map。';
    return {
      frame,
      status,
      source,
      line,
      column,
      symbol,
      code,
      name: name || symbol || '匿名调用',
      index,
      number: numbers[index],
      compiled,
      reason,
      location: source ? source + ':' + line + ':' + column : '',
    };
  });
}

export function SourceMap(desk: TextDesk) {
  const { task, Frame, Code, ready, maximized, narrow } = desk;
  const stack = task.options.target ?? '';
  const rows = useMemo(() => frames(ready ? task.output : '', stack), [ready, task.output, stack]);
  const [filter, choose] = useState<'all' | 'hit' | 'miss'>('all');
  const [selected, select] = useState(0);
  const [limit, show] = useState(50);
  const hits = rows.filter((f) => !!f.source).length;
  const visible = rows.filter((f) => filter === 'all' || (filter === 'hit') === !!f.source);
  const current = visible.find((f) => f.index === selected) ?? visible[0];
  const cursor = current ? visible.indexOf(current) : -1;
  const frameList = useRef<HTMLDivElement>(null);
  const found = current?.location;
  const short = rows.length <= 5 && task.input.length + stack.length <= 2000;
  const docs = useSources(
    desk,
    { title: 'Source Map', meta: 'JSON' },
    { title: '异常堆栈', meta: rows.length + ' 帧' },
  );
  function go(index: number, focus = false) {
    const next = visible[index];
    if (!next) return;
    select(next.index);
    if (index >= limit) show(50 * Math.ceil((index + 1) / 50));
    if (focus)
      requestAnimationFrame(() => {
        const el = frameList.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]');
        el?.focus({ preventScroll: true });
        el?.scrollIntoView({ block: 'nearest' });
      });
  }
  const map = (
    <Code
      side="input"
      title="Source Map"
      language="json"
      placeholder="粘贴 Source Map JSON 或打开 .map 文件"
      hidden={ready && !short && !docs.visible('input')}
    />
  );
  const raw = (
    <Code
      side="target"
      title="异常堆栈"
      language="text"
      highlight={current?.number}
      placeholder="粘贴异常堆栈，保留脚本名和行列号"
      hidden={ready && !short && !docs.visible('target')}
    />
  );
  return (
    <Frame
      inputLabel="Source Map"
      outputLabel="定位结果"
      second="异常堆栈"
      accept=".map,.json,.txt"
      secondAccept=".txt,.log"
      onShow={docs.onShow}
      showRouting={false}
      commands={desk.largeReport}
      settings={
        ready && (
          <SelectMode
            choices={[
              ['all', '全部 ' + rows.length],
              ['hit', '已定位 ' + hits],
              ['miss', '未定位 ' + (rows.length - hits)],
            ]}
            active={filter}
            label="映射状态"
            change={(f) => {
              choose(f);
              select(-1);
              show(50);
            }}
          />
        )
      }
      extra={<DataActions desk={desk} label="复制全部映射" />}
    >
      {!short && docs.strip}
      <div className={'tr-columns fm-desk' + (maximized ? ' fm-full' : '')}>
        <div className="tr-stack" hidden={maximized === 'input'}>
          {ready && !maximized && (
            <section className="report-card" aria-label="原始调用栈">
              <header className="tr-head">
                <h2>原始调用栈</h2>
                <small>{visible.length} 帧</small>
              </header>
              <div className="tr-list fm-list" ref={frameList}>
                {visible.slice(0, limit).map((f, i) => (
                  <button
                    type="button"
                    key={f.index}
                    aria-pressed={f === current}
                    aria-label={`第 ${f.index + 1} 帧 · ${f.name} · ${f.status}`}
                    onClick={() => go(i)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                        e.preventDefault();
                        go(i + (e.key === 'ArrowUp' ? -1 : 1), true);
                      }
                    }}
                  >
                    <span className="tr-note">{String(f.index + 1).padStart(2, '0')}</span>
                    <b>{f.name}</b>
                    <code title={f.frame}>{f.compiled}</code>
                    <span className="tr-value" data-tone={f.source ? 'good' : 'warn'}>
                      {f.status}
                    </span>
                    {short && <small>{f.location || f.reason}</small>}
                  </button>
                ))}
              </div>
              {!visible.length && (
                <p className="tr-pad" role="status">
                  当前筛选没有匹配帧。
                </p>
              )}
              {visible.length > 50 && (
                <footer className="tr-foot">
                  已显示 {Math.min(visible.length, limit)} / {visible.length} 帧
                  {visible.length > limit && (
                    <button type="button" className="text-button" onClick={() => show(limit + 50)}>
                      再显示 50 帧
                    </button>
                  )}
                </footer>
              )}
            </section>
          )}
          {raw}
        </div>
        <div className="tr-stack" hidden={maximized === 'target'}>
          {ready && !maximized && (
            <section tabIndex={-1} className="report-card output-card" aria-label="定位结果">
              {!current ? (
                <p className="tr-pad">选择调用帧以查看映射。</p>
              ) : (
                <>
                  <header className="tr-head">
                    <h2>{found || current.status}</h2>
                    {found && (
                      <button type="button" className="text-button" onClick={() => desk.copy(found)}>
                        复制源位置
                      </button>
                    )}
                  </header>
                  <div className="tr-pad">
                    <b>{current.symbol || current.name}</b> · {current.compiled}
                    {found && (
                      <>
                        {' '}
                        → <code>{found}</code>
                      </>
                    )}
                  </div>
                  {current.code ? (
                    <pre className="tr-raw fm-code">
                      {current.code.split('\n').map((line, i) => (
                        <span data-highlight={line.startsWith('▶ ')} key={i}>
                          {line.replace(/^▶ /, '  ')}
                        </span>
                      ))}
                    </pre>
                  ) : (
                    <p className="tr-pad" role="status">
                      {current.reason || '已定位，但 Source Map 未提供该文件的源码。'}
                    </p>
                  )}
                  <footer className="tr-foot">
                    <span>
                      原第 {current.index + 1} 帧 · {cursor + 1} / {visible.length}
                    </span>
                    {narrow && (
                      <button type="button" className="text-button" onClick={() => go(cursor, true)}>
                        返回选中帧
                      </button>
                    )}
                    <button
                      type="button"
                      className="text-button"
                      disabled={cursor + 1 >= visible.length}
                      onClick={() => go(cursor + 1)}
                    >
                      下一帧
                    </button>
                  </footer>
                </>
              )}
            </section>
          )}
          {map}
        </div>
      </div>
    </Frame>
  );
}
