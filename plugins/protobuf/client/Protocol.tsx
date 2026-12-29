import { useEffect, useMemo, useRef, useState } from 'devkit:react';
import { TextInput } from 'devkit:TextControl';
import { reportRows, SelectMode } from '../../../tool-ui/TextReports';
import type { TextDesk } from '../../../tool-ui/tool-types';
import { declarations, changeList, changePayload } from '../locations';
import { Decoded } from './Decoded';

type Mode = 'diff' | 'encode' | 'decode';
type Source = { input: string; fileName?: string; encoding?: string };
const modes = [
  ['diff', '兼容性'],
  ['encode', '编码'],
  ['decode', '解码'],
] as const;
const base = '基准 .proto',
  next = '新版 .proto';

function useChanges(desk: TextDesk, enabled: boolean) {
  const { task } = desk;
  const [query, search] = useState('');
  const [scope, filter] = useState('');
  const [batch, move] = useState(0);
  const [name, choose] = useState('');
  const [page, turn] = useState(0);
  const [id, select] = useState<number>();
  const [term, find] = useState('');
  function first() {
    turn(0);
    select(undefined);
  }
  function reset() {
    first();
    move(0);
    choose('');
    filter('');
    search('');
    find('');
  }
  useEffect(reset, [task.output, task.input, task.options.target]);
  const groups = useMemo(() => changeList(enabled ? reportRows(task.output) : []), [enabled, task.output]);
  const keys = useMemo(
    () => [...groups.keys()].filter((k) => k.toLowerCase().includes(query.trim().toLowerCase())),
    [groups, query],
  );
  const names = keys.slice(batch, batch + 100);
  const full = names.includes(name) ? name : names[0];
  const rows = groups.get(full) ?? [];
  const needle = term.toLowerCase().trim();
  const shown = rows.filter(
    (item) =>
      (!scope || item.conclusion === scope) &&
      (!needle ||
        [item.num, item.before, item.after, item.reason].some((text) => text.toLowerCase().includes(needle))),
  );
  const items = shown.slice(page, page + 40);
  const current = items.find((item) => item.index === id) ?? items[0];
  const repeated = groups.size > 1;
  function messages() {
    return (
      repeated && (
        <div className="rp-line">
          <TextInput
            aria-label="筛选消息全名"
            type="search"
            placeholder="搜索消息全名"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              move(0);
              first();
            }}
          />
          {!!names.length && (
            <select
              aria-label="按消息查看字段变化"
              value={full}
              onChange={(e) => {
                choose(e.target.value);
                find('');
                filter('');
                first();
              }}
            >
              {names.map((key) => (
                <option key={key} value={key}>
                  {key} · {groups.get(key)!.length} 项
                </option>
              ))}
            </select>
          )}
          {keys.length > 100 && (
            <>
              <button
                type="button"
                className="text-button"
                disabled={!batch}
                onClick={() => {
                  move(batch - 100);
                  first();
                }}
              >
                上一批消息
              </button>
              <span className="tr-note">
                {batch + 1}–{batch + names.length} / {keys.length}
              </span>
              <button
                type="button"
                className="text-button"
                disabled={batch + 100 >= keys.length}
                onClick={() => {
                  move(batch + 100);
                  first();
                }}
              >
                下一批消息
              </button>
            </>
          )}
        </div>
      )
    );
  }
  const body = (
    <section className="report-card output-card proto-fields" tabIndex={-1}>
      <header className="tr-head">
        <h2>{full ? full.replace(/^\./, '') + ' · ' + rows.length + ' 项变化' : '字段变化'}</h2>
        {messages()}
        {!!rows.length && (
          <div className="rp-line">
            <TextInput
              type="search"
              aria-label="查找字段或变化"
              placeholder="查找字段或变化"
              value={term}
              onChange={(e) => {
                find(e.target.value);
                first();
              }}
            />
            <select
              aria-label="兼容结论"
              value={scope}
              onChange={(e) => {
                filter(e.target.value);
                first();
              }}
            >
              <option value="">全部结论</option>
              {[...new Set(rows.map((item) => item.conclusion))].map((key) => (
                <option key={key}>{key}</option>
              ))}
            </select>
            {(term || query || scope) && (
              <button type="button" className="text-button" onClick={reset}>
                清除筛选
              </button>
            )}
          </div>
        )}
        <div className="rp-line">
          <button type="button" className="text-button" title="复制结果" onClick={() => desk.copy(task.output)}>
            复制完整报告
          </button>
          <button type="button" className="secondary-button" title="导出结果文件" onClick={desk.download}>
            下载报告
          </button>
          {desk.resultRouting}
        </div>
      </header>
      {!items.length ? (
        <p role="status" className="tr-pad">
          {!groups.size ? '未发现需要核对的消息变化。' : !full ? '没有匹配的消息。' : '此消息没有符合筛选的变化。'}
        </p>
      ) : (
        <>
          <div className="proto-head">
            <span>字段号</span>
            <span>基准</span>
            <span>新版</span>
            <span>变化</span>
          </div>
          <div className="tr-list" key={full + ':' + page}>
            {items.map((item) => (
              <button
                type="button"
                key={item.index}
                aria-pressed={item === current}
                onClick={() => select(item.index)}
              >
                <span>{item.num || '消息'}</span>
                <code>{item.before || '—'}</code>
                <code>{item.after || '—'}</code>
                <span
                  className="tr-value"
                  data-tone={item.reserved && !item.reason.includes('必填') ? 'good' : 'warn'}
                >
                  {item.conclusion}
                  {item.reserved
                    ? ' · 已删除'
                    : item.reason.startsWith('字段号') && item.conclusion !== '字段号复用或重命名'
                      ? ' · 重命名或复用'
                      : ''}
                </span>
              </button>
            ))}
          </div>
          <div className="tr-foot">
            {current && (
              <span role="status">
                {current.num ? '字段 ' + current.num + ' · ' : ''}
                {current.reason}
              </span>
            )}
            <span>
              {page + 1}–{page + items.length} / {shown.length} 项
            </span>
            {shown.length > 40 && (
              <div className="rp-line">
                <button type="button" className="text-button" disabled={!page} onClick={() => turn(page - 40)}>
                  上一页
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={page + 40 >= shown.length}
                  onClick={() => turn(page + 40)}
                >
                  下一页
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
  return { current, body };
}

export function Protocol(desk: TextDesk) {
  const { task, ready, busy, Code, Pair, Frame, maximized } = desk;
  const o = task.options;
  const mode: Mode = o.mode === 'encode' || o.mode === 'decode' ? o.mode : 'diff';
  const diff = mode === 'diff',
    encode = mode === 'encode';
  const left = diff
    ? base
    : task.input && !task.input.includes('{')
      ? 'Base64 描述符集'
      : '.proto 或 Base64 描述符集';
  const right = diff ? next : encode ? 'JSON 消息' : 'Protobuf Base64';
  const draft = useRef<{
    schema?: Source;
    codec?: Source;
    files: Partial<Record<Mode, { targetFileName: string; targetEncoding: string }>>;
  }>({ files: {} });
  function change(to: Mode) {
    if (to === mode) return;
    const data = changePayload(o, 'mode', to, ready ? task.output : undefined);
    draft.current[diff ? 'schema' : 'codec'] = {
      input: task.input,
      fileName: task.fileName,
      encoding: task.encoding,
    };
    draft.current.files[mode] = { targetFileName: o.targetFileName || '', targetEncoding: o.targetEncoding || '' };
    const source = draft.current[to === 'diff' ? 'schema' : 'codec'];
    desk.edit({
      ...source,
      options: { ...o, mode: to, ...data, ...(o['draft-' + to] ? draft.current.files[to] : {}) },
    });
  }
  function swap() {
    desk.edit(
      {
        input: o.target || '',
        fileName: o.targetFileName || undefined,
        encoding: o.targetEncoding || undefined,
        options: {
          ...o,
          target: task.input,
          targetFileName: task.fileName || '',
          targetEncoding: task.encoding || '',
        },
      },
      ready,
    );
  }
  const { current, body } = useChanges(desk, ready && diff);
  const a = useMemo(() => (ready && diff ? declarations(task.input) : null), [ready, diff, task.input]);
  const b = useMemo(() => (ready && diff ? declarations(o.target || '') : null), [ready, diff, o.target]);
  const before = current && a?.(current.full, current.num);
  const after = current && b?.(current.full, current.num);
  const main = (
    <>
      <SelectMode label="字段对比、消息编码或解码" choices={modes} active={mode} change={change} disabled={busy} />
      {diff ? (
        <button type="button" className="text-button" disabled={busy || (!task.input && !o.target)} onClick={swap}>
          交换两份文本
        </button>
      ) : (
        <label className="rp-line">
          消息全名{' '}
          <TextInput
            type="text"
            disabled={busy}
            aria-label="消息全名"
            placeholder="单个消息可留空"
            value={o.messageType || ''}
            onChange={(e) => desk.option({ messageType: e.target.value })}
          />
        </label>
      )}
    </>
  );
  return (
    <Frame
      settings={main}
      inputLabel={left}
      second={right}
      outputLabel={diff ? '字段变化' : encode ? '编码结果' : '解码结果'}
      showRouting={false}
      accept={diff ? '.proto,.txt' : '.proto,.txt,.b64'}
      secondAccept={diff ? '.proto,.txt' : encode ? '.json,.txt' : '.txt,.b64'}
      inputExtra={
        <button
          type="button"
          disabled={!o.target || busy}
          onClick={() => desk.edit({ options: { ...o, target: '', targetFileName: '', targetEncoding: '' } })}
        >
          清空{right}
        </button>
      }
      extra={
        ready &&
        !diff && (
          <>
            <button type="button" className="text-button" title="导出结果文件" onClick={desk.download}>
              下载结果
            </button>
            {desk.resultRouting}
          </>
        )
      }
    >
      <Pair className="proto-compare">
        <Code
          side="input"
          title={left}
          language="text"
          placeholder={diff ? '粘贴基准消息定义' : '粘贴消息定义或 FileDescriptorSet 的 Base64 文本'}
          highlight={before?.line}
          marks={before ? [{ ...before, active: true }] : undefined}
        />
        <Code
          side="target"
          title={right}
          label={right}
          language={encode ? 'json' : 'text'}
          placeholder={'粘贴' + right}
          highlight={after?.line}
          marks={after ? [{ ...after, active: true }] : undefined}
        />
      </Pair>
      {ready && diff && !maximized && body}
      {ready &&
        !diff &&
        (encode ? (
          task.output.length <= 160 ? (
            !maximized && (
              <section className="report-card tr-head output-card proto-wire" tabIndex={-1}>
                <h2>Protobuf Base64</h2>
                {task.output ? (
                  <TextInput
                    readOnly
                    aria-label="编码结果"
                    type="text"
                    value={task.output}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                ) : (
                  <span role="status">空消息 · 0 字节</span>
                )}
                <button
                  type="button"
                  className="text-button"
                  title="复制结果"
                  onClick={() => desk.copy(task.output)}
                >
                  复制 Base64
                </button>
              </section>
            )
          ) : (
            <Code side="output" title="Protobuf Base64" copyLabel="复制 Base64" language="text" />
          )
        ) : (
          <Decoded desk={desk} />
        ))}
    </Frame>
  );
}
