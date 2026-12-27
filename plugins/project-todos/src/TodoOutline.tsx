import { TextInput } from './todo-plugin-api';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, GitBranch, ListTree, Play } from 'lucide-react';
import { isTodoDate, todoReferences, todoTaskTitle } from '../shared/todo-text.mjs';
import type { TodoDependency, TodoModel, TodoTask, TodoSection } from '../shared/todo-text.mjs';

const dependencyLabels: Record<TodoDependency['state'], string> = {
  open: '前置未完成', done: '前置已完成', cancelled: '前置已取消', self: '引用了当前任务', duplicate: '前置编号重复', missing: '找不到前置任务',
};

export function needsTodoFollowUp(task: TodoTask, today: string) {
  const review = task.waiting?.review;
  return !task.archived && task.status === 'open' && !!review && isTodoDate(review) && review <= today;
}

function hasTag(task: TodoTask, value: string) {
  const label = value.trim().toLowerCase().replace(/^@/, '');
  return task.tags.some(tag => tag.name === label || (tag.name === 'tag' && tag.value.trim().toLowerCase() === label));
}

function outlineTitle(task: TodoTask) {
  const source = todoTaskTitle(task);
  return todoReferences(source).reverse().reduce((title, reference) =>
    title.slice(0, reference.from) + reference.name + title.slice(reference.to), source);
}

function matchesState(task: TodoTask, state: string, today: string) {
  if (state === 'all') return true;
  if (state === 'closed') return task.status !== 'open';
  if (state === 'done' || state === 'cancelled') return task.status === state;
  if (task.archived || task.status !== 'open') return false;
  switch (state) {
    case 'open': return true;
    case 'today': {
      const due = task.tags.find(tag => tag.name === 'due')?.value.trim();
      return hasTag(task, 'today') || !!due && isTodoDate(due) && due <= today;
    }
    case 'waiting': return !!task.waiting;
    case 'follow-up': return needsTodoFollowUp(task, today);
    case 'ready': return !task.waiting && task.dependencies.every(dependency => dependency.state === 'done');
    case 'blocked': return task.dependencies.some(dependency => dependency.state !== 'done');
    case 'resume': return !!task.resume;
    default: return false;
  }
}

const chunkSize = 32;
type OutlineRow = TodoSection | TodoTask;

// Rows wrap and can expand to show checks. Measure small groups instead of
// imposing a fixed height on text, keeping a group on either side for focus.
function OutlineWindow({ rows, render }: { rows: OutlineRow[]; render(item: OutlineRow): ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null);
  const measured = useRef(new Map<number, number>());
  const [page, setPage] = useState(0);
  const count = Math.ceil(rows.length / chunkSize);
  const center = Math.min(page, count - 1);
  const first = Math.max(0, center - 1), end = Math.min(count, center + 2);
  const height = (i: number) => measured.current.get(i) ?? Math.min(chunkSize, rows.length - i * chunkSize) * 44;
  function space(from: number, to: number) {
    let total = 0;
    for (let i = from; i < to; i++) total += height(i);
    return total;
  }
  useLayoutEffect(() => {
    const root = viewport.current;
    if (!root) return;
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(entries => {
      for (const entry of entries) {
        const list = entry.target as HTMLUListElement;
        if (list.offsetHeight > 0) measured.current.set(Number(list.dataset.page), list.offsetHeight);
      }
    });
    for (const list of root.querySelectorAll('ul')) {
      if (list.offsetHeight > 0) measured.current.set(Number(list.dataset.page), list.offsetHeight);
      observer?.observe(list);
    }
    return () => observer?.disconnect();
  }, [first, end, rows.length]);
  function scroll() {
    let top = viewport.current?.scrollTop ?? 0, index = 0;
    while (index < count - 1 && top >= height(index)) top -= height(index++);
    setPage(index);
  }
  const groups = [];
  for (let i = first; i < end; i++) {
    groups.push(<ul key={i} data-page={i}>{rows.slice(i * chunkSize, (i + 1) * chunkSize).map(render)}</ul>);
  }
  return <div className="td-outline-scroll" ref={viewport} onScroll={scroll}>
    <div aria-hidden="true" style={{ height: space(0, first) }} />
    {groups}
    <div aria-hidden="true" style={{ height: space(end, count) }} />
  </div>;
}

