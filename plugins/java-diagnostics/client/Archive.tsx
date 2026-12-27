import { useState, useMemo } from 'devkit:react';
import { TextInput } from 'devkit:TextControl';
import { copyText } from 'devkit:motion-primitives';
import { FileFrame, Detail, Export } from '../../../tool-ui/FileReports';
import { RecordTable, csvRows } from '../../../tool-ui/RecordGrid';
import type { FileDesk } from '../../../tool-ui/tool-types';
import type { JarView } from '../jar';

type Desk = FileDesk<JarView>;
const bytes = (n: string | number) => Number(n).toLocaleString() + ' B';

function Entries({ text, info }: { text: string; info: JarView }) {
  const [filter, change] = useState('全部');
  const [query, search] = useState('');
  const [selection, select] = useState<number>();
  const [limit, expand] = useState(100);
  const [open, show] = useState<'manifest' | 'records'>();
  const [feedback, note] = useState('');
  const [header, ...rows] = useMemo(() => csvRows(text), [text]);
  const files = useMemo(
    () =>
      rows.map(([path, size, compressed, crc, category, names], index) => {
        const split = path.lastIndexOf('/');
        return {
          path,
          size,
          compressed,
          crc,
          category,
          names: +names,
          index,
          directory: path.slice(0, split + 1),
          name: path.slice(split + 1),
        };
      }),
    [text],
  );
  type Entry = (typeof files)[number];
  const needle = query.trim().toLocaleLowerCase();
  const visible = files.filter(
    (f) =>
      f.path.toLocaleLowerCase().includes(needle) &&
      (filter === '全部' || (filter === '同名' ? f.names > 1 : f.category === filter)),
  );
  const current =
    visible.find((f) => f.index === selection) ?? visible.find((f) => f.category === '资源') ?? visible[0];
  const compact = files.length <= 3;
  function reset() {
    note('');
    select(undefined);
    expand(100);
  }
  const groups = new Map<string, Entry[]>();
  for (const row of visible.slice(0, limit)) {
    const path = compact ? '' : row.directory;
    if (!groups.has(path)) groups.set(path, []);
    groups.get(path)!.push(row);
  }
  function button(entry: Entry) {
    return (
      <button
        type="button"
        key={entry.index}
        className="text-button"
        title={entry.path}
        aria-pressed={entry === current}
        aria-label={entry.path}
        onClick={() => {
          select(entry.index);
          note('');
        }}
      >
        <span>{compact ? entry.path : entry.name}</span>
        <span>{bytes(entry.size)}</span>
      </button>
    );
  }
  return (
    <div className="ja-desk" data-compact={compact}>
      <section className="report-card ja-list">
        <header className="fr-controls">
          <h2>归档目录</h2>
          <select
            aria-label="归档分类"
            value={filter}
            onChange={(e) => {
              change(e.target.value);
              reset();
            }}
          >
            {['全部', 'Manifest', '资源', '嵌套依赖', '同名'].map((kind) => (
              <option key={kind} value={kind}>
                {kind} ·{' '}
                {kind === '全部'
                  ? files.length
                  : files.filter((f) => (kind === '同名' ? f.names > 1 : f.category === kind)).length}
              </option>
            ))}
          </select>
          <TextInput
            type="search"
            className="fr-query"
            aria-label="查找完整路径"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              reset();
            }}
            placeholder="查找完整路径"
          />
        </header>
        <div className="ja-tree">
          {[...groups].map(([dir, entries]) =>
            dir ? (
              <details key={dir} open>
                <summary>
                  {dir.slice(0, -1)} <small>{entries.length} 项</small>
                </summary>
                {entries.map(button)}
              </details>
            ) : (
              entries.map(button)
            ),
          )}
          {!visible.length && (
            <p className="fr-empty" role="status">
              {files.length ? '未找到对应路径' : '归档内没有文件。'}
            </p>
          )}
        </div>
        <footer className="fr-footer">
          <span>
            {Math.min(limit, visible.length)} / {visible.length} 项
          </span>
          {visible.length > limit && (
            <button type="button" className="text-button" onClick={() => expand(limit + 100)}>
              再显示 100 项
            </button>
          )}
          <button type="button" className="text-button" onClick={() => show('records')}>
            查看完整目录 · {files.length} 项
          </button>
        </footer>
      </section>
      <div className="ja-side">
        <section className="report-card">
          <header className="fr-controls">
            <h2>主清单</h2>
            {info.manifest !== undefined && (
              <button type="button" className="text-button" onClick={() => show('manifest')}>
                查看原文
              </button>
            )}
          </header>
          <div className="ja-summary">
            <div>
              <strong>
                {info.skipped
                  ? '清单超过 1 MiB，已跳过预览'
                  : info.manifest === undefined
                    ? '没有主清单'
                    : info.main || '未声明入口类'}
              </strong>
              {info.version && (
                <span className="fr-pill" data-kind="good">
                  版本 {info.version}
                </span>
              )}
            </div>
            <div>
              <span>嵌套依赖 {info.nested} 个</span>
              <span>同名文件 {info.duplicates} 组</span>
            </div>
          </div>
        </section>
        {current && (
          <section className="report-card ja-record">
            <header className="fr-controls">
              <h2>{current.name}</h2>
              <span className="fr-pill">{current.category}</span>
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  copyText(current.path)
                    .then(() => note('已复制完整路径'))
                    .catch(() => note('复制失败，可选择文字手动复制'))
                }
              >
                复制完整路径
              </button>
            </header>
            <div className="ja-summary">
              <code>{current.path}</code>
              {feedback && <small role="status">{feedback}</small>}
              <div>
                文件大小 <b>{bytes(current.size)}</b>
              </div>
              <div>
                压缩后 <b>{bytes(current.compressed)}</b>
              </div>
              <div>
                CRC32 <code>{current.crc || '未提供'}</code>
              </div>
              {!compact && (
                <>
                  <div>
                    目录 <code>{current.directory || '根目录'}</code>
                  </div>
                  <div>
                    同名文件 <b>{current.names} 个</b>
                  </div>
                </>
              )}
            </div>
          </section>
        )}
      </div>
      {open === 'manifest' && (
        <Detail title="主清单原文" close={() => show(undefined)}>
          <pre className="ja-original">{info.manifest}</pre>
          {info.truncated && <p>仅预览前 4096 个字符。</p>}
        </Detail>
      )}
      {open === 'records' && (
        <Detail title="完整归档目录" close={() => show(undefined)}>
          <RecordTable
            scope="archive"
            title={<h2>{files.length} 个文件</h2>}
            header={header}
            rows={rows}
            caption="归档记录"
            filterLabel="在完整目录中查找"
            numeric={new Set([1, 2, 5])}
          />
        </Detail>
      )}
    </div>
  );
}
export function Archive(desk: Desk) {
  const report = desk.report;
  return (
    <FileFrame
      structured
      desk={desk}
      source="归档"
      accept=".jar,.war,.zip"
      action="检查归档"
      beforeRun={report?.details && <span className="ja-size">展开 {bytes(report.details.size)}</span>}
      commands={report && <Export desk={desk} label="下载归档 CSV" copy="复制归档 CSV" />}
      hint="读取归档目录和主清单，不执行文件或解开嵌套依赖。"
    >
      {report?.details && <Entries text={report.rows} info={report.details} />}
    </FileFrame>
  );
}
