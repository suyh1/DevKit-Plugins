import { todoReferences, todoTaskTitle } from '../shared/todo-text.mjs';
import type { TodoModel, TodoTask } from '../shared/todo-text.mjs';

export type Stage = { line: number; name: string; tasks: TodoTask[]; total: number; closed: number };
export function stagesOf(model: TodoModel) {
  const groups = new Map<number, Stage>();
  const ungrouped: Stage = { line: 0, name: '未分组', tasks: [], total: 0, closed: 0 };
  // Sections and tasks are already in document order. Keep nested headings in
  // the first-level stage even when indentation mixes tabs and spaces.
  for (const section of model.sections) {
    if (section.archived) continue;
    const parent = section.parent && groups.get(section.parent);
    groups.set(section.line, parent || { line: section.line, name: section.name, tasks: [], total: 0, closed: 0 });
  }
  const result = new Set<Stage>();
  for (const task of model.tasks) {
    if (task.archived || !todoTaskTitle(task)) continue;
    const stage = groups.get(task.section ?? 0) ?? ungrouped;
    stage.tasks.push(task);
    stage.total++;
    if (task.status !== 'open') stage.closed++;
    result.add(stage);
  }
  return [...result];
}

export function taskAt(model: TodoModel, line: number) {
  const number = model.checks.get(line)?.taskLine ?? model.resumesByLine.get(line)?.taskLine ?? line;
  return model.tasksByLine.get(number);
}

export function initialTask(model: TodoModel) {
  let first: TodoTask | undefined, pending: TodoTask | undefined;
  for (const task of model.tasks) {
    if (task.archived || !todoTaskTitle(task)) continue;
    first ??= task;
    if (task.status !== 'open') continue;
    if (task.resume) return task;
    pending ??= task;
  }
  return pending ?? first;
}
export function taskLabel(task: TodoTask) {
  const title = todoTaskTitle(task);
  const references = todoReferences(title);
  const cleaned = references
    .reverse()
    .reduce((value, ref) => value.slice(0, ref.from) + value.slice(ref.to), title)
    .trim();
  return cleaned || references[0]?.name || title;
}
export function matchesTask(task: TodoTask, query: string, mode: string) {
  return (
    (mode === 'all' ||
      mode === task.status ||
      (mode === 'closed' && task.status !== 'open') ||
      (mode === 'resume' && task.status === 'open' && !!task.resume)) &&
    (!query || [task.path, task.text, task.resume?.text].join(' ').toLowerCase().includes(query))
  );
}
