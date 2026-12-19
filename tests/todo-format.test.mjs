import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { organizeConfigs } from '../plugins/project-todos/server/config-layout.mjs';
import { createTodoLists } from '../plugins/project-todos/server/todo-lists.mjs';
import { archiveTodo, changeTodoLine, isTodoDate, parseTodo, updateTodoLine, planTodoCommand, todoChildIndent, todoGroupAt, todoGroupDefaults, todoReferences } from '../plugins/project-todos/shared/todo-text.mjs';
async function fixture(work) {
  const temp = await realpath(tmpdir());
  const root = await mkdtemp(path.join(temp, 'devkit-planning-sharing-'));
  try { await work(root); }
  finally {
    assert.equal(path.dirname(root), temp);
    assert.ok(path.basename(root).startsWith('devkit-planning-sharing-'));
    await rm(root, { recursive: true, force: true });
  }
}

test('first activation initializes a fresh configuration directory', async () => fixture(async root => {
  const dir = path.join(root, 'configs');
  await organizeConfigs(dir);
  const manager = await createTodoLists(dir);
  try { assert.deepEqual((await manager.request('get')).documents, []); }
  finally { await manager.close(); }
}));

test('both legacy formats become text lists with their publication and unmodified originals', async () => fixture(async root => {
  for (const version of [1, 2]) {
    const dir = path.join(root, String(version));
    await mkdir(dir);
    const old = path.join(dir, 'project-todos.json');
    const contents = JSON.stringify({ version, projects: [{
      id: 'project', key: 'DEV', name: '旧项目', description: '项目说明', revision: 4, published: version === 2,
      milestones: [{ id: 'group', title: '发行', due: '2026-12-01' }],
      tasks: [{ id: 'original', number: 3, title: '原有任务', description: '任务说明', assignee: '实施组',
        status: 'done', priority: 'high', due: '2026-12-01', milestoneId: 'group',
        checklist: [{ title: '确认结果', done: false }], comments: [{ actor: '访客', text: '回归备注' }],
      }],
    }] });
    await writeFile(old, contents);
    await organizeConfigs(dir);
    const manager = await createTodoLists(dir);
    const [converted] = (await manager.request('get')).documents;
    assert.equal(converted.name, '旧项目');
    assert.equal(converted.revision, 4);
    assert.equal(converted.published, version === 2);
    assert.match(converted.body, /发行:/);
    assert.match(converted.body, /✔ 原有任务 @high @due\(2026-12-01\) @owner\(实施组\) @id\(DEV-3\)/);
    assert.match(converted.body, /☐ 确认结果/);
    assert.match(converted.body, /# 回归备注/);
    await manager.request('save', { id: converted.id, revision: 4, body: '新清单:\n  ☐ 持续编辑' });
    await manager.close();
    assert.equal(await readFile(path.join(dir, 'planning', 'project-todos.json'), 'utf8'), contents);
    const reopened = await createTodoLists(dir);
    assert.equal((await reopened.request('get')).documents[0].body, '新清单:\n  ☐ 持续编辑');
    await reopened.close();
  }
}));

test('Todo+ editing preserves notes, Markdown states and unfinished children when archiving', () => {
  const source = [
    '工作:', '  - [x] 已交付 @done(2026-11-18 09:00)', '    # 历史备注', '  ✔ 仍有子任务',
    '    ☐ 未完成 @today', '  ✘ 已取消', '  升级:', '    - 验证 @due(2026-12-01)', '',
    'Archive:', '  ✔ 已存档', '', '下一组:', '☐ 其他', '',
  ].join('\n');
  const wrapped = archiveTodo(source);
  assert.equal(wrapped.archived, 2);
  assert.match(wrapped.body, /工作:\n  ✔ 仍有子任务\n    ☐ 未完成/);
  assert.match(wrapped.body, /Archive:\n  ✔ 已存档\n  - \[x\] 已交付.*@project\(工作\)\n    # 历史备注\n  ✘ 已取消 @project\(工作\)/);
  assert.equal(parseTodo(wrapped.body).tasks.find(task => task.text === '其他').path, '下一组');
  assert.equal(archiveTodo(wrapped.body).body, wrapped.body);
  const time = '2026-11-18 12:00';
  const finished = changeTodoLine('  ☐ 整理 @today @due(2026-12-01)', 'done', time);
  assert.equal(finished, '  ✔ 整理 @today @due(2026-12-01) @done(2026-11-18 12:00)');
  assert.equal(changeTodoLine(finished, 'done', time), '  ☐ 整理 @today @due(2026-12-01)');
});

test('Todo extensions preserve indentation, named views, reference offsets and archived dependencies', () => {
  const source = [
    ':: 视图 待验收 @tag(验收) @state(open)', '发布:', '  :: 默认 @验收 @owner(旧值) @id(忽略)',
    '  ☐ 验证 [[共享:发布材料]] [[工具:JSON 格式化]] @after(build,auth) @wait(小周) @review(2026-12-01)',
    '    ? [ ] ZIP 完整', '    :: 接着 验证只读访问', '    ☐ 子任务', '      ? [x] 已检查',
    '  测试:', '    :: 默认 @owner(小陈)', '    ☐ 复验 @after(dup,unknown,self) @id(self)',
    '☐ 结束测试 @id(dup)', '  ☐ 另一个编号冲突 @id(dup)', 'Archive:', '  ✔ 已打包 @id(build)', '  ✘ 认证已取消 @id(auth)',
  ].join('\n');
  const model = parseTodo(source);
  const first = model.tasksByLine.get(4), second = model.tasksByLine.get(11);
  assert.equal(first.endLine, 8);
  assert.deepEqual(first.checks.map(check => [check.line, check.checked]), [[5, false]]);
  assert.equal(model.checks.get(8).taskLine, 7);
  assert.equal(first.resume, model.resumesByLine.get(6));
  assert.equal(first.resume.text, '验证只读访问');
  assert.equal(first.resume.endLine, 6);
  assert.deepEqual(first.waiting, { person: '小周', review: '2026-12-01' });
  assert.deepEqual(first.dependencies.map(dep => [dep.id, dep.state, dep.line]), [['build', 'done', 15], ['auth', 'cancelled', 16]]);
  assert.deepEqual(second.dependencies.map(dep => dep.state), ['duplicate', 'missing', 'self']);
  assert.deepEqual(model.views.map(view => [view.name, ...view.filters.map(tag => tag.value)]), [['待验收', '验收', 'open']]);
  assert.deepEqual(todoGroupDefaults(model, todoGroupAt(model, 11)), ['@owner(小陈)', '@验收']);
  assert.deepEqual(todoGroupDefaults(model, todoGroupAt(model, 12)), ['@验收', '@owner(旧值)']);
  assert.deepEqual(todoReferences(first.text).map(ref => [ref.kind, ref.name, first.text.slice(ref.from, ref.to)]), [
    ['share', '发布材料', '[[共享:发布材料]]'], ['tool', 'JSON 格式化', '[[工具:JSON 格式化]]'],
  ]);
  assert.deepEqual(planTodoCommand(model, [5], 'done').edits, [[5, '    ? [x] ZIP 完整']]);
  const note = parseTodo('发布:\n  :: 默认 @验收 @owner(小陈)\n  核对说明 @owner(小周)');
  assert.deepEqual(planTodoCommand(note, [3], 'box').edits, [[3, '  ☐ 核对说明 @owner(小周) @验收']]);
});

test('subtasks can keep nesting beneath resume points and retain their own state', () => {
  const nested = Array.from({ length: 32 }, (_, index) => `${' \t'}${'  '.repeat(index)}☐ 步骤 ${index + 1}`);
  const model = parseTodo(['✔ 发布', ' :: 续做 从只读账号开始', ...nested, ' ☐ 配置', '☐ 下一项'].join('\n'));
  const [parent, ...tasks] = model.tasks;
  const resume = model.resumesByLine.get(2);
  assert.equal(parent.resume, resume);
  assert.equal(resume.taskLine, parent.line);
  assert.equal(resume.endLine, nested.length + 2);
  assert.equal(parent.endLine, resume.endLine + 1);
  assert.equal(todoChildIndent(model, parent), ' ');
  assert.equal(todoChildIndent(model, resume), ' \t');
  assert.equal(tasks[0].level, 2);
  assert.equal(tasks[nested.length - 1].level, nested.length + 1);
  assert.deepEqual(tasks.slice(-2).map(task => task.level), [1, 0]);
  assert.deepEqual(planTodoCommand(model, [3], 'done').edits.map(([line]) => line), [3]);
  assert.equal(archiveTodo(model.lines.join('\n')).archived, 0);
});

test('completing a recurring Todo keeps history, generates one dated successor and resets acceptance', () => {
  const source = [
    '发布:', '  ☐ 验证 @验收 @id(verify) @after(build) @due(2026-11-16) @repeat(每周一) @wait(小周) @review(2026-11-17)',
    '    ? [ ] ZIP 完整', '    :: 接着 验证当前期', '  ☐ 其他', '',
  ].join('\n');
  const date = new Date(2026, 10, 18, 12);
  const apply = (model, plan) => {
    const edits = new Map(plan.edits);
    return model.lines.map((line, index) => edits.get(index + 1) ?? line).join('\n');
  };
  const before = parseTodo(source), plan = planTodoCommand(before, [2, 3], 'done', date);
  assert.equal(planTodoCommand(before, [2], 'done', date).pendingChecks, 1);
  assert.equal(plan.pendingChecks, 0);
  assert.equal(plan.repeated, 1);
  const after = parseTodo(apply(before, plan));
  assert.match(after.lines[1], /✔ 验证 .*@id\(verify\).*@done\(/);
  assert.doesNotMatch(after.lines[1], /@repeat/);
  assert.equal(after.lines[2], '    ? [x] ZIP 完整');
  assert.equal(after.lines[4], '  ☐ 验证 @验收 @repeat(每周一) @due(2026-11-23)');
  assert.equal(after.lines[5], '    ? [ ] ZIP 完整');
  assert.equal(after.lines[6], '  ☐ 其他');
  const reopened = parseTodo(apply(after, planTodoCommand(after, [2], 'done', date)));
  assert.equal(planTodoCommand(reopened, [2], 'done', date).repeated, 0);

  for (const [rule, dateValue, start, expected] of [
    ['每月31日', '2024-01-31', new Date(2024, 0, 31), '2024-02-29'],
    ['每月31日', '2024-02-29', new Date(2024, 1, 29), '2024-03-31'],
    ['每周', '2026-11-06', date, '2026-11-20'],
    ['每天', '', date, '2026-11-19'],
  ]) {
    const model = parseTodo(`☐ 回归 ${dateValue ? `@due(${dateValue}) ` : ''}@repeat(${rule})`);
    const result = planTodoCommand(model, [1], 'done', start);
    assert.match(apply(model, result), new RegExp(`@due\\(${expected}\\)$`));
  }
  const invalid = planTodoCommand(parseTodo('☐ 错误日期 @due(2026-02-30) @repeat(每天)'), [1], 'done', date);
  assert.equal(invalid.invalidRepeats, 1);
  assert.equal(invalid.repeated, 0);
  assert.equal(isTodoDate('2026-02-30'), false);
});

test('shorthand and full-width Todo syntax keep acceptance state and resolve the same directives', () => {
  const body = [
    '：： 自定义视图 待验收 @tag(验收) @state(open)', '发布:', '  :: 分组默认 @验收', '  ☐ 检查下载',
    '    ? ZIP 能解压', '    ？ [✓] 文件名正确', '    :: 续做 改用只读账号',
  ].join('\n');
  const model = parseTodo(body), task = model.tasksByLine.get(4);
  assert.equal(model.views[0].name, '待验收');
  assert.deepEqual([...model.sections[0].defaults.values()], ['@验收']);
  assert.equal(task.resume, model.resumesByLine.get(7));
  assert.equal(task.resume.text, '改用只读账号');
  assert.deepEqual(task.checks.map(check => [check.text, check.checked]), [['ZIP 能解压', false], ['文件名正确', true]]);
  assert.equal(changeTodoLine(model.lines[4], 'done', ''), '    ? [x] ZIP 能解压');
  assert.equal(changeTodoLine(model.lines[5], 'done', ''), '    ？ [ ] 文件名正确');
  assert.equal(changeTodoLine('? 这是旧的普通说明', 'done', ''), '? 这是旧的普通说明');
});

test('incremental line edits match a fresh parse without mutating prior snapshots', () => {
  const source = '开发:\n  ☐ 监控 @id(a)\n    ? [ ] 验收\n    备注\n  ☐ 发布 @after(a)\n  :: 视图 清单 @state(open)';
  const original = parseTodo(source);
  let model = original;
  for (const [number, line] of [
    [2, '  ☐ 监控告警 @id(a) @wait(我) @review(2026-12-01)'],
    [3, '    ? [x] 验收完毕'],
    [4, '    备注修改'],
    [5, '  ☐ 发布到正式环境 @after(a)'],
  ]) {
    const next = updateTodoLine(model, number, line);
    const lines = model.lines.slice();
    lines[number - 1] = line;
    assert.deepEqual(next, parseTodo(lines.join('\n')));
    model = next;
  }
  for (const [number, line] of [
    [1, '维护:'], [2, '  ✔ 监控 @id(a)'], [2, '  ☐ 监控 @id(b)'], [2, '☐ 监控 @id(a)'],
    [3, '  ? [ ] 验收'], [4, ''], [5, '  ☐ 发布 @after(b)'], [5, '  ☐ 发布\n更多'],
  ]) assert.equal(updateTodoLine(model, number, line), undefined);
  assert.deepEqual(original, parseTodo(source));
});

test('archive preserves a block with 150000 notes, sibling order and open descendants', () => {
  const notes = '  备注\n'.repeat(150000);
  const source = '✔ 第一项\n' + notes + '  最后备注\n✔ 第二项\n✔ 保留\n  ☐ 子任务';
  const result = archiveTodo(source);
  assert.equal(result.archived, 2);
  assert.ok(result.body.startsWith('✔ 保留\n  ☐ 子任务\n\nArchive:\n  ✔ 第一项\n'));
  assert.ok(result.body.endsWith('    最后备注\n  ✔ 第二项'));
  assert.equal(result.body.split('    备注\n').length, 150001);
});
