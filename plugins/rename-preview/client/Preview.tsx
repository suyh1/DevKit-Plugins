import { useEffect, useMemo, useRef, useState } from 'devkit:react';
import { Pick, TaskSurface, useList, Find, goTo } from '../../../tool-ui/TaskSurface';
import { ArrowRight } from 'devkit:icons';
import { namesFor } from '../names.mjs';

const conflict = ([, , status]) => status !== '候选 · 未检查磁盘' && status !== '不变';

// Highlight only spans created by a literal replacement or sequence number.
// A replacement word that was already in the original name is left alone.
function Name({ from, to, o, target }) {
  const value = target ? to : from;
  if (!to || from === to) return <code>{value}</code>;
  const { find, replace } = o;
  const parts = find ? from.split(find) : [from];
  const mark = target ? replace : find;
  const joined = parts.join(mark);
  const mask = new Array(value.length).fill(false);
  let start = 0;
  if (find !== replace)
    for (const part of parts.slice(0, -1)) {
      start += part.length;
      mask.fill(true, start, start + mark.length);
      start += mark.length;
    }
  if (target && o.start) {
    const pos = joined.lastIndexOf('.') > 0 ? joined.lastIndexOf('.') : joined.length;
    const width = value.length - joined.length;
    if (width > 0) mask.splice(pos, 0, ...Array(width).fill(true));
  }
  const runs = [];
  for (let i = 0; i < value.length; ) {
    let j = i + 1;
    while (j < value.length && mask[i] === mask[j]) j++;
    runs.push(mask[i] ? <mark key={i}>{value.slice(i, j)}</mark> : value.slice(i, j));
    i = j;
  }
  return <code>{runs}</code>;
}

