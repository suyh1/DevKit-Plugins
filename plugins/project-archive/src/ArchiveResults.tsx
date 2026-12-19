import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Download,
  FileArchive,
  FileText,
  ListFilter,
  Search,
} from 'lucide-react';
import { SegmentedControl, workspaceUrl } from './archive-plugin-api';

export type Job = {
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
  omitted: number;
  skipped: { name: string; reason: string }[];
};
export const bytes = (n: number) =>
  n >= 1048576 ? (n / 1048576).toFixed(1) + ' MiB' : n >= 1024 ? (n / 1024).toFixed(1) + ' KiB' : n + ' B';

function duration(seconds: number) {
  if (seconds < 60) return seconds + ' 秒';
  const minutes = Math.ceil(seconds / 60);
  return minutes < 60 ? minutes + ' 分钟' : Math.floor(minutes / 60) + ' 小时 ' + minutes % 60 + ' 分钟';
}

export function ArchiveSearch({
  label,
  value,
  change,
}: {
  label: string;
  value: string;
  change: (value: string) => void;
}) {
  return (
    <label className="ar-search">
      <Search size={16} aria-hidden />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}

export function ArchivePreview({ data }: { data: Preview }) {
  const [group, setGroup] = useState<'included' | 'skipped'>('included');
  const [query, setQuery] = useState('');
  const entries = useMemo(() =>
    group === 'included' ? data.names.map(name => ({ name, reason: '' })) : data.skipped, [group, data]);
  const partial = entries.length < (group === 'included' ? data.entryCount : data.omitted);
  const term = query.trim().toLowerCase();
  const matches = useMemo(() => term ? entries.filter(e =>
    (e.name + ' ' + e.reason).toLowerCase().includes(term)) : entries, [term, entries]);
  return (
    <div className="ar-preview">
      <div className="ar-stats">
        <div>
          <small>打包文件</small>
          <strong>{data.files.toLocaleString()}</strong>
        </div>
        <div>
          <small>源文件大小</small>
          <strong>{bytes(data.bytes)}</strong>
        </div>
        <div>
          <small>已排除</small>
          <strong>{data.omitted.toLocaleString()} 项</strong>
        </div>
      </div>
      <SegmentedControl
        label="预览内容"
        value={group}
        onChange={setGroup}
        options={[
          { value: 'included', label: '包内条目' },
          { value: 'skipped', label: '已排除' },
        ]}
      />
      <ArchiveSearch
        label={group === 'included' ? '搜索预览路径' : '搜索路径或排除原因'}
        value={query}
        change={setQuery}
      />
      <small>
        匹配 {matches.length} 项 · 已载入 {entries.length} /{' '}
        {group === 'included' ? data.entryCount : data.omitted} 项{partial && ' · 仅在已载入的条目中搜索'}
      </small>
      <div className="ar-scroll ar-file-list" key={group + query} tabIndex={0} aria-label="预览路径列表">
        {matches.map((entry) => (
          <div key={entry.name} className="ar-path">
            {group === 'included' ? <FileText /> : <ListFilter />}
            <code>{entry.name}</code>
            {entry.reason && <small>{entry.reason}</small>}
          </div>
        ))}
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
  expanded,
  toggle,
}: {
  jobs: Job[];
  create: boolean;
  download: boolean;
  admin: boolean;
  busy: boolean;
  action: (type: string, id: string, name?: string) => void;
  selectedId: string;
  select: (id: string) => void;
  expanded: boolean;
  toggle: () => void;
}) {
  const job = jobs.find((j) => j.id === selectedId) ?? jobs[0];
  const [productFilter, setProductFilter] = useState('');
  const [productLimit, setProductLimit] = useState(50);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    setProductFilter('');
    setProductLimit(50);
    if (expanded && selectedId) heading.current?.focus();
  }, [selectedId, expanded]);
  const products =
    job?.products.filter((p) => p.name.toLowerCase().includes(productFilter.trim().toLowerCase())) || [];
  return (
    <section className="ar-card ar-results">
      <div className="ar-card-heading">
        <span className="ar-icon">
          <Archive />
        </span>
        <h2 tabIndex={-1} ref={heading}>
          执行结果
        </h2>
        {job && <JobStatus job={job} />}
        {create && job && (
          <button aria-expanded={expanded} onClick={toggle}>
            {expanded ? '收起结果' : '查看结果'}
          </button>
        )}
      </div>
      {!job && <p className="ar-empty">暂无可查看的执行结果</p>}
      {expanded && job && (
        <>
          <div className="ar-result-controls">
            <label className="ar-field">
              执行记录
              <select value={job.id} onChange={(e) => select(e.target.value)}>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.label} · {new Date(j.created).toLocaleString()} · {j.status}
                  </option>
                ))}
              </select>
            </label>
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
              <strong>{job.processed !== undefined && job.processed + ' / '}{job.files ?? 0}</strong>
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
              {job.status === '压缩中' && <>
                <span>已处理 {bytes(job.bytes)} / {bytes(job.total)}</span>
                {job.speed !== undefined && <span>{bytes(job.speed)}/s</span>}
                <span>{job.remaining ? '压缩预计还需 ' + duration(job.remaining)
                  : job.processed === job.files ? '正在写入成品' : '正在估算剩余时间'}</span>
              </>}
              <progress aria-label={job.status} max={job.total || job.files || 1}
                value={job.status === '压缩中' ? (job.total ? job.bytes : job.processed) : undefined} />
            </div>
          )}
          {job.error && <p role="alert">{job.error}</p>}
          {job.saved && (
            <p>
              已保存到 <code>{job.saved}</code>
            </p>
          )}
          <h3>
            打包成品 <small>{job.products.length}</small>
          </h3>
          {job.products.length > 8 && (
            <ArchiveSearch label="筛选成品名称" value={productFilter} change={value => { setProductFilter(value); setProductLimit(50); }} />
          )}
          <div className="ar-scroll ar-products">
            {products.slice(0, productLimit).map((p) => (
              <div className="ar-product" key={p.name}>
                <span className="ar-icon">
                  <FileArchive />
                </span>
                <div>
                  <strong>{p.name}</strong>
                  <small>{bytes(p.size)}</small>
                </div>
                {download &&
                  (admin ? (
                    <button
                      aria-label={'下载 ' + p.name}
                      disabled={busy}
                      onClick={() => action('download', job.id, p.name)}
                    >
                      <Download />
                    </button>
                  ) : (
                    <a
                      aria-label={'下载 ' + p.name}
                      download
                      href={workspaceUrl('project-archive', 'download') + '?' + new URLSearchParams({ id: job.id, name: p.name })}
                    >
                      <Download />
                    </a>
                  ))}
              </div>
            ))}
          </div>
          {products.length > productLimit && <button onClick={() => setProductLimit(n => n + 50)}>
              继续显示成品（已显示 {productLimit} / {products.length}）
            </button>}
            {!products.length && <p className="ar-empty">{productFilter ? '没有匹配的成品' : '暂无可下载成品'}</p>}
        </>
      )}
    </section>
  );
}
