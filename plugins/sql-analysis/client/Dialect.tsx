import { useState, useMemo, useEffect } from 'devkit:react';
import { saveText } from 'devkit:files';
import { SelectMode } from '../../../tool-ui/TextReports';
import type { TextDesk, TextRole } from '../../../tool-ui/tool-types';
import { dialectPreview } from '../dialect-view';
import { Direction, name } from './Direction';

type Side = 'input' | 'output' | 'changes';
export function Dialect(desk: TextDesk) {
  const { task, ready, Frame, Pair, Code, narrow, maximized } = desk;
  const [selected, select] = useState(0);
  const [cursor, mark] = useState<{ left: number; right: number }>();
  const [opened, toggle] = useState<number[]>([]);
  const [side, show] = useState<Side>('output');
  const [comments, include] = useState(true);

  const source = task.options.source || 'mysql',
    target = task.options.targetDialect || 'dm8';
  const preview = useMemo(
    () => (ready ? dialectPreview(task.input, task.output) : undefined),
    [ready, task.input, task.output],
  );
  const body = preview?.body || '';
  const checks = preview?.checks ?? [];
  const item = checks[selected] ?? checks[0];
  const left = cursor?.left ?? item?.before,
    right = cursor?.right ?? item?.after;
  const display = ready ? side : 'input';
  useEffect(() => {
    select(0);
    mark(undefined);
    toggle([]);
    show('output');
  }, [task.input]);
  useEffect(() => {
    select(0);
    toggle([]);
  }, [source, target]);
  function position(from: Side, line: number) {
    if (!preview) return;
    const a = from === 'input' ? line : Math.max(1, line + preview.shift);
    const b = from === 'output' ? line : Math.max(1, line - preview.shift);
    const related = checks.find((c) => (from === 'input' ? c.before : c.after) === line);
    if (related) {
      select(related.index);
      mark(undefined);
      if (narrow) toggle([related.index]);
    } else mark({ left: a, right: b });
  }
  function locate(i: number) {
    select(i);
    mark(undefined);
    toggle((list) => (list.includes(i) ? list.filter((n) => n !== i) : [...list, i]));
  }
  function onShow(role: TextRole) {
    if (role !== 'target') show(role);
  }
  async function download() {
    const root = task.fileName?.replace(/\.[^.]+$/, '') || 'devkit';
    try {
      await saveText(comments ? task.output : body, root + '-' + target + (comments ? '-含注释' : '') + '.sql', desk.onNotice);
    } catch (e) {
      desk.onNotice('保存失败。' + String(e), 'error');
    }
  }
  const settings = (
    <div className="rp-line">
      <Direction desk={desk} field="source" />
      <span aria-hidden="true">→</span>
      <Direction desk={desk} field="targetDialect" />
    </div>
  );
  const extra = ready && (
    <>
      {!narrow && (
        <button type="button" className="text-button" onClick={() => desk.focusDocument('input')}>
          核对原始 SQL
        </button>
      )}
      <label className="rp-line sql-notes">
        <input type="checkbox" checked={comments} onChange={(e) => include(e.target.checked)} />
        下载时包含核对注释（复制仅含 SQL）
      </label>
      <button type="button" className="secondary-button" title="导出结果文件" onClick={download}>
        下载 {name(target)} .sql
      </button>
      {desk.resultRouting}
    </>
  );
  const buttons = ready && narrow && !maximized && (
    <SelectMode<Side>
      active={side}
      label="SQL 对照"
      change={show}
      choices={[
        ['input', '原始 SQL'],
        ['output', '转换结果'],
        ['changes', '变化 · ' + checks.length],
      ]}
    />
  );
  return (
    <Frame
      inputLabel="原始 SQL"
      outputLabel="转换结果"
      settings={settings}
      runFirst
      showRouting={false}
      extra={extra}
      onShow={onShow}
      accept=".sql,.txt"
    >
      {buttons}
      <Pair className="sql-compare" single={!ready || narrow}>
        <Code
          side="input"
          title={name(source) + ' 原文'}
          language="sql"
          placeholder="粘贴原始 SQL"
          hidden={narrow && display !== 'input' && maximized !== 'input'}
          highlight={ready ? left : undefined}
          onCursor={(_, __, n) => position('input', n)}
        />
        <Code
          side="output"
          title={name(target) + ' SQL · 待核 ' + checks.length + ' 项'}
          language="sql"
          value={body}
          hidden={!ready || (narrow && display !== 'output' && maximized !== 'output')}
          highlight={ready ? right : undefined}
          copyLabel={'复制 ' + name(target) + ' SQL'}
          onCursor={(_, __, n) => position('output', n)}
        />
      </Pair>
      {ready && !maximized && (
        <div className="tr-columns sql-checks">
          {!checks.length && (
            <p role="status" className="tr-note">
              当前转换未给出额外核对项。
            </p>
          )}
          {checks.map((c) => (
            <article className="report-card" key={c.index} data-current={item === c && !cursor}>
              <header className="tr-head">
                <button
                  type="button"
                  className="text-button"
                  aria-expanded={opened.includes(c.index)}
                  onClick={() => locate(c.index)}
                >
                  <span>{String(c.index + 1).padStart(2, '0')}</span>
                  {c.title}
                </button>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    select(c.index);
                    mark(undefined);
                    show('input');
                    desk.focusDocument('input');
                  }}
                >
                  原文第 {c.before} 行
                </button>
              </header>
              <p className="tr-pad">{c.note}</p>
              {opened.includes(c.index) && (
                <div className="tr-foot">
                  <code>{task.input.split(/\r?\n/)[c.before - 1]}</code>
                  <code>{body.split(/\r?\n/)[c.after - 1]}</code>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      select(c.index);
                      mark(undefined);
                      show('output');
                      desk.focusDocument('output');
                    }}
                  >
                    查看转换第 {c.after} 行
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </Frame>
  );
}