function PreviewList({ result, o, exportsFor }) {
  const [only, filter] = useState(false);
  const [query, search] = useState('');
  const records = useMemo(() => {
    const term = query.trim().toLowerCase();
    return result.rows
      .map((entry, i) => ({ entry, n: i + 1 }))
      .filter(
        ({ entry }) =>
          (!only || conflict(entry)) && (!term || entry.some((value) => value.toLowerCase().includes(term))),
      );
  }, [query, result, only]);
  const list = useList(records);
  const problems = result.rows.filter(conflict).length;
  return (
    <section className="dk-card rn-results">
      <header className="dk-head dk-bar">
        <h2>改名预演</h2>
        <small>仅预演，未写入文件</small>
        <div className="dk-bar dk-end">
          <Find
            label="筛选文件名"
            value={query}
            onChange={(v) => {
              search(v);
              list.change(0);
            }}
          />
          <label className="dk-check">
            <input
              type="checkbox"
              checked={only}
              onChange={(e) => {
                filter(e.target.checked);
                list.change(0);
              }}
            />
            仅冲突（{problems}）
          </label>
          {exportsFor('全部 ' + result.rows.length + ' 项')}
        </div>
      </header>
      <div ref={list.pane} className="dk-pane rn-list">
        <table className="dk-table">
          <thead>
            <tr>
              <th scope="col">序号</th>
              <th scope="col">原文件名</th>
              <th scope="col">拟用名称</th>
              <th scope="col">核对</th>
            </tr>
          </thead>
          <tbody>
            {list.visible.map(({ entry, n }) => {
              const [from, to, status] = entry;
              return (
                <tr key={n}>
                  <td>{n}</td>
                  <td>
                    <Name {...{ from, to, o }} />
                  </td>
                  <td>
                    <Name {...{ from, to, o }} target />
                  </td>
                  <td>
                    {conflict(entry) ? (
                      <span className="dk-tag dk-caution">{status}</span>
                    ) : status === '不变' ? (
                      '不变'
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!records.length && (
          <p className="dk-line" role="status">
            {query ? '没有匹配的文件名。' : '所选清单中没有发现冲突。'}
          </p>
        )}
      </div>
      <footer className="dk-bar dk-foot">
        <span>清单 {records.length} 项 · 未核对磁盘占用</span>
        <div className="dk-end">{list.pager}</div>
      </footer>
    </section>
  );
}

export function Preview(props) {
  const {
    actions: { sample, status, execute, headingActions, receipt, error },
    o,
    task,
    d,
    result,
    option,
    edit,
    onNotice,
    busy,
    source,
    locate,
    relatedWorkspaces,
    copy,
  } = props;
  const [previous, remember] = useState(null);
  const chooser = useRef(null),
    version = useRef(0);
  const workspace = relatedWorkspaces?.find((entry) => entry.id === 'batch-rename');
  const available = previous?.id === task.id && previous.replacement === task.input;
  useEffect(() => {
    if (!available) remember(null);
    version.current++;
    return () => {
      version.current++;
    };
  }, [task.id, task.input, busy]);
  const names = useMemo(() => task.input.split(/\r?\n/).filter(Boolean), [task.input]);
  function collect(files) {
    if (files.length > 2000 || files.some((file) => /[\r\n]/.test(file.name))) {
      onNotice('最多选取 2,000 个文件，文件名不能含换行。', 'error');
      goTo(chooser.current);
      return;
    }
    const input = files.map((file) => file.name).join('\n');
    remember(
      task.input && input !== task.input
        ? { input: task.input, fileName: task.fileName, id: task.id, replacement: input }
        : null,
    );
    edit({ input, fileName: '' }, 0);
  }
  async function paste() {
    const ticket = ++version.current;
    try {
      const input = await navigator.clipboard.readText();
      if (ticket !== version.current) return;
      if (!input.trim()) {
        onNotice('剪贴板中没有文件名。', 'info');
        return;
      }
      if (input.length > 2_000_000) {
        onNotice('请先缩小清单。', 'error');
        return;
      }
      remember(null);
      edit({ input, fileName: '' }, 0);
    } catch {
      if (ticket !== version.current) return;
      locate(1);
      onNotice('请在清单中使用系统粘贴快捷键。', 'info');
    }
  }
  function field(index) {
    const f = d.fields[index];
    return (
      <input
        type="text"
        aria-label={f.label}
        placeholder={index === 2 ? '留空不编号' : f.label}
        disabled={busy || (index === 3 && !o.start)}
        value={o[f.key]}
        spellCheck={false}
        inputMode={index >= 2 ? 'numeric' : 'text'}
        className={index >= 2 ? 'rn-number' : ''}
        onChange={(e) => option(f.key, e.target.value)}
      />
    );
  }
  function firstTarget() {
    if (!names.length || names[0].length > 255) return;
    try {
      return namesFor([names[0]], o)[0];
    } catch {
      return;
    }
  }
  const example = firstTarget();
  return (
    <TaskSurface
      className="rn"
      actions={
        <>
          <label className="dk-bar">查找{field(0)}</label>
          <ArrowRight size={18} aria-label="替换为" />
          {field(1)}
          <label className="dk-bar">编号起点{field(2)}</label>
          <label className="dk-bar">位数{field(3)}</label>
          {example && (
            <code className="rn-example" title={names[0] + ' → ' + example}>
              {names[0]} → {example}
            </code>
          )}
          <div className="dk-bar dk-end">
            {headingActions}
            {execute}
          </div>
        </>
      }
    >
      {error}
      {source({
        title: '文件名清单',
        collapsed: !!result,
        rows: 20,
        placeholder: '每行一个文件名，也可导入清单或选择同目录的多个文件。',
        hint: status,
        tools: (
          <>
            {sample}
            <small>{names.length} 项 · 只提取名称</small>
            <Pick label="选取同一目录的文件" busy={busy} inputRef={chooser} onPick={collect} multiple>
              从文件取名
            </Pick>
            {available && (
              <button
                type="button"
                className="dk-button"
                disabled={busy}
                onClick={() => {
                  edit({ input: previous.input, fileName: previous.fileName }, 0);
                  remember(null);
                  goTo(chooser.current);
                }}
              >
                恢复选取前的清单
              </button>
            )}
            <button type="button" className="dk-button" disabled={busy} onClick={paste}>
              粘贴
            </button>
          </>
        ),
      })}
      {result && <PreviewList {...props} />}
      {receipt}
      {workspace && (
        <div className="dk-bar">
          <button type="button" className="dk-button" onClick={() => workspace.open()}>
            打开{workspace.name}
          </button>
          <button type="button" className="dk-button" onClick={() => copy(
            d.fields.map(({ key, label }) => label + '　' + (o[key] || '（留空）')).join('\n')
          )}>复制改名规则</button>
          <small>仅复制规则，不含文件名。请在桌面选择原目录，按规则重新预览并检查磁盘冲突。</small>
        </div>
      )}
    </TaskSurface>
  );
}
