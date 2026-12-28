import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Download,
  FileArchive,
  FileText,
  Folder,
  ListFilter,
  Search,
} from 'lucide-react';
import { SegmentedControl, workspaceUrl } from './archive-plugin-api';
import { scopeFor, type ArchiveScope } from './archive-scope';

export type Job = {
  rootId?: string;
  id: string;
  label: string;
  status: string;
  bytes: number;
  total: number;
  files: number;
  processed?: number;
  speed?: number;
  remaining?: number;
  omitted: number;
  error?: string;
  saved?: string;
  finished?: number;
  created: number;
  products: { name: string; size: number }[];
};
export type Preview = {
  bytes: number;
  files: number;
  entryCount: number;
  names: string[];
  items?: { parent: number; name: string; bytes: number; directory?: boolean }[];
  overLimit?: boolean;
  omitted: number;
  skipped: { name: string; reason: string }[];
};
export const bytes = (n: number) =>
  n >= 1024 ** 3
    ? (n / 1024 ** 3).toFixed(2) + ' GiB'
    : n >= 1048576
      ? (n / 1048576).toFixed(1) + ' MiB'
      : n >= 1024
        ? (n / 1024).toFixed(1) + ' KiB'
        : n + ' B';

function duration(seconds: number) {
  if (seconds < 60) return seconds + ' 秒';
  const minutes = Math.ceil(seconds / 60);
  return minutes < 60 ? minutes + ' 分钟' : Math.floor(minutes / 60) + ' 小时 ' + (minutes % 60) + ' 分钟';
}

export function ArchiveSearch({ label, value, change }: { label: string; value: string; change: (value: string) => void }) {
  return (
    <label className="ar-search">
      <Search size={16} aria-hidden />
      <input type="search" aria-label={label} placeholder={label} value={value} onChange={(e) => change(e.target.value)} />
    </label>
  );
}

type PreviewEntry = {
  name: string;
  parent?: string;
  files?: number;
  bytes?: number;
  directory?: boolean;
  reason?: string;
};
type View = {
  group: 'included' | 'folders' | 'files' | 'skipped';
  folder: string;
  query: string;
  page: number;
};
const initial: View = { group: 'included', folder: '', query: '', page: 0 };
const pageSize = 50;

