import { Box, ChevronRight, CircleAlert, Play, RotateCw, ScrollText, Square } from 'lucide-react';
import WorkspaceMenu from '../../../tool-ui/WorkspaceMenu';

export type ComposeProject = { id: string; name: string; directory: string; file: string; project: string; updatedAt: string };
export type ContainerRow = {
  id: string;
  name: string;
  image: string;
  status: string;
  ports: string;
  state: string;
  created: string;
  compose?: { ids: string[]; service: string };
};

export function groupContainers(containers: ContainerRow[]) {
  const groups = new Map<string, ContainerRow[]>();
  for (const row of containers) {
    for (const id of row.compose?.ids ?? []) {
      const rows = groups.get(id) ?? [];
      rows.push(row);
      groups.set(id, rows);
    }
  }
  return groups;
}

function running(c: ContainerRow) {
  return c.state === 'running';
}
function warning(c: ContainerRow) {
  return !running(c) || /\bunhealthy\b/i.test(c.status);
}
export function matchesStatus(status: string, rows: ContainerRow[]) {
  if (status === 'all') return true;
  if (status === 'none') return !rows.length;
  return rows.length > 0 && (status === 'attention' ? rows.some(warning) : rows.every((row) => !warning(row)));
}

type BrowseLogs = (row: ContainerRow, opener: HTMLButtonElement) => void;
type Control = (row: ContainerRow, op: string) => void;
export function ProjectCard({
  project: p,
  rows,
  current,
  select,
  logs,
  disabled,
}: {
  project: ComposeProject;
  rows: ContainerRow[];
  current: boolean;
  select: (node: HTMLButtonElement) => void;
  logs: BrowseLogs;
  disabled: boolean;
}) {
  const issue = rows.find(warning);
  const services = [...new Set(rows.map((row) => row.compose?.service || row.name))];
  const tone = issue ? 'warn' : rows.length ? 'ok' : undefined;
  const directory = (p.directory || '').split(/[\\/]/).filter(Boolean);
  const path = directory.length > 2 ? '…/' + directory.slice(-2).join('/') : p.directory;
  return (
    <article className="compose-option" data-selected={current}>
      <button
        type="button"
        className="ops-list-item"
        aria-current={current}
        data-stack-id={p.id}
        onClick={(e) => select(e.currentTarget)}
        disabled={disabled}
      >
        <span className="compose-card-title">
          {issue ? <CircleAlert size={17} /> : <Box size={17} />}
          <strong title={p.name}>{p.name}</strong>
          <span className="ops-badge" data-tone={tone}>
            {issue ? '需检查' : rows.length ? '运行中' : '未关联'}
          </span>
        </span>
        <small title={p.directory} dir="auto">
          {path || p.file}
        </small>
        <span className="compose-tags">
          {services.slice(0, 3).map((service) => (
            <span key={service}>{service}</span>
          ))}
          {services.length > 3 && <span>+{services.length - 3}</span>}
          {!services.length && <small>{p.file}</small>}
        </span>
        <span className="compose-score">
          {rows.length ? rows.filter(running).length + ' / ' + rows.length + ' 运行中' : '无匹配容器'}
          {!issue && (current ? <b>查看中</b> : <ChevronRight size={14} />)}
        </span>
      </button>
      {issue && (
        <button
          className="text-button"
          type="button"
          disabled={disabled}
          onClick={(e) => logs(issue, e.currentTarget)}
          aria-label={'查看 ' + issue.name + ' 异常日志'}
        >
          <ScrollText size={14} />
          看日志
        </button>
      )}
    </article>
  );
}

export function ContainerItems({
  rows,
  logs,
  control,
  busy,
}: {
  rows: ContainerRow[];
  logs: BrowseLogs;
  control?: Control;
  busy: boolean;
}) {
  return (
    <section className="ops-card compose-instances">
      <div className="ops-toolbar">
        <strong>此项目的容器</strong>
        <span className="ops-badge" data-tone={rows.some(warning) ? 'warn' : rows.length ? 'ok' : undefined}>
          {rows.filter(running).length} / {rows.length} 运行中
        </span>
      </div>
      {rows.length ? (
        <div className="compose-rows">
          {rows.map((c) => (
            <article key={c.id}>
              <div>
                <strong>
                  <span className="compose-dot" data-warning={warning(c)} />
                  {c.name}
                </strong>
                <small>
                  {c.ports || c.compose?.service || c.image} · {c.status || c.state}
                </small>
              </div>
              <div className="ops-row-actions">
                <button className="text-button" disabled={busy} type="button" onClick={(e) => logs(c, e.currentTarget)}>
                  <ScrollText size={14} />
                  日志
                </button>
                {control && (
                  <WorkspaceMenu
                    label="操作"
                    title={c.name}
                    disabled={busy}
                    items={[
                      running(c)
                        ? { label: '停止', icon: <Square size={14} />, run: () => control(c, 'stop') }
                        : { label: '启动', icon: <Play size={14} />, run: () => control(c, 'start') },
                      { label: '重启', icon: <RotateCw size={14} />, run: () => control(c, 'restart') },
                    ]}
                  />
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <small>未找到编排路径匹配的容器。可在「本机容器」核对引擎的完整列表。</small>
      )}
    </section>
  );
}
