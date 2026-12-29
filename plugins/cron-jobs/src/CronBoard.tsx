import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock3,
  CirclePause,
  CircleAlert,
  FileText,
  Play,
  ScrollText,
  Search,
  Square,
  Terminal,
} from 'lucide-react';
import WorkspaceMenu from '../../../tool-ui/WorkspaceMenu';
import {
  type CronJob,
  type RunRecord,
  activeJob,
  arrange,
  byJob,
  failed,
  visibleJobs,
  runStates,
  zone,
  planZone,
  scheduledTime,
  samples,
} from './cron-view';

type BoardProps = {
  hostTimezone?: string;
  jobs: CronJob[];
  history: RunRecord[];
  canEdit: boolean;
  canControl: boolean;
  busy: boolean;
  edit: (job: CronJob) => void;
  toggle: (job: CronJob) => void;
  run: (job: CronJob) => void;
  remove: (job: CronJob) => void;
  open: (job: CronJob, from: HTMLButtonElement, id?: string) => void;
  snippets: (job: CronJob) => void;
  command: (job: CronJob) => void;
};

function Durations({ records, job, open }: { records: RunRecord[]; job: CronJob; open: BoardProps['open'] }) {
  const bars = samples(records);
  if (!bars.length) return null;
  return (
    <div
      className="cron-bars"
      role="group"
      aria-label={'最近 ' + bars.length + ' 次耗时，从左到右由旧到新'}
      onKeyDown={(event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        const buttons = [...event.currentTarget.querySelectorAll('button')];
        const index = buttons.indexOf(event.target as HTMLButtonElement);
        event.preventDefault();
        event.stopPropagation();
        buttons[
          event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : index + (event.key === 'ArrowLeft' ? -1 : 1)
        ]?.focus();
      }}
    >
      {bars.map(({ record: r, height }, i) => {
        const text =
          new Date(r.startedAt).toLocaleString('zh-CN', { hour12: false }) +
          ' · ' +
          (runStates[r.status] || r.status) +
          ' · ' +
          r.durationMs +
          ' ms';
        return (
          <button
            type="button"
            tabIndex={i === bars.length - 1 ? 0 : -1}
            key={r.id}
            data-status={r.status}
            title={text}
            aria-label={text}
            onClick={(e) => open(job, e.currentTarget, r.id)}
          >
            <span style={{ height }} />
          </button>
        );
      })}
    </div>
  );
}

