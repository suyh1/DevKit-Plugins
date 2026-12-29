import { useEffect, useMemo, useState } from 'devkit:react';
import { SelectMode, reportRows } from '../../../tool-ui/TextReports';
import type { TextDesk } from '../../../tool-ui/tool-types';
import { riskRows, rollbackLines } from '../ddl-view';
import { Direction, name } from './Direction';

function tone(level: string) {
  return level === '高危' ? 'bad' : level.startsWith('中') ? 'warn' : level === '低风险' ? 'good' : undefined;
}

export function Risks(desk: TextDesk) {
  const { task, Frame, Code, busy, ready, maximized } = desk;
  const o = task.options;
  const rollback = o.outputMode === 'rollback';
  const [filter, choose] = useState('');
  const [id, select] = useState(0);
  const [limit, show] = useState(40);
  const [step, move] = useState(0);
  const [open, inspect] = useState(true);
  useEffect(() => {
    choose('');
    select(0);
    move(0);
    show(40);
    inspect(true);
  }, [task.input, o.target, o.dialect]);
  const entries = useMemo(
    () => (ready && !rollback ? riskRows(task.input, o.target || '', reportRows(task.output)) : []),
    [task.input, o.target, task.output, ready, rollback],
  );
  const commands = useMemo(
    () => (ready && rollback ? rollbackLines(task.input, task.output) : []),
    [task.input, task.output, ready, rollback],
  );
  const filtered = entries.filter((r) => !filter || filter === r.level);
  const current = filtered.find((r) => r.index === id) ?? filtered[0];
  const command = commands[step] ?? commands[0];
  const origin = rollback ? command?.origin : current?.origin;
  const many = entries.length > 4 && !maximized;
  const levels = new Map<string, number>();
  for (const row of entries) levels.set(row.level, (levels.get(row.level) ?? 0) + 1);
  const tables = new Set(entries.map((e) => e.table));
  const short = tables.size === 1 && current?.table !== '-';
  const next = filtered[(filtered.indexOf(current) + 1) % filtered.length];
  function pick(index: number) {
    select(index);
    inspect(true);
    const pos = filtered.findIndex((row) => row.index === index);
    if (pos >= limit) show(limit + 40);
  }
  function swap() {
    desk.edit({
      input: o.target || '',
      fileName: o.targetFileName || undefined,
      encoding: o.targetEncoding || undefined,
      options: {
        ...o,
        target: task.input,
        targetFileName: task.fileName || '',
        targetEncoding: task.encoding || '',
      },
    });
  }
  const settings = (
    <>
      <Direction desk={desk} field="dialect" />
      <SelectMode
        label="结果类型"
        choices={[
          ['report', '风险评估'],
          ['rollback', '回滚草案'],
        ]}
        active={rollback ? 'rollback' : 'report'}
        disabled={busy}
        change={(mode) => {
          if (mode !== o.outputMode) desk.option({ outputMode: mode }, ready);
        }}
      />
      {ready && !rollback && (
        <select
          aria-label="风险等级"
          value={filter}
          onChange={(e) => {
            choose(e.target.value);
            show(40);
            inspect(true);
          }}
        >
          <option value="">全部风险 · {entries.length}</option>
          {[...levels].map(([label, n]) => (
            <option key={label} value={label}>
              {label} · {n}
            </option>
          ))}
        </select>
      )}
    </>
  );
  const extra = ready && !rollback && (
    <>
      <button type="button" className="text-button" title="复制结果" onClick={() => desk.copy(task.output)}>
        复制完整报告
      </button>
      <button type="button" className="secondary-button" title="导出结果文件" onClick={desk.download}>
        下载评估报告
      </button>
      {desk.resultRouting}
    </>
  );
  const source = (
    <Code
      side="input"
      title="变更脚本"
      language="sql"
      highlight={origin?.line}
      placeholder="粘贴 ALTER TABLE、CREATE INDEX 等 DDL"
      actions={
        <button type="button" className="text-button" disabled={busy || (!task.input && !o.target)} onClick={swap}>
          交换变更与旧表
        </button>
      }
    />
  );
  const target = (
    <Code
      side="target"
      title="旧表结构"
      language="sql"
      highlight={current?.oldLine}
      label="旧表结构"
      placeholder="可选。粘贴原 CREATE TABLE 语句以核对字段和回滚依据"
    />
  );
  const list = ready && !rollback && !maximized && (
    <section className="report-card sr-list output-card" tabIndex={-1}>
      <header className="tr-head">
        <h2>{short ? current?.table : '变更对象'}</h2>
        <div className="rp-line">
          {[...levels].map(([label, n]) => (
            <span key={label} className="tr-value" data-tone={tone(label)}>
              {label} {n}
            </span>
          ))}
        </div>
      </header>
      <div className="tr-list">
        {filtered.slice(0, limit).map((row) => (
          <button key={row.index} type="button" aria-pressed={row === current} onClick={() => pick(row.index)}>
            <span className="tr-value" data-tone={tone(row.level)}>
              {row.level}
            </span>
            <b>{short ? row.name : row.object}</b>
            <span>{row.action}</span>
          </button>
        ))}
      </div>
      {filtered.length > limit && (
        <div className="tr-foot">
          <span>
            {limit} / {filtered.length} 项
          </span>
          <button type="button" className="text-button" onClick={() => show(limit + 40)}>
            再显示 40 项
          </button>
        </div>
      )}
    </section>
  );
  const detail = current && !maximized && (
    <section className="report-card sr-detail">
      <header className="tr-head">
        <button type="button" aria-expanded={open} className="text-button" onClick={() => inspect(!open)}>
          <b>{current.object}</b>
          <span className="tr-value" data-tone={tone(current.level)}>
            {current.risk}
          </span>
        </button>
        {origin && (
          <button type="button" className="text-button" onClick={() => desk.focusDocument('input', origin.from)}>
            原文第 {origin.line} 行
          </button>
        )}
      </header>
      {open && (
        <div className="tr-pad">
          {current.action.endsWith('COLUMN') && (
            <div className="sr-columns">
              {current.needsOld && (
                <div>
                  <small>旧定义</small>
                  <code>
                    {current.old ||
                      (current.ambiguous ? '存在同名表，请使用完整表名' : '缺少旧表定义，无法核实原字段')}
                  </code>
                </div>
              )}
              <div>
                <small>变更后</small>
                <code>{current.next || '删除字段'}</code>
              </div>
            </div>
          )}
          <p>{current.reason}</p>
          <p className="tr-note">{current.suggestion}</p>
        </div>
      )}
      {filtered.length > 1 && (
        <footer className="tr-foot">
          <span>
            第 {filtered.indexOf(current) + 1} / {filtered.length} 项
          </span>
          <button type="button" className="text-button" onClick={() => pick(next.index)}>
            下一项 · {next.name}
          </button>
        </footer>
      )}
    </section>
  );
  const result = ready && rollback && (
    <Code
      side="output"
      language="sql"
      title={name(o.dialect) + ' · 回滚 SQL 草案'}
      copyLabel="复制回滚草案"
      highlight={command?.line}
      actions={
        <>
          <button type="button" className="secondary-button" title="导出结果文件" onClick={desk.download}>
            下载回滚 .sql
          </button>
          {desk.resultRouting}
        </>
      }
      heading={
        <div className="rp-line sql-context">
          <span>按原变更逆序生成。{o.target?.trim() ? '已提供旧表结构，请核对字段定义和约束。' : '未提供旧表结构，请补全原字段、索引和约束。'}删除的数据需通过备份恢复。</span>
          {command && (
            <select aria-label="回滚对应变更" value={step} onChange={(e) => move(+e.target.value)}>
              {commands.map((c) => (
                <option key={c.index} value={c.index}>
                  草案 {c.index + 1} ← 原变更 {c.origin.id} · {c.origin.clause.slice(0, 55)}
                </option>
              ))}
            </select>
          )}
          {origin && (
            <button type="button" className="text-button" onClick={() => desk.focusDocument('input', origin.from)}>
              原文第 {origin.line} 行
            </button>
          )}
        </div>
      }
    />
  );
  return (
    <Frame
      inputLabel="变更脚本"
      second="旧表结构"
      outputLabel={rollback ? '回滚 SQL' : '风险列表'}
      settings={settings}
      extra={extra}
      showRouting={false}
      accept=".sql,.txt"
      secondAccept=".sql,.txt"
      inputExtra={
        <button
          type="button"
          disabled={busy || !o.target}
          onClick={() => desk.edit({ options: { ...o, target: '', targetFileName: '', targetEncoding: '' } })}
        >
          清空旧表结构
        </button>
      }
    >
      <div className="sr-grid" data-many={many} data-full={!!maximized}>
        {list}
        {detail}
        {result}
        {source}
        {target}
      </div>
    </Frame>
  );
}
