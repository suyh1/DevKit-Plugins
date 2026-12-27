import { useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Code2,
  Link2,
  ListPlus,
  Activity,
  Rocket,
  FileText,
} from 'lucide-react';
import { todoReferences, type TodoTask, type TodoReference } from '../shared/todo-text.mjs';
import { matchesTask, taskLabel, type Stage } from './todo-stages';

type StageProps = {
  stage: Stage;
  tasks: TodoTask[];
  index: number;
  current?: TodoTask;
  locked: boolean;
  pick: (n: number) => void;
  check: (n: number) => void;
  edit: (n: number) => void;
};
const icons = [ClipboardList, Rocket, Activity, BookOpen];
const chunk = 60;

function StageCard({ stage, tasks, index, current, locked, pick, check, edit }: StageProps) {
  const active = tasks.findIndex((task) => task.line === current?.line);
  const [position, set] = useState(0);
  const pages = Math.ceil(tasks.length / chunk);
  const target = active < 0 ? 0 : Math.floor(active / chunk);
  const page = Math.max(0, Math.min(position, pages - 1));
  useLayoutEffect(() => {
    if (active >= 0) set(target);
  }, [current?.line, target]);
  const Icon = icons[index % icons.length];
  return (
    <section className="td-stage" data-active={active >= 0} data-color={index % 4} style={{ order: index }}>
      <header>
        <Icon size={20} />
        <h3>{stage.name}</h3>
        <span>
          {stage.closed} / {stage.total} 已结束
        </span>
      </header>
      <ol>
        {tasks.slice(page * chunk, (page + 1) * chunk).map((task) => {
          const label = taskLabel(task);
          return (
            <li
              key={task.line}
              data-state={task.status}
              data-current={task.line === current?.line}
              style={{ paddingInlineStart: 'min(' + Math.max(0, task.level) * 23 + 'px,30%)' }}
            >
              <input
                type="checkbox"
                aria-label={label + ' · 第 ' + task.line + ' 行'}
                disabled={locked}
                checked={task.status !== 'open'}
                onChange={() => check(task.line)}
              />
              <button
                type="button"
                className="td-task-title"
                data-line={task.line}
                onClick={() => pick(task.line)}
                onDoubleClick={() => edit(task.line)}
                aria-current={current?.line === task.line ? true : undefined}
                title={task.text}
              >
                <span>{label}</span>
                {task.status === 'cancelled' && <small>已取消</small>}
              </button>
              {task.resume && task.status === 'open' && (
                <button className="td-task-resume" title={task.resume.text} onClick={() => pick(task.resume!.line)}>
                  续做点
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {pages > 1 && <Pager unit="任务" current={page} pages={pages} go={set} />}
    </section>
  );
}
function Pager({ unit, current, pages, go }: { unit: string; current: number; pages: number; go: (index: number) => void }) {
  return (
    <div className="td-stage-pages">
      <button type="button" disabled={!current} onClick={() => go(current - 1)}>
        上一页
      </button>
      <span>
        {unit} · {current + 1} / {pages}
      </span>
      <button type="button" disabled={current + 1 === pages} onClick={() => go(current + 1)}>
        下一页
      </button>
    </div>
  );
}

export function TodoProgress({
  groups,
  closed,
  open,
  go,
}: {
  groups: Stage[];
  closed: number;
  open: number;
  go: (n: number) => void;
}) {
  const total = closed + open;
  if (!total) return null;
  return (
    <section className="td-progress" aria-label="清单进度">
      <div className="td-total">
        <span
          className="td-ring"
          style={{ backgroundImage: 'conic-gradient(var(--accent) ' + (100 * closed) / total + '%, var(--line) 0)' }}
        >
          <b>
            {closed}/{total}
          </b>
        </span>
        <div>
          <strong>清单进度</strong>
          <small>
            已结束 {closed} 项 · {open} 项待办
          </small>
        </div>
      </div>
      {groups.length > 16 ? (
        <label className="td-stage-nav">
          跳转阶段
          <select
            value=""
            onChange={(e) => {
              if (e.target.value) go(Number(e.target.value));
            }}
          >
            <option value="">{groups.length} 个阶段</option>
            {groups.map((group) => (
              <option key={group.line} value={group.tasks[0].line}>
                {group.name} · {group.closed}/{group.total}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div className="td-stage-links">
          {groups.map((group, index) => (
            <button
              key={group.line}
              type="button"
              data-color={index % 4}
              onClick={() => go((group.tasks.find((task) => task.status === 'open') ?? group.tasks[0]).line)}
            >
              <span>{group.name}</span>
              <small>
                {group.closed} / {group.total}
              </small>
              <progress value={group.closed} max={group.total} aria-label={group.name} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export function TodoBoard({
  groups,
  query,
  mode,
  clear,
  pick,
  edit,
  check,
  current,
  locked,
}: {
  groups: Stage[];
  query: string;
  mode: string;
  clear: () => void;
} & Pick<StageProps, 'pick' | 'edit' | 'check' | 'current' | 'locked'>) {
  const matches = useMemo(
    () =>
      groups
        .map((stage, index) => ({
          stage,
          index,
          tasks: stage.tasks.filter((task) => matchesTask(task, query.trim().toLowerCase(), mode)),
        }))
        .filter((item) => item.tasks.length),
    [groups, query, mode],
  );
  const [position, setPage] = useState(0);
  const pages = Math.ceil(matches.length / 12);
  const page = Math.max(0, Math.min(position, pages - 1));
  useLayoutEffect(() => {
    const index = matches.findIndex((group) => group.tasks.some((task) => task.line === current?.line));
    setPage(index < 0 ? 0 : Math.floor(index / 12));
  }, [current?.line, query, mode]);
  if (!matches.length)
    return (
      <div className="td-empty">
        {groups.length ? (
          <>
            <span>没有匹配的任务。</span>
            <button type="button" className="text-button" onClick={clear}>
              清除筛选
            </button>
          </>
        ) : (
          <>
            <span>当前清单没有待办任务。</span>
            <button type="button" className="text-button" onClick={() => edit(1)}>
              查看清单正文
            </button>
          </>
        )}
      </div>
    );
  const batch = matches.slice(page * 12, (page + 1) * 12);
  return (
    <div className="td-stages" data-single={batch.length === 1}>
      {[0, 1].map((side) => (
        <div className="td-stack" key={side}>
          {batch
            .filter((_, index) => index % 2 === side)
            .map(({ stage, tasks, index }) => (
              <StageCard key={stage.line} {...{ stage, tasks, index, current, locked, pick, check, edit }} />
            ))}
        </div>
      ))}
      {pages > 1 && <Pager unit="阶段" current={page} pages={pages} go={setPage} />}
    </div>
  );
}

export function CurrentTask({
  current,
  activeLine,
  canEdit,
  locked,
  check,
  child,
  edit,
  openRef,
  tools,
}: {
  current: TodoTask;
  activeLine: number;
  canEdit: boolean;
  locked: boolean;
  check: (n: number) => void;
  child: () => void;
  edit: (n: number) => void;
  openRef: (reference: TodoReference) => void;
  tools: ReactNode;
}) {
  const [expanded, expand] = useState(true);
  const references = todoReferences(current.text);
  return (
    <aside className="td-current" aria-label="当前任务">
      <button className="td-disclose" aria-expanded={expanded} type="button" onClick={() => expand(!expanded)}>
        <FileText size={16} />
        当前任务{expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
      </button>
      {expanded && (
        <>
          <h3>{taskLabel(current)}</h3>
          <small>
            {current.path || '未分组'} · 第 {current.line} 行
          </small>
          {current.resume && current.status === 'open' && (
            <p data-selected={current.resume.line === activeLine}>续做点 · {current.resume.text}</p>
          )}
          {references.map((ref) => (
            <button type="button" className="text-button td-open-ref" key={ref.from} onClick={() => openRef(ref)}>
              <Link2 size={14} />
              打开{ref.name}
            </button>
          ))}
          {current.checks.length > 0 && (
            <details className="td-check-list">
              <summary>
                验收明细 · {current.checks.filter((c) => c.checked).length}/{current.checks.length}
              </summary>
              <div>
                {current.checks.map((c) => (
                  <label key={c.line}>
                    <input type="checkbox" checked={c.checked} disabled={locked} onChange={() => check(c.line)} />
                    {c.text}
                  </label>
                ))}
              </div>
            </details>
          )}
          <div className="td-task-buttons">
            {canEdit && (
              <button type="button" className="td-secondary" disabled={locked} onClick={child}>
                <ListPlus size={14} />
                添加子任务
              </button>
            )}
            <button type="button" className="td-secondary" onClick={() => edit(current.line)}>
              <Code2 size={14} />
              打开源码位置
            </button>
          </div>
        </>
      )}
      {tools}
    </aside>
  );
}