export function ArchivePreview({
  data,
  packages,
  current,
  full,
  excludedPaths,
  togglePath,
}: {
  data: Preview;
  packages: number;
  current: boolean;
  full: boolean;
  excludedPaths: string[];
  togglePath: (name: string, restore: boolean) => void;
}) {
  const [view, setView] = useState(initial);
  const { group, folder, query } = view;
  const list = useRef<HTMLDivElement>(null);
  const trail = useRef<{ view: View; key: string; scroll: number }[]>([]);
  const restore = useRef<(typeof trail.current)[number]>(undefined);
  const included = useMemo(() => {
    // Older remote hosts only provide a sample of paths without sizes.
    if (!data.items) return data.names.map((name): PreviewEntry => ({ name }));
    const entries: PreviewEntry[] = [];
    for (const item of data.items) {
      const parent = entries[item.parent]?.name;
      entries.push({ ...item, files: item.directory ? 0 : 1, parent, name: parent ? parent + '/' + item.name : item.name });
    }
    // Each descendant follows its parent in the scan, including empty directories.
    for (let i = entries.length - 1; i >= 0; i--) {
      const parent = entries[data.items[i].parent];
      if (parent) parent.files = (parent.files ?? 0) + (entries[i].files ?? 0);
    }
    // The current root already has its total at the top of the preview.
    if (current) entries.shift();
    return entries.sort((a, b) => b.bytes! - a.bytes!);
  }, [data, current]);
  const entries: PreviewEntry[] = useMemo(() => {
    if (group === 'skipped') return data.skipped;
    if (folder) return included.filter((e) => e.parent === folder);
    if (group === 'folders') return included.filter((e) => e.directory);
    if (group === 'files') return included.filter((e) => !e.directory);
    return included;
  }, [data, included, group, folder]);
  const partial = group === 'skipped' ? entries.length < data.omitted : !data.items && entries.length < data.entryCount;
  const term = query.trim().toLowerCase();
  const matches = useMemo(
    () => (term ? entries.filter((e) => (e.name + ' ' + (e.reason || '')).toLowerCase().includes(term)) : entries),
    [term, entries],
  );
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Math.min(view.page, pages - 1);
  function open(name: string) {
    trail.current.push({ view: { ...view, page }, key: name, scroll: list.current?.scrollTop || 0 });
    setView({ ...initial, folder: name });
  }
  function back() {
    const frame = trail.current.pop();
    if (!frame) return;
    restore.current = frame;
    setView(frame.view);
  }
  useLayoutEffect(() => {
    if (!list.current) return;
    const frame = restore.current;
    list.current.scrollTop = frame?.scroll ?? 0;
    if (frame) {
      const button = Array.from(list.current.querySelectorAll('button')).find((b) => b.dataset.path === frame.key);
      (button ?? list.current).focus({ preventScroll: true });
      restore.current = undefined;
    } else if (folder) list.current.focus();
  }, [folder]);
  return (
    <div className="ar-preview">
      <div className="ar-stats">
        <div>
          <small>打包文件</small>
          <strong>{data.files.toLocaleString()}</strong>
        </div>
        <div>
          <small>源文件大小</small>
          <strong title={data.bytes.toLocaleString() + ' 字节'}>{bytes(data.bytes)}</strong>
        </div>
        <div>
          <small>压缩包</small>
          <strong>{packages} 个</strong>
        </div>
        <div>
          <small>已排除</small>
          <strong>{data.omitted.toLocaleString()} 项</strong>
        </div>
      </div>
      {!data.items && <small>远端插件只提供路径预览。更新远端插件即可查看各项大小。</small>}
      {full && <small>已达到 100 条排除规则上限，可在「排除规则」中移除不需要的规则。</small>}
      <SegmentedControl<View['group']>
        label="预览内容"
        value={group}
        onChange={(group) => {
          trail.current = [];
          setView({ ...initial, group });
        }}
        options={[
          { value: 'included', label: '包内条目' },
          { value: 'folders', label: '大文件夹', disabled: !data.items },
          { value: 'files', label: '大文件', disabled: !data.items },
          { value: 'skipped', label: '已排除' },
        ]}
      />
      {folder && (
        <div className="ar-picker-location">
          <button onClick={back}>
            <ArrowLeft />
            返回
          </button>
          <code>{folder}</code>
        </div>
      )}
      <ArchiveSearch
        label={group === 'skipped' ? '搜索路径或排除原因' : folder ? '搜索当前目录' : '搜索预览路径'}
        value={query}
        change={(query) => setView({ ...view, query, page: 0 })}
      />
      <small aria-live="polite">
        {matches.length.toLocaleString()} 项{partial && ' · 仅搜索已载入的 ' + entries.length + ' 项'}
        {group !== 'skipped' && data.items && ' · 按大小降序，文件夹含子目录，排除仅作用于指定路径'}
      </small>
      {pages > 1 && (
        <div className="ar-pager">
          <button disabled={!page} onClick={() => setView({ ...view, page: page - 1 })}>
            上一页
          </button>
          <small>
            {page + 1} / {pages}
          </small>
          <button disabled={page + 1 === pages} onClick={() => setView({ ...view, page: page + 1 })}>
            下一页
          </button>
        </div>
      )}
      <div
        className="ar-scroll ar-file-list"
        key={JSON.stringify([group, query, page, folder])}
        ref={list}
        tabIndex={0}
        aria-label="预览路径列表"
      >
        {matches.slice(page * pageSize, (page + 1) * pageSize).map((entry) => {
          const label = folder ? entry.name.slice(folder.length + 1) : entry.name;
          const restorePath = !!entry.reason && excludedPaths.includes(entry.name);
          return (
            <div key={entry.name} className="ar-path">
              {entry.directory ? (
                <button
                  className="ar-link"
                  data-path={entry.name}
                  aria-label={'打开文件夹 ' + entry.name}
                  onClick={() => open(entry.name)}
                >
                  <Folder />
                  <code>{label}</code>
                </button>
              ) : (
                <>
                  {entry.reason ? <ListFilter /> : <FileText />}
                  <code>{label}</code>
                </>
              )}
              {entry.directory && <small>{entry.files?.toLocaleString()} 个文件</small>}
              {entry.reason && <small>{entry.reason}</small>}
              {entry.bytes !== undefined && (
                <strong title={entry.bytes.toLocaleString() + ' 字节'}>{bytes(entry.bytes)}</strong>
              )}
              {(entry.parent || restorePath) && (
                <button
                  aria-label={(restorePath ? '恢复 ' : '排除 ') + entry.name}
                  disabled={!restorePath && full}
                  onClick={() => togglePath(entry.name, restorePath)}
                >
                  {restorePath ? '恢复' : '排除'}
                </button>
              )}
            </div>
          );
        })}
        {!matches.length && <p className="ar-empty">{partial ? '已载入的条目中没有匹配项' : '没有匹配的条目'}</p>}
      </div>
    </div>
  );
}
function JobStatus({ job }: { job: Job }) {
  const done = job.status === '完成';
  const Icon = done ? CheckCircle2 : job.finished ? CircleAlert : Clock3;
  return (
    <span className={'ar-status ' + (done ? 'done' : job.finished ? 'stopped' : '')}>
      <Icon size={14} />
      {job.status}
    </span>
  );
}

