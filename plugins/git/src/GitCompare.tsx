import { useRef, useState, useEffect, useMemo } from 'react';
import { useGitRead } from './git-api';
import { DiffText } from './GitReview';
import Skeleton from 'devkit:v1/Skeleton';

type Context = { portal: boolean; id: string; generation: number };
type FileRow = {
  path: string;
  status: string;
  added?: number;
  removed?: number;
  before: string;
  after: string;
  binary: boolean;
  oversized?: boolean;
  oldMode: string;
  newMode: string;
};
type Trace = {
  id: string;
  line: number;
  author: string;
  time: number;
  subject: string;
  path?: string;
  previous?: { commit: string; path?: string };
};
type Lineage = {
  rows: {
    id: string;
    author: string;
    date: string;
    subject: string;
    path: string;
    renamedFrom?: string;
    copiedFrom?: string;
  }[];
  more: boolean;
};
type Compare = Context & { base?: string; target: string; seen?: Set<string> };

function TraceResult({
  portal,
  id,
  generation,
  commit,
  path,
  line,
  traces,
  onJump,
}: {
  commit: string;
  path: string;
  line: number;
  traces: Map<string, Trace>;
  onJump: (trace: Trace) => void;
} & Context) {
  const key = JSON.stringify([commit, path, line]);
  const cached = traces.get(key);
  const result = useGitRead<Trace>(portal, 'trace-line', { id, commit, path, line }, !cached, generation);
  const data = cached || (!result.loading ? result.data : undefined);
  const error = !cached && result.error;
  useEffect(() => {
    if (!data || cached) return;
    if (traces.size >= 128) traces.delete(traces.keys().next().value!);
    traces.set(key, data);
  }, [cached, data, key, traces]);
  return (
    <span role="status" className="git-line-origin">
      {error ||
        (!data ? (
          '正在追溯…'
        ) : (
          <>
            <b>
              {data.author} · {new Date(data.time).toLocaleString()}
            </b>{' '}
            · {data.id.slice(0, 10)} · {data.subject}
            <br />
            {data.path || '路径无法解析'} · 原第 {data.line} 行
            {data.path && (
              <button className="text-button" type="button" onClick={() => onJump(data)}>
                查看来源提交
              </button>
            )}
            {data.previous ? (
              <>
                <br />
                上个版本 {data.previous.commit.slice(0, 10)}　{data.previous.path}
              </>
            ) : (
              ' · 无更早版本或历史不完整'
            )}
          </>
        ))}
    </span>
  );
}

function patchLines(data: { text: string; from?: string; truncated?: boolean } | undefined, target: string) {
  const cache = new Map<number, { line: number; commit: string }>();
  if (!data) return cache;
  let old = 0,
    next = 0,
    started = false;

  data.text.split('\n').forEach((s, i) => {
    const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(s);
    if (match) {
      old = Number(match[1]);
      next = Number(match[2]);
      started = true;
      return;
    }
    if (data.truncated && s === '… 差异较大，仅显示前段。') return;
    if (!started || !s || s[0] === '\\') return;
    if (s[0] === '-') {
      if (data.from) cache.set(i, { commit: data.from, line: old });
      old++;
    } else {
      cache.set(i, { commit: target, line: next++ });
      if (s[0] !== '+') old++;
    }
  });
  return cache;
}

function OriginDiff({ data, trace }: { data: { text: string; truncated: boolean }; trace: Trace }) {
  const [full, expand] = useState(false);
  const { lines, index } = useMemo(() => {
    const map = patchLines(data, trace.id);
    const lines = data.text.split('\n');
    for (const [index, src] of map)
      if (src.commit === trace.id && src.line === trace.line) return { lines, index };
    return { lines, index: -1 };
  }, [trace, data]);
  const excerpt = index >= 0 && lines.length > 21;
  const start = !full && excerpt ? Math.max(0, index - 8) : 0;
  return (
    <>
      {excerpt && (
        <div className="git-review-tools">
          <button type="button" className="text-button" aria-expanded={full} onClick={() => expand(!full)}>
            {full ? '只看原行附近' : '从头查看差异'}
          </button>
        </div>
      )}
      {index < 0 && data.text && <p>预览中未定位到原行，请核对以下差异。</p>}
      <DiffText
        key={String(full)}
        text={
          !full && excerpt
            ? lines.slice(start, index + 9).join('\n')
            : data.text || '此提交与第一父提交之间没有该路径的文本差异。'
        }
        beforeLine={(i) => (i + start === index ? <mark>第 {trace.line} 行</mark> : null)}
      />
    </>
  );
}

