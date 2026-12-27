import { useMemo, useState } from 'devkit:react';
import type { TextDesk } from '../../../tool-ui/tool-types';
import { OutputActions, SelectMode } from '../../../tool-ui/TextReports';
import { alignment } from '../alignment';
import Changes from './Changes';

function languageFor(value: string) {
  switch (value) {
    case 'typescript':
      return 'typescript';
    case 'html':
      return 'html';
    case 'css':
    case 'scss':
      return 'css';
    default:
      return 'javascript';
  }
}
export function Formatter(desk: TextDesk) {
  const { task, Frame, Code, Pair, ready, busy, narrow, option, options, maximized, focusDocument } = desk;
  const { input, output, options: o } = task;
  const [mode, change] = useState<'both' | 'input' | 'output'>('both');
  const [selection, pick] = useState<{ comparison: ReturnType<typeof alignment>; index: number }>();
  const compared = useMemo(() => alignment(ready ? input : '', ready ? output : ''), [input, output, ready]);
  const selected = selection?.comparison === compared ? selection.index : 0;
  const line = compared.changes[selected];
  const [expanded, expand] = useState<ReturnType<typeof alignment>>();
  const compact =
    compared.changes.length > 8 &&
    compared.changes.length <= 50 &&
    compared.changes.every(
      (c) => c.before && c.after && c.before.text.length <= 2000 && c.after.text.length <= 2000,
    );
  const language = languageFor(o.language);
  const current = ready ? mode : 'input';
  const bottom = narrow && !!desk.run;
  function go(index: number) {
    pick({ comparison: compared, index });
    if (mode !== 'both') change('both');
  }
  function focus(side: 'input' | 'output') {
    if (!ready && side === 'output') return;
    change(ready ? side : 'both');
    focusDocument(side);
  }
  function follow(side: 'before' | 'after', n: number) {
    // Reflowing a large offscreen line may move the unfocused editor's
    // viewport. Only a user cursor in this editor may change the selection.
    const card = side === 'before' ? '.input-card' : '.output-card';
    if (!document.activeElement?.closest(card + ' .cm-editor')) return;
    if (!ready || compared.changes[selected]?.[side]?.n === n) return;
    const next = compared.changes.findIndex((c) => c[side]?.n === n);
    if (next >= 0) pick({ comparison: compared, index: next });
  }
  return (
    <Frame
      outputLabel="格式化结果"
      inputLabel="编辑原文"
      inlineRun={bottom}
      showRouting={false}
      undoInMenu
      settings={
        <>
          {options}
          <label>
            缩进
            <select
              disabled={busy}
              aria-label="缩进"
              value={o.indent ?? '2'}
              onChange={(e) => option({ indent: e.target.value })}
            >
              <option value="2">2 空格</option>
              <option value="4">4 空格</option>
            </select>
          </label>
          <label>
            引号
            <select
              disabled={busy}
              aria-label="JS 引号"
              value={o.quotes ?? 'single'}
              onChange={(e) => option({ quotes: e.target.value })}
            >
              <option value="single">单引号</option>
              <option value="double">双引号</option>
            </select>
          </label>
        </>
      }
      footer={
        bottom ? (
          <>
            <button type="button" onClick={() => focus('input')}>
              原文
            </button>
            {ready && (
              <button type="button" onClick={() => focus('output')}>
                查看结果
              </button>
            )}
            {task.status !== 'idle' && (
              <span className={'task-status status-' + task.status} role="status">
                {ready ? '已完成' : busy ? '处理中' : task.error ? '错误' : '待更新'}
              </span>
            )}
            {desk.run}
          </>
        ) : undefined
      }
      accept=".js,.jsx,.mjs,.cjs,.ts,.tsx,.cts,.mts,.css,.scss,.html,.htm,.txt"
    >
      {ready && !maximized && (
        <div className="rp-line fmt-view">
          <SelectMode
            choices={[
              ['input', '原文'],
              ['output', '格式化后'],
              ['both', '变化对照'],
            ]}
            active={current}
            label="查看范围"
            change={change}
          />
          <button type="button" className="text-button" disabled={!line} onClick={() => go(0)}>
            首个变化
          </button>
          {compact && (
            <>
              <select aria-label="按原行号定位" value={selected} onChange={(e) => go(Number(e.target.value))}>
                {compared.changes.map((c, i) => (
                  <option value={i} key={i}>
                    原文第 {c.before?.n} 行
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="text-button"
                aria-expanded={expanded === compared}
                onClick={() => expand(expanded === compared ? undefined : compared)}
              >
                逐行说明
              </button>
            </>
          )}
          <OutputActions desk={desk} label="复制格式化代码" download="下载格式化代码" />
        </div>
      )}
      <Pair className="fmt-pair" single={narrow || current !== 'both'}>
        <Code
          side="input"
          language={language}
          title="原文"
          hidden={current === 'output'}
          highlight={line?.before?.n}
          onCursor={(_, __, n) => follow('before', n)}
          subtitle={ready && <span className="tr-note">{compared.before} 行</span>}
          footer={<span>{input.length.toLocaleString()} 字符</span>}
          placeholder="粘贴源代码或打开文件"
        />
        <Code
          side="output"
          value={output.replace(/\r?\n$/, '')}
          language={language}
          title="格式化后"
          hidden={current === 'input'}
          hideTools
          highlight={line?.after?.n}
          onCursor={(_, __, n) => follow('after', n)}
          actions={
            maximized === 'output' && (
              <OutputActions desk={desk} label="复制格式化代码" download="下载格式化代码" />
            )
          }
          subtitle={
            <span className="tr-note">
              {compared.before} → {compared.after} 行
              {line?.after && ' · 第 ' + line.after.n + ' 行 · ' + line.reason}
            </span>
          }
          footer={<span>{output.length.toLocaleString()} 字符</span>}
        />
      </Pair>
      {ready && !maximized && current === 'both' && (!compact || expanded === compared) && (
        <Changes source={input} text={output} compared={compared} selected={selected} choose={go} />
      )}
    </Frame>
  );
}