export function ArchiveJobs({
  jobs,
  create,
  download,
  admin,
  busy,
  action,
  selectedId,
  select,
  active,
  scopes,
  source,
  back,
  backLabel,
  edit,
}: {
  jobs: Job[];
  create: boolean;
  download: boolean;
  admin: boolean;
  busy: boolean;
  action: (type: string, id: string, name?: string) => void;
  selectedId: string;
  select: (id: string) => void;
  active: boolean;
  scopes: ReadonlyMap<string, ArchiveScope>;
  source: (job: Job, folder: string[]) => string;
  back: () => void;
  backLabel: string;
  edit?: () => void;
}) {
  const job = jobs.find((j) => j.id === selectedId) ?? jobs[0];
  const [productFilter, setProductFilter] = useState('');
  const [productLimit, setProductLimit] = useState(50);
  const heading = useRef<HTMLHeadingElement>(null);
  const [historyQuery, setHistoryQuery] = useState('');
  const scope = create && job ? scopeFor(scopes, job) : undefined;
  const [rangeLimit, setRangeLimit] = useState(50);
  const expireAt = job?.finished ? new Date(job.finished + 24 * 3600000).toLocaleString() : undefined;
  const history = jobs.filter((j) =>
    [j.label, j.status, ...j.products.map((p) => p.name)]
      .join(' ')
      .toLocaleLowerCase()
      .includes(historyQuery.trim().toLocaleLowerCase()),
  );
  useEffect(() => {
    setProductFilter('');
    setProductLimit(50);
    setRangeLimit(50);
    if (active && create) heading.current?.focus();
  }, [job?.id, active, create]);
  const products = job?.products.filter((p) => p.name.toLowerCase().includes(productFilter.trim().toLowerCase())) || [];
  return (
    <div className="ar-grid ar-job-stage">
      <section className="ar-card ar-history">
        <div className="ar-card-heading">
          <Clock3 />
          <h2>历史任务</h2>
          <ArchiveSearch label="搜索任务或成品" value={historyQuery} change={setHistoryQuery} />
        </div>
        <div className="ar-scroll">
          {history.map((item) => (
            <button key={item.id} aria-current={item.id === job?.id ? 'true' : undefined} onClick={() => select(item.id)}>
              <FileArchive />
              <span>
                <strong>{item.label}</strong>
                <small>{new Date(item.created).toLocaleString()}</small>
              </span>
              <JobStatus job={item} />
            </button>
          ))}
          {!history.length && <p className="ar-empty">{historyQuery ? '没有匹配的任务' : '暂无历史任务'}</p>}
        </div>
      </section>
      <section className="ar-card ar-results">
        <div className="ar-card-heading">
          <span className="ar-icon">
            <Archive />
          </span>
          <h2 tabIndex={-1} ref={heading}>
            执行结果
          </h2>
          {create && (
            <button onClick={back}>
              <ArrowLeft />
              {backLabel}
            </button>
          )}
        </div>
        {!job && <p className="ar-empty">暂无可查看的执行结果</p>}
        {job && (
          <>
            <div className="ar-result-controls">
              <JobStatus job={job} />
              <strong>{job.label}</strong>
              {!job.finished && create && (
                <button disabled={busy} onClick={() => action('cancel', job.id)}>
                  停止执行
                </button>
              )}
              {job.status === '保存失败' && create && (
                <button disabled={busy} onClick={() => action('retry-output', job.id)}>
                  重试保存
                </button>
              )}
            </div>
            <div className="ar-stats">
              <div>
                <small>{job.processed === undefined ? '源文件' : '已处理 / 总文件'}</small>
                <strong>
                  {job.processed !== undefined && job.processed + ' / '}
                  {job.files ?? 0}
                </strong>
              </div>
              <div>
                <small>处理大小</small>
                <strong>{bytes(job.bytes)}</strong>
              </div>
              <div>
                <small>排除项</small>
                <strong>{job.omitted ?? 0}</strong>
              </div>
            </div>
            {!job.finished && (
              <div className="ar-progress">
                {job.status === '压缩中' && (
                  <>
                    <span>
                      已处理 {bytes(job.bytes)} / {bytes(job.total)}
                    </span>
                    {job.speed !== undefined && <span>{bytes(job.speed)}/s</span>}
                    <span>
                      {job.remaining
                        ? '压缩预计还需 ' + duration(job.remaining)
                        : job.processed === job.files
                          ? '正在写入成品'
                          : '正在估算剩余时间'}
                    </span>
                  </>
                )}
                <progress
                  aria-label={job.status}
                  max={job.total || job.files || 1}
                  value={job.status === '压缩中' ? (job.total ? job.bytes : job.processed) : undefined}
                />
              </div>
            )}
            {job.status === '已取消' && !job.products.length ? (
              <p role="status">任务已取消，没有生成可下载的成品。</p>
            ) : (
              job.error && <p role="alert">{job.error}</p>
            )}
            {job.saved && (
              <p>
                已保存到 <code>{job.saved}</code>
              </p>
            )}
            <h3>
              打包成品 <small>{job.products.length}</small>
            </h3>
            {job.products.length > 8 && (
              <ArchiveSearch
                label="筛选成品名称"
                value={productFilter}
                change={(value) => {
                  setProductFilter(value);
                  setProductLimit(50);
                }}
              />
            )}
            <div className="ar-scroll ar-products">
              {products.slice(0, productLimit).map((p) => (
                <div className="ar-product" key={p.name}>
                  <span className="ar-icon">
                    <FileArchive />
                  </span>
                  <div>
                    <strong>{p.name}</strong>
                    <small>
                      {bytes(p.size)}
                      {expireAt && ' · 可下载至 ' + expireAt}
                    </small>
                  </div>
                  {download &&
                    (admin ? (
                      <button
                        aria-label={'下载 ' + p.name}
                        disabled={busy}
                        onClick={() => action('download', job.id, p.name)}
                      >
                        <Download />
                        下载
                      </button>
                    ) : (
                      <a
                        aria-label={'下载 ' + p.name}
                        download
                        href={
                          workspaceUrl('project-archive', 'download') +
                          '?' +
                          new URLSearchParams({ id: job.id, name: p.name })
                        }
                      >
                        <Download />
                        下载
                      </a>
                    ))}
                </div>
              ))}
            </div>
            {products.length > productLimit && (
              <button onClick={() => setProductLimit((n) => n + 50)}>
                继续显示成品（已显示 {productLimit} / {products.length}）
              </button>
            )}
            {!products.length && <p className="ar-empty">{productFilter ? '没有匹配的成品' : '暂无可下载成品'}</p>}
            {create && (
              <div className="ar-summary">
                <div className="ar-card-heading">
                  <h3>本次打包范围</h3>
                  {edit && (
                    <button className="ar-link" onClick={edit}>
                      返回来源
                    </button>
                  )}
                </div>
                {scope ? (
                  <>
                    <small>
                      来源　{source(job, scope.folder)} ·{' '}
                      {scope.mode === 'current' ? '整个项目文件夹' : scope.projects.length + ' 个直属子目录'}
                    </small>
                    {scope.projects[0]?.files !== undefined && (
                      <small>以下为执行前的预览统计，实际处理总量见上方。</small>
                    )}
                    <ul className="ar-scope-list ar-scroll">
                      {scope.projects.slice(0, rangeLimit).map((project) => (
                        <li key={project.name}>
                          <Folder />
                          <code>{project.name}</code>
                          {project.files !== undefined && <span>{project.files.toLocaleString()} 个文件</span>}
                          {project.bytes !== undefined && <span>{bytes(project.bytes)}</span>}
                        </li>
                      ))}
                    </ul>
                    {scope.projects.length > rangeLimit && (
                      <button onClick={() => setRangeLimit((n) => n + 50)}>
                        继续显示目录（{rangeLimit} / {scope.projects.length}）
                      </button>
                    )}
                  </>
                ) : (
                  <small>此记录仅保留任务汇总和成品信息。</small>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