export default function CronBoard({
  hostTimezone,
  jobs,
  history,
  canControl,
  canEdit,
  busy,
  edit,
  toggle,
  run,
  remove,
  open,
  snippets,
  command,
}: BoardProps) {
  const board = useRef<HTMLDivElement>(null);
  const [room, measure] = useState({ width: 1200, height: 900 });
  const [query, search] = useState('');
  const [filter, select] = useState('all');
  const [page, go] = useState(0);
  const groups = useMemo(() => byJob(history), [history]);
  const list = visibleJobs(jobs, query, filter);
  const { columns, size } = arrange(room.width, room.height, list.length);
  const enabled = jobs.filter(activeJob).length;
  const pages = Math.max(1, Math.ceil(list.length / size));
  const at = Math.min(pages - 1, page);
  const visible = list.slice(at * size, (at + 1) * size);
  useLayoutEffect(() => {
    const node = board.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    function resize() {
      if (!node?.clientWidth) return;
      measure({ width: node.clientWidth, height: window.innerHeight });
    }
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    window.addEventListener('resize', resize);
    resize();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, []);
  function change(value: string) {
    select(value);
    go(0);
  }
  return (
    <div className="cron-board" ref={board}>
      <div className="cron-counts">
        {(
          [
            ['enabled', '已启用', enabled + ' / ' + jobs.length, CalendarCheck],
            ['running', '进行中', jobs.filter((j) => j.running).length, Clock3],
            ['failed', '最近失败', visibleJobs(jobs, '', 'failed').length, CircleAlert],
            ['paused', '已暂停', visibleJobs(jobs, '', 'paused').length, CirclePause],
          ] as const
        ).map(([value, label, count, Icon]) => (
          <button
            type="button"
            data-kind={value}
            key={value}
            aria-pressed={filter === value}
            onClick={() => change(filter === value ? 'all' : value)}
          >
            <Icon size={16} />
            {label}
            <b>{count}</b>
          </button>
        ))}
      </div>
      <div className="ops-toolbar cron-filters">
        <div className="ops-row-actions">
          <label>
            <Search size={15} />
            <input
              type="search"
              value={query}
              aria-label="搜索任务或项目"
              placeholder="搜索任务或项目"
              onChange={(e) => {
                search(e.target.value);
                go(0);
              }}
            />
          </label>
          <select aria-label="任务状态" value={filter} onChange={(e) => change(e.target.value)}>
            <option value="all">全部计划</option>
            <option value="enabled">已启用</option>
            <option value="running">进行中</option>
            <option value="failed">仅失败</option>
            <option value="paused">已暂停</option>
          </select>
        </div>
        <nav aria-label="任务分页">
          <small>{zone} · 本地时间</small>
          {pages > 1 && (
            <>
              <span aria-live="polite">
                {at + 1} / {pages} 页
              </span>
              <button type="button" className="icon-button" aria-label="上一页" disabled={!at} onClick={() => go(at - 1)}>
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="下一页"
                disabled={at === pages - 1}
                onClick={() => go(at + 1)}
              >
                <ChevronRight size={16} />
              </button>
            </>
          )}
        </nav>
      </div>
      {visible.length ? (
        <div className="cron-grid" style={{ gridTemplateColumns: 'repeat(' + columns + ', minmax(0,1fr))' }}>
          {visible.map((job) => {
            const records = groups.get(job.id) ?? [];
            const access = canEdit && (canControl || !job.enabled);
            const status = job.running ? 'running' : job.lastStatus;
            const latest = records.find((r) => r.status !== 'running');
            const timezone = planZone(job.timezone, hostTimezone);
            const project = job.project || '未关联项目';
            return (
              <article key={job.id} className="ops-card cron-card" data-status={status} data-job={job.id}>
                <header>
                  <CalendarClock size={20} />
                  <div>
                    <strong title={job.name}>{job.name}</strong>
                    <small title={project}>{project}</small>
                  </div>
                  {canControl ? (
                    <button
                      className={job.pausePending ? 'text-button' : 'cron-switch'}
                      type="button"
                      role={job.pausePending ? undefined : 'switch'}
                      aria-checked={job.pausePending ? undefined : job.enabled}
                      title={job.pausePending ? '重试暂停' : job.enabled ? '暂停后续调度，当前运行继续' : '启用定时调度'}
                      aria-label={(job.pausePending ? '重试暂停' : job.enabled ? '暂停' : '启用') + '「' + job.name + '」'}
                      aria-disabled={busy}
                      onClick={() => {
                        if (!busy) toggle(job);
                      }}
                    >
                      {job.pausePending ? '重试暂停' : <span />}
                    </button>
                  ) : (
                    <span className="ops-badge">
                      {job.pausePending ? '临时停调' : job.scheduleError ? '计划错误' : job.enabled ? '已启用' : '已暂停'}
                    </span>
                  )}
                </header>
                <div className="cron-line">
                  <code title={job.schedule}>{job.schedule}</code>
                  <WorkspaceMenu
                    label="任务操作"
                    title={job.name}
                    disabled={busy}
                    items={[
                      { label: '查看命令', icon: <Terminal size={14} />, run: () => command(job) },
                      ...(access ? [{ label: '编辑', run: () => edit(job) }] : []),
                      { label: '系统片段', icon: <FileText size={14} />, run: () => snippets(job) },
                      ...(access ? [{ label: '移除定时任务', danger: true, run: () => remove(job) }] : []),
                    ]}
                  />
                </div>
                <div className="cron-line cron-next">
                  <small title={timezone}>{timezone}</small>
                  <span title={job.scheduleError || job.nextRunAt}>
                    {activeJob(job) ? '下次（本地）' : ''}
                    {scheduledTime(job)}
                  </span>
                </div>
                {job.scheduleError && <small className="cron-alert">{job.scheduleError}</small>}
                <div className="cron-line">
                  <div className="cron-result">
                    <span
                      className="ops-badge"
                      data-tone={status === 'success' ? 'ok' : failed(status) ? 'danger' : job.running ? 'accent' : undefined}
                    >
                      {runStates[status] || '尚未执行'}
                    </span>
                    {latest && (
                      <small>
                        {job.running ? '上次 ' : ''}
                        {latest.durationMs} ms
                      </small>
                    )}
                  </div>
                  <Durations records={records} job={job} open={open} />
                </div>
                <footer>
                  <button type="button" className="text-button cron-open" onClick={(e) => open(job, e.currentTarget)}>
                    <ScrollText size={14} />
                    执行记录
                  </button>
                  {canControl && (
                    <button
                      type="button"
                      data-running={job.running}
                      className="text-button"
                      aria-disabled={busy}
                      aria-label={(job.running ? '停止' : '立即执行') + '「' + job.name + '」'}
                      onClick={() => {
                        if (!busy) run(job);
                      }}
                    >
                      {job.running ? (
                        <>
                          <Square size={13} />
                          停止
                        </>
                      ) : (
                        <>
                          <Play size={13} />
                          立即执行
                        </>
                      )}
                    </button>
                  )}
                </footer>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="ops-empty">
          {jobs.length
            ? '没有符合筛选条件的任务。'
            : canEdit
              ? '暂无定时任务。选择「新建定时任务」设置执行计划。'
              : '当前没有可查看的定时任务。'}
        </div>
      )}
      {visible.length > 0 && (
        <footer className="cron-legend">最近 12 次完成记录 · 从左到右由旧到新，柱越高耗时越长。选择柱形可查看当次日志。</footer>
      )}
    </div>
  );
}
