import { expect, it } from 'vitest';
import { parseTodo } from '../shared/todo-text.mjs';
import { stagesOf, initialTask, taskAt, taskLabel, matchesTask } from './todo-stages';
it('keeps children in the parent stage and excludes the archive, headings and blank rows', () => {
  const model = parseTodo(
    '☐ 根任务\n发布:\n  ✔ 结束\n  ☒\n  子组:\n    ☐ 下期\n      ☐ 检查\n下班前:\n  ☐ 交接\n归档:\n  ✔ 旧任务',
  );
  expect(stagesOf(model).map((g) => [g.name, g.closed, g.total])).toEqual([
    ['未分组', 0, 1],
    ['发布', 1, 3],
    ['下班前', 0, 1],
  ]);
});
it('selects the first unfinished resume point and resolves checks to their owner', () => {
  const model = parseTodo('发布:\n  ☐ 当前\n  ☐ 验收 [[共享:交接清单]] @today\n    ? 读取\n    :: 续做 复验\n  ✘ 下线');
  const task = initialTask(model)!;
  expect(task.line).toEqual(3);
  expect(taskAt(model, 4)).toBe(task);
  expect(taskAt(model, 5)).toBe(task);
  expect(taskLabel(task)).toBe('验收');
  expect(matchesTask(task, '复验', 'resume')).toBe(true);
  expect(matchesTask(task, '交接', 'closed')).toBe(false);
});
it('counts filtered and cancelled tasks without adding empty rows', () => {
  const stages = stagesOf(parseTodo('草稿:\n  ☐ \n上线:\n  ✘ 取消\n  ☐ 未完成'));
  expect(stages).toHaveLength(1);
  expect(stages[0].closed).toBe(1);
  expect(stages[0].tasks.filter((t) => matchesTask(t, '', 'open')).length).toBe(1);
});