function SourceCommit({
  portal,
  id,
  generation,
  trace,
  onBack,
}: Context & { trace: Trace; onBack: () => void }) {
  const back = useRef<HTMLButtonElement>(null);
  const { data, error } = useGitRead<{ text: string; truncated: boolean }>(
    portal,
    'compare-files',
    { id, target: trace.id, mode: 'commit', path: trace.path },
    true,
    generation,
  );
  useEffect(() => {
    back.current?.focus();
    back.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  return (
    <section aria-label="来源提交">
      <div className="git-review-tools">
        <button type="button" className="text-button" ref={back} onClick={onBack}>
          返回原行
        </button>
        <b>
          {trace.id.slice(0, 10)} · {trace.subject}
        </b>
        <small>
          {trace.author} · {new Date(trace.time).toLocaleString()} · {trace.path} · 原第 {trace.line} 行
        </small>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : data ? (
        <OriginDiff data={data} trace={trace} />
      ) : (
        <Skeleton kind="editor" label="正在加载来源提交" />
      )}
    </section>
  );
}

function FileDiff({
  portal,
  id,
  generation,
  base,
  target,
  mode,
  file,
  onJump,
  onLoad,
}: {
  onJump: (trace: Trace, line: HTMLButtonElement) => void;
  mode: string;
  file: FileRow;
  onLoad: (limited: boolean) => void;
} & Compare) {
  const { path, binary, oversized } = file;
  const { data, error, loading } = useGitRead<{
    text: string;
    truncated: boolean;
    from: string;
  }>(portal, 'compare-files', { id, base, target, mode, path }, !binary, generation);
  const [expanded, expand] = useState(!!(binary || oversized)),
    [row, setRow] = useState(-1);
  const originalLine = useRef<HTMLButtonElement>(null);
  const history = useGitRead<Lineage>(
    portal,
    'file-history',
    { id, commit: target, path },
    expanded,
    generation,
  );
  useEffect(() => {
    if (data && !loading) onLoad(!!data.truncated);
  }, [data, loading]);
  const traces = useMemo(() => new Map<string, Trace>(), [portal, id, generation, mode, path, base, target]);
  const cache = useMemo(() => patchLines(oversized ? undefined : data, target), [data, target, oversized]);
  if (error) return <p role="alert">{error}</p>;
  if (!binary && !data) return <Skeleton kind="editor" label="正在加载文件差异" />;
  return (
    <>
      <div className="git-review-tools">
        <button className="text-button" aria-expanded={expanded} onClick={() => expand(!expanded)}>
          文件历史 · 跟随改名
        </button>
        <small>
          {binary
            ? '二进制文件已变更，无法逐行审阅。'
            : oversized
              ? '有版本超过 384 KiB，请查看文件历史。'
              : '点击行号查看来源，删除行追溯基准版本。'}
        </small>
      </div>
      {expanded && (
        <div className="git-rows git-lineage">
          {history.error ||
            (!history.data ? (
              '加载中…'
            ) : (
              <>
                {history.data.rows.map((c) => (
                  <p key={c.id}>
                    <b>{c.id.slice(0, 8)}</b> · {c.author} · {new Date(c.date).toLocaleDateString()}　
                    {c.subject}
                    <br />
                    {c.renamedFrom && c.renamedFrom + ' → '}
                    {c.copiedFrom && '疑似复制自 ' + c.copiedFrom + '，追溯至此 · '}
                    {c.path}
                  </p>
                ))}
                <small>
                  改名为相似度推断。
                  {history.data.more ? '仅列出最近 50 项。' : '复制、重写或复杂合并可能中断追溯。'}
                </small>
              </>
            ))}
        </div>
      )}
      {data && (
        <DiffText
          text={data.text || '没有文本差异'}
          beforeLine={(i) => {
            const src = cache.get(i);
            return src ? (
              <>
                <button
                  type="button"
                  className="git-line-button"
                  ref={row === i ? originalLine : undefined}
                  aria-expanded={i === row}
                  title="追溯此行"
                  onClick={() => setRow(row === i ? -1 : i)}
                >
                  {src.line}
                </button>
                {i === row && (
                  <TraceResult
                    traces={traces}
                    onJump={(trace) => {
                      if (originalLine.current) onJump(trace, originalLine.current);
                    }}
                    {...src}
                    path={path}
                    id={id}
                    portal={portal}
                    generation={generation}
                  />
                )}
              </>
            ) : null;
          }}
        />
      )}
    </>
  );
}

export function CommitComparison({ portal, id, generation, base, target, seen }: Compare) {
  const [origin, jump] = useState<Trace>();
  const originalLine = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!origin && originalLine.current) {
      originalLine.current?.focus({ preventScroll: true });
      originalLine.current?.scrollIntoView?.({
        block: 'nearest',
        inline: 'nearest',
      });
      originalLine.current = null;
    }
  }, [origin]);
  const [kind, setKind] = useState('direct');
  const mode = base ? kind : 'commit';
  const [page, setPage] = useState(0),
    [selected, select] = useState('');
  const [loaded, markLoaded] = useState('');
  const [limits, limit] = useState<Set<string>>(() => new Set());
  const local = useRef(new Set<string>()),
    progress = seen || local.current;
  const [, redraw] = useState(0);
  const { data, error } = useGitRead<{ from: string; files: FileRow[] }>(
    portal,
    'compare-files',
    { id, base, target, mode },
    !!target,
    generation,
  );
  const selectedFile = data?.files.find((f) => f.path === selected);
  const marker = (f: FileRow) => JSON.stringify([id, mode, f.path, f.before, f.after, f.oldMode, f.newMode]);
  const marked = data?.files.filter((f) => progress.has(marker(f))).length || 0;
  const button = useRef<HTMLButtonElement | null>(null),
    back = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (selected) back.current?.focus();
    else button.current?.focus();
  }, [selected]);
  return (
    <>
      {origin && (
        <SourceCommit
          portal={portal}
          id={id}
          generation={generation}
          trace={origin}
          onBack={() => {
            jump(undefined);
          }}
        />
      )}

      <article className="git-inspector" hidden={!!origin}>
        <header>
          {base ? (
            <select
              aria-label="比较范围"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                setPage(0);
                select('');
                limit(new Set());
              }}
            >
              <option value="direct">两个版本的差异</option>
              <option value="fork">分叉后的改动</option>
            </select>
          ) : (
            <b>提交文件</b>
          )}
          <code>
            {data?.from ? data.from.slice(0, 8) + ' → ' : ''}
            {target.slice(0, 8)}
          </code>
        </header>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <Skeleton kind="list" label="正在读取变更清单" />
        ) : (
          <>
            <div className="git-review-tools">
              <small>
                共 {data.files.length} 项 · 已看 {marked} · 未读 {data.files.length - marked} · 二进制{' '}
                {data.files.filter((f) => f.binary).length} · 超限文件{' '}
                {data.files.filter((f) => f.oversized).length} · 已截断预览 {limits.size}
              </small>
            </div>
            <div hidden={!!selectedFile}>
              <div className="git-rows">
                {data.files.slice(page * 50, page * 50 + 50).map((f) => (
                  <button
                    className="git-delta-row"
                    key={f.path}
                    onClick={(e) => {
                      button.current = e.currentTarget;
                      markLoaded('');
                      select(f.path);
                    }}
                  >
                    <span>
                      {progress.has(marker(f)) ? '✓ ' : ''}
                      {f.status}　{f.path}
                    </span>
                    <small>
                      {f.binary
                        ? '二进制'
                        : (f.oversized ? '超限 · ' : '') + '+' + f.added + ' −' + f.removed}
                    </small>
                  </button>
                ))}
              </div>
              {!data.files.length && <p className="git-quiet">版本间没有文件差异。</p>}
              {data.files.length > 50 && (
                <div className="git-review-tools">
                  <button className="text-button" disabled={!page} onClick={() => setPage(page - 1)}>
                    上一页
                  </button>
                  第 {page + 1} 页
                  <button
                    className="text-button"
                    disabled={(page + 1) * 50 >= data.files.length}
                    onClick={() => setPage(page + 1)}
                  >
                    下一页
                  </button>
                </div>
              )}
            </div>
            {selectedFile && (
              <>
                <div className="git-review-tools">
                  <button ref={back} className="text-button" onClick={() => select('')}>
                    返回文件
                  </button>
                  <b>{selected}</b>
                  <button
                    className="secondary-button"
                    disabled={
                      !progress.has(marker(selectedFile)) &&
                      (limits.has(selected) ||
                        (!selectedFile.binary && loaded !== JSON.stringify([generation, mode, selected])))
                    }
                    onClick={() => {
                      const k = marker(selectedFile);
                      if (progress.has(k)) progress.delete(k);
                      else progress.add(k);
                      redraw((n) => n + 1);
                    }}
                  >
                    {progress.has(marker(selectedFile)) ? '标为未读' : '标为已看'}
                  </button>
                </div>
                <FileDiff
                  key={selected}
                  portal={portal}
                  id={id}
                  generation={generation}
                  base={base}
                  target={target}
                  mode={mode}
                  file={selectedFile}
                  onJump={(trace, line) => {
                    originalLine.current = line;
                    jump(trace);
                  }}
                  onLoad={(limited) => {
                    if (limited) limit((prev) => new Set(prev).add(selected));
                    else markLoaded(JSON.stringify([generation, mode, selected]));
                  }}
                />
              </>
            )}
          </>
        )}
      </article>
    </>
  );
}