export default function TodoOutline({ model, today, jump,close }: { close?:()=>void; model: TodoModel; today: string; jump(line: number): void }) {
  const [search, setSearch] = useState(''), [status, setStatus] = useState('all');
  const normalized = search.trim().toLowerCase();
  const [filter, setFilter] = useState('');
  const delayFilter = model.tasks.length > 500 && normalized !== '';
  useEffect(() => {
    if (!delayFilter) return;
    const timer = setTimeout(() => setFilter(normalized), 60);
    return () => clearTimeout(timer);
  }, [delayFilter, normalized]);
  const query = delayFilter ? filter : normalized;
  const view = model.views.find(item => status === `view:${item.name}`);
  const mode = status.startsWith('view:') ? 'all' : status;
  const { rows, steps } = useMemo(() => {
    const tasks = model.tasks.filter(task => {
      if (!todoTaskTitle(task) || !matchesState(task, mode, today)) return false;
      if (view && !view.filters.every(filter => filter.name === 'tag' ? hasTag(task, filter.value) : matchesState(task, filter.value.trim(), today))) return false;
      if (query.startsWith('@')) return hasTag(task, query);
      return !query || `${task.text} ${task.path} ${task.resume?.text ?? ''} ${task.waiting?.person ?? ''}`.toLowerCase().includes(query);
    });
    const steps = tasks.flatMap(task => !task.archived && task.status === 'open' && task.resume ? [task.resume] : []);
    const matched = !query && mode === 'all' && !view ? undefined : new Set(tasks.map(task => task.section));
    // Both inputs are already in document order.
    const rows: OutlineRow[] = [];
    let index = 0;
    for (const section of model.sections) {
      while (index < tasks.length && tasks[index].line < section.line) rows.push(tasks[index++]);
      if (!matched || matched.has(section.line)) rows.push(section);
    }
    while (index < tasks.length) rows.push(tasks[index++]);
    return { rows, steps };
  }, [model.tasks, model.sections, view, mode, query, today]);
  const [resumeLine, setResumeLine] = useState(0);
  const position = steps.findIndex(step => step.line === resumeLine);
  function navigateStep(delta: number) {
    const index = position < 0 ? (delta > 0 ? 0 : steps.length - 1) : (position + delta + steps.length) % steps.length;
    const next = steps[index]; setResumeLine(next.line); jump(next.line);
  }
  return <aside className="td-outline" aria-label="清单大纲">
    <header><h3>任务大纲</h3>{close&&<button className="text-button" onClick={close}>收起大纲</button>}</header>
    <div className="td-outline-filters">
      <TextInput type="search" aria-label="筛选大纲" placeholder="搜索或输入 @标签" value={search} onChange={event => setSearch(event.target.value)} />
      <select aria-label="筛选任务状态" value={view ? status : mode} onChange={event => setStatus(event.target.value)}>
        <option value="all">全部</option><option value="open">待办</option><option value="today">今日与逾期</option><option value="closed">已结束</option>
        <option value="resume">继续做</option><option value="waiting">等待回访</option><option value="follow-up">到期回访</option>
        <option value="ready">可开始</option><option value="blocked">等待前置</option>
        {model.views.length > 0 && <optgroup label="自定义视图">{model.views.map(item => <option key={item.name} value={`view:${item.name}`}>{item.name}</option>)}</optgroup>}
      </select>
    </div>
    {!!steps.length && <nav className="resume-player" aria-label="浏览续做点"><button aria-label="上一个续做点" onClick={() => navigateStep(-1)}>‹</button><span>{position >= 0 ? steps[position].text : '继续做'} · {position >= 0 ? (position + 1) + '/' : ''}{steps.length}</span><button aria-label="下一个续做点" onClick={() => navigateStep(1)}>›</button></nav>}
    {rows.length ? <OutlineWindow key={JSON.stringify([query, status])} rows={rows} render={item => {
      if (item.kind === 'section') return <li key={item.line}>
        <button type="button" className="td-outline-section" onClick={() => jump(item.line)}><ListTree size={14} /><strong>{item.path}</strong><small>{item.line}</small></button>
      </li>;
      const resume = !item.archived && item.status === 'open' ? item.resume : undefined;
      const followUp = needsTodoFollowUp(item, today);
      const title = outlineTitle(item);
      const checked = item.checks.filter(check => check.checked).length;
      return <li key={item.line} style={{ paddingInlineStart: `min(${item.level * 10}px, 30%)` }}>
        <button type="button" className="td-outline-task" onClick={() => jump(mode === 'resume' && resume ? resume.line : item.line)}>
          <span className={`td-mark-${item.status}`} aria-hidden="true">{item.status === 'done' ? '✔' : item.status === 'cancelled' ? '✘' : '☐'}</span>
          <span className="td-outline-task-name" title={item.text}>{title}</span>
          {item.checks.length > 0 ? <span className="td-check-progress">
            <small>{`验收 ${checked}/${item.checks.length}`}</small>
            <progress aria-label="验收进度" value={checked} max={item.checks.length} />
          </span> : <small>{item.line}</small>}
        </button>
        <div className="td-outline-details">{item.checks.length > 0 && <details><summary>验收明细</summary><div className="disclosure-scroll">{item.checks.map(check => <button key={check.line} onClick={() => jump(check.line)}>{check.checked ? '已验收' : '待验收'} · {check.text}</button>)}</div></details>}
          {resume && <button type="button" className="td-outline-resume" onClick={() => jump(resume.line)}><Play size={12} aria-hidden="true" /><span>继续做 · {resume.text}</span></button>}
          {!item.archived && item.status === 'open' && item.waiting && <small data-due={followUp}>
            <CalendarDays size={12} aria-hidden="true" /><span>{followUp ? '回访到期' : '等待回访'}{item.waiting.person && ` · ${item.waiting.person}`}{item.waiting.review && ` · ${item.waiting.review}`}</span>
          </small>}
          {!item.archived && item.status === 'open' && item.dependencies.map(dependency => {
            const text = `${dependencyLabels[dependency.state]} · ${dependency.id}`;
            return dependency.line && dependency.state !== 'self'
              ? <button key={dependency.id} type="button" onClick={() => jump(dependency.line!)}><GitBranch size={12} aria-hidden="true" /><span>{text}</span></button>
              : <small key={dependency.id} data-due="true"><GitBranch size={12} aria-hidden="true" /><span>{text}</span></small>;
          })}
        </div>
      </li>;
    }} /> : <p>没有匹配的任务。</p>}
  </aside>;
}
