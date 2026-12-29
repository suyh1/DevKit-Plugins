import { useMemo, useState, useEffect } from 'devkit:react';
import { useSources } from '../../../tool-ui/TextReports';
import type { TextDesk } from '../../../tool-ui/tool-types';
import { queryPairs, queryDetails } from '../queries';

export function Queries(desk: TextDesk) {
  const { Frame, Code, task, ready, narrow, maximized } = desk;
  const [selected, choose] = useState(0);
  const [limit, more] = useState(40);
  const [parameter, pick] = useState(0);
  const [bound, expand] = useState(80);
  useEffect(() => {
    choose(0);
    more(40);
    pick(0);
    expand(80);
  }, [task.input]);
  const records = useMemo(
    () => (ready ? queryPairs(task.input, task.output) : []),
    [ready, task.input, task.output],
  );
  const item = records[selected] ?? records[0];
  const details = useMemo(() => (item ? queryDetails(item) : undefined), [item]);
  const values = details?.values ?? [];
  const current = values[parameter] ?? values[0];
  const slot = current?.slot;
  const lines = useMemo(() => (ready ? task.input.split(/\r?\n/) : []), [task.input, ready]);
  const pinned = !narrow && records.length === 1 && lines.length <= 2;
  const docs = useSources(desk, { title: 'MyBatis 日志', meta: records.length + ' 条查询', pinned });
  const one = records.length === 1;
  const route = desk.routes?.find((r) => r.id === 'sql');
  const range = item?.prepare ?? item?.parameters;
  const shared = ready && (
    <>
      <button type="button" className="text-button" title="复制结果" onClick={() => desk.copy(task.output)}>
        复制全部 · {records.length} 条
      </button>
      {route && (
        <button type="button" className="secondary-button" onClick={() => route.send()}>
          {one ? "发送此句到 SQL" : "发送全部 " + records.length + " 句到 SQL"}
        </button>
      )}
      {desk.resultRouting}
      <button type="button" title="导出结果文件" className="text-button" onClick={desk.download}>
        下载 .sql
      </button>
    </>
  );
  function locate(pos?: number) {
    docs.reveal('input', pos);
  }
  function target(i: number) {
    choose(i);
    pick(0);
    expand(80);
    if (narrow) desk.focusDocument('output');
  }
  const heading = (
    <div className="sql-context rp-line">
      <span>{range?.thread}</span>
      <span>{values.length} 个参数</span>
      {!details?.paired && (
        <span className="tr-value" data-tone="warn">
          请核对配对
        </span>
      )}
      {range && (
        <button type="button" className="text-button rp-end" onClick={() => locate(range.offset)}>
          原文第 {item.range}
        </button>
      )}
    </div>
  );
  return (
    <Frame
      settings={docs.strip}
      commands={desk.largeReport}
      extra={shared}
      onShow={docs.onShow}
      showRouting={false}
      inputLabel="日志原文"
      outputLabel="还原查询"
      accept=".log,.txt"
    >
      <div className="sql-queries" data-many={ready && !one} data-active={ready && !maximized}>
        {ready && !one && !maximized && (
          <section className="report-card sq-list">
            <header className="tr-head">
              <h2>日志配对</h2>
              <small>{records.length} 条</small>
            </header>
            <div className="tr-list">
              {records.slice(0, limit).map((record) => (
                <button
                  type="button"
                  aria-pressed={record === item}
                  key={record.index}
                  onClick={() => target(record.index)}
                >
                  <span>{String(record.index + 1).padStart(2, '0')}</span>
                  <b>{record.operation}</b>
                  <span>{record.table}</span>
                  <span>{record.range}</span>
                </button>
              ))}
            </div>
            {records.length > limit && (
              <footer className="tr-foot">
                <span>
                  已载入 {limit} / {records.length}
                </span>
                <button type="button" className="text-button" onClick={() => more(limit + 40)}>
                  再显示 40 条
                </button>
              </footer>
            )}
          </section>
        )}
        {item && details && (
          <>
            <Code
              side="output"
              title={
                <>
                  <b>{item.operation}</b> {item.table}
                </>
              }
              language="sql"
              heading={heading}
              hideTools
              label="还原 SQL"
              value={details.text}
              highlight={slot?.line}
              marks={slot ? [{ from: slot.from, to: slot.to, active: true }] : undefined}
              actions={
                <button type="button" className="text-button" onClick={() => desk.copy(item.sql)}>
                  复制此句
                </button>
              }
              footer={
                <>
                  {slot && (
                    <span>
                      第 {slot.line} 行 · 参数 #{parameter + 1}
                    </span>
                  )}
                  {item.prepare && (
                    <button
                      type="button"
                      className="text-button rp-end"
                      onClick={() => locate(item.prepare?.offset)}
                    >
                      查看 Prepared SQL
                    </button>
                  )}
                </>
              }
            />
            {!maximized && (
              <section className="report-card sq-params">
                <header className="tr-head">
                  <h2>参数来源</h2>
                  {item.parameters && (
                    <button type="button" className="text-button" onClick={() => locate(item.parameters?.offset)}>
                      参数日志第 {item.parameters.line} 行
                    </button>
                  )}
                </header>
                {values.length > 0 ? (
                  <>
                    {!one && (
                      <div className="sq-fields">
                        <span>序号</span>
                        <span>字段</span>
                        <span>类型</span>
                        <span>参数值</span>
                      </div>
                    )}
                    <div className="tr-list">
                      {values.slice(0, bound).map((v, i) => (
                        <button type="button" key={i} aria-pressed={current === v} onClick={() => pick(i)}>
                          <span>#{i + 1}</span>
                          <span>{v.slot?.field || '—'}</span>
                          <span>{v.type}</span>
                          <code>{v.value || "''"}</code>
                        </button>
                      ))}
                    </div>
                    {values.length > bound && (
                      <button type="button" className="text-button" onClick={() => expand(bound + 80)}>
                        再显示 80 个参数
                      </button>
                    )}
                    {current && (
                      <div className="tr-foot">
                        <span>原值与类型</span>
                        <code>{current.raw}</code>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="tr-pad">{item.parameters ? '此句没有绑定参数。' : '未找到对应的 Parameters。'}</p>
                )}
              </section>
            )}
          </>
        )}
        {item && !pinned && !maximized && !docs.visible('input') && (
          <section className="report-card sq-pair-source">
            <header className="tr-head">
              <h2>配对日志</h2>
              <button type="button" className="text-button" onClick={() => locate(range?.offset)}>
                编辑日志
              </button>
            </header>
            <div className="tr-pad">
              {[item.prepare, item.parameters].map(
                (row) =>
                  row && (
                    <div key={row.line}>
                      <span>{row.line}</span>
                      <code>{lines[row.line - 1]}</code>
                    </div>
                  ),
              )}
            </div>
          </section>
        )}
        <Code
          side="input"
          title={pinned ? '配对日志' : 'MyBatis 日志'}
          placeholder="粘贴包含 Preparing 和 Parameters 的日志"
          language="text"
          highlight={range?.line}
          highlightEnd={range && item?.parameters?.line === range.line + 1 ? item.parameters.line : undefined}
          marks={
            item?.parameters && item?.prepare && item.parameters.line > item.prepare.line + 1
              ? [{ from: item.parameters.offset, to: item.parameters.end }]
              : undefined
          }
          hidden={!pinned && !docs.visible('input')}
        />
      </div>
    </Frame>
  );
}
