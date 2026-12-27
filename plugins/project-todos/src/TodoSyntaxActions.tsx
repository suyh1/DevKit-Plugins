import {
  FloatingDetails,
  TextInput,
  SegmentedControl,
  workspaceModules,
  RelatedLink,
  useWorkspaceGuard,
  fileShareRequest,
  publishedShares,
  Modal,
  ModalCancel,
  ModalForm,
} from './todo-plugin-api';
import { useId, useMemo, useState, useEffect, useRef } from 'react';
import { CalendarDays, GitBranch, Layers, LayoutList, Link2, ListChecks, Play, Repeat2 } from 'lucide-react';
import { todoGroupAt, todoTaskTitle } from '../shared/todo-text.mjs';
import type { TodoModel } from '../shared/todo-text.mjs';
import type { FileShareState } from './planning-share-api';
import type { TodoEditorHandle } from './TodoTextEditor';
import { planTodoSyntax, todoRepeatRules, todoSyntaxFields, todoViewStates } from './todo-syntax-actions';
import type { TodoSyntaxAction, TodoSyntaxFields } from './todo-syntax-actions';
import { available, type Providers } from '../../../sdk/contributions';

const actions = [
  ['check', '验收条件', ListChecks],
  ['resume', '续做点', Play],
  ['view', '自定义视图', LayoutList],
  ['reference', '添加引用', Link2],
  ['wait', '等待回访', CalendarDays],
  ['dependency', '前置任务', GitBranch],
  ['repeat', '周期任务', Repeat2],
  ['defaults', '分组默认', Layers],
] as const;

type Props = {
  onFocusLine: (line: number) => void;
  editableCount: number;
  taskCount: number;
  active: boolean;
  model: TodoModel;
  editor: TodoEditorHandle | null;
  line: number;
  locked: boolean;
  portal: boolean;
  workspaces?: Providers;
};

export default function TodoSyntaxActions({
  onFocusLine,
  editableCount,
  taskCount,
  active,
  model,
  editor,
  line,
  locked,
  portal,
  workspaces,
}: Props) {
  const modules = workspaceModules.filter((item) => available(workspaces, item.id));
  const [draft, setDraft] = useState<{ action: TodoSyntaxAction; fields: TodoSyntaxFields; model: TodoModel } | null>(null);
  const plannedFocus = useRef<number | null>(null);
  // Modal restores its opener in passive cleanup. Move to the edited line
  // after that cleanup, without a later frame that might undo an outline jump.
  useEffect(() => {
    if (draft || plannedFocus.current === null) return;
    const target = plannedFocus.current;
    plannedFocus.current = null;
    onFocusLine(target);
  }, [draft, onFocusLine]);
  const [error, setError] = useState('');
  const [shares, setShares] = useState<{ id: string; name: string }[]>();
  const peopleList = useId();
  const guard = useWorkspaceGuard();
  async function loadShares() {
    if (!guard('file-shares')) return;
    try {
      const result = portal ? await publishedShares() : await fileShareRequest<FileShareState>('get');
      setShares(result.shares);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }
  const tasks = useMemo(
    () => draft?.model.tasks.map((task) => ({ task, title: todoTaskTitle(task) })).filter((item) => item.title) ?? [],
    [draft?.model],
  );
  const editable = useMemo(() => tasks.filter((item) => !item.task.archived), [tasks]);
  const groups = useMemo(() => model.sections.filter((section) => !section.archived), [model.sections]);

  const current = model.tasksByLine.get(line);
  const enclosing = useMemo(() => {
    if (current && !current.archived && todoTaskTitle(current)) return current;
    for (let i = model.tasks.length - 1; i >= 0; i--) {
      const task = model.tasks[i];
      if (task.line <= line && task.endLine >= line && !task.archived && todoTaskTitle(task)) return task;
    }
  }, [current, line, model.tasks]);
  const [query, setQuery] = useState('');
  function begin(action: TodoSyntaxAction) {
    setQuery('');
    setShares(undefined);
    const task = enclosing ?? model.tasks.find((item) => !item.archived && todoTaskTitle(item));
    const group = todoGroupAt(model, line);
    const target = action === 'defaults' ? (group && !group.archived ? group.line : groups[0]?.line) : task?.line;
    setError('');
    setDraft({ action, model, fields: todoSyntaxFields(action, model, target ?? 0, portal) });
  }

  function update(values: Partial<TodoSyntaxFields>) {
    setDraft((current) => current && { ...current, fields: { ...current.fields, ...values } });
    setError('');
  }

  function submit() {
    if (!draft || !editor || locked) return;
    try {
      const plan = planTodoSyntax(draft.model, draft.action, draft.fields);
      if (!editor.applySyntax(draft.model.lines.join('\n'), plan.edits)) throw new Error('清单已变更，请关闭窗口后重试。');
      plannedFocus.current = plan.focus;
      setDraft(null);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  const action = draft?.action;
  const fields = draft?.fields;
  const targets = useMemo(
    () =>
      action === 'defaults'
        ? groups.map((group) => ({ line: group.line, title: group.path }))
        : editable.map(({ task, title }) => ({ line: task.line, title })),
    [groups, editable, action],
  );
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return targets;
    return targets.filter(
      (item) =>
        item.line === Number(fields?.target) || item.title.toLowerCase().includes(term) || String(item.line).includes(term),
    );
  }, [targets, query, fields?.target]);
  const label = actions.find(([name]) => name === action)?.[1];
  const input = (name: string, placeholder: string, required = true) =>
    fields && (
      <label className="pc-field">
        {name}
        <TextInput
          required={required}
          maxLength={240}
          placeholder={placeholder}
          value={fields.primary}
          onChange={(event) => update({ primary: event.target.value })}
        />
      </label>
    );

  const inTask = !!enclosing;
  const group = todoGroupAt(model, line);
  const primary = inTask ? ['check', 'resume'] : group && !group.archived ? ['defaults'] : ['view'];
  const actionButton = ([name, text, Icon]: (typeof actions)[number]) => {
    const unavailable =
      name === 'defaults' && !groups.length
        ? '先添加分组'
        : name !== 'defaults' && name !== 'view' && !editableCount
          ? '先添加任务'
          : name === 'dependency' && taskCount < 2
            ? '至少需要两项任务'
            : '';
    return (
      <button
        key={name}
        type="button"
        aria-haspopup="dialog"
        title={unavailable || text}
        disabled={locked || !editor || !!unavailable}
        onClick={(event) => {
          const details = event.currentTarget.closest('details');
          if (details) {
            details.open = false;
            details.querySelector('summary')?.focus({ preventScroll: true });
          }
          begin(name);
        }}
      >
        <Icon size={14} />
        {text}
        {unavailable && <small>{unavailable}</small>}
      </button>
    );
  };
  return (
    <>
      <div className="td-toolbar td-syntax-toolbar" role="group" aria-label="待办扩展操作">
        {actions.filter(([name]) => primary.includes(name)).map(actionButton)}
        <FloatingDetails className="td-more">
          <summary>扩展语法</summary>
          <div className="td-menu">
            {(
              [
                ['任务进展', ['check', 'resume', 'dependency', 'wait', 'repeat']],
                ['组织清单', ['view', 'reference', 'defaults']],
              ] as const
            ).map(([label, names]) => {
              const items = actions.filter(([name]) => (names as readonly string[]).includes(name) && !primary.includes(name));
              return (
                items.length > 0 && (
                  <fieldset key={label}>
                    <legend>{label}</legend>
                    {items.map(actionButton)}
                  </fieldset>
                )
              );
            })}
          </div>
        </FloatingDetails>
      </div>
      {draft && fields && (
        <Modal
          active={active}
          title={label!}
          closeLabel="关闭待办扩展操作"
          close={() => setDraft(null)}
          draft={fields}
          className="td-settings-dialog"
        >
          <ModalForm
            footer={
              <footer className="pc-form-footer">
                <ModalCancel />
                <button className="run-button" disabled={locked}>
                  写入清单
                </button>
              </footer>
            }
            className="td-settings td-syntax-form"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            {action !== 'view' && targets.length > 50 && (
              <label className="pc-field">
                筛选目标（保留当前选项）
                <TextInput value={query} placeholder="按名称或行号查找" onChange={(event) => setQuery(event.target.value)} />
              </label>
            )}
            {action !== 'view' && (
              <label className="pc-field">
                {action === 'defaults' ? '选择分组' : action === 'dependency' ? '当前任务' : '应用到任务'}
                <select
                  value={fields.target}
                  required
                  onChange={(event) => {
                    setDraft({
                      ...draft,
                      fields: todoSyntaxFields(draft.action, draft.model, Number(event.target.value), portal),
                    });
                    setError('');
                  }}
                >
                  {filtered.map(({ line, title }) => (
                    <option key={line} value={line}>
                      {title} · 第 {line} 行
                    </option>
                  ))}
                </select>
              </label>
            )}
            {action === 'check' && input('验收内容', '例如 ZIP 解压后目录完整')}
            {action === 'resume' && (
              <label className="pc-field">
                下一步
                <textarea
                  rows={2}
                  required
                  maxLength={240}
                  placeholder="例如，已测管理员，下次从只读账号开始"
                  value={fields.primary}
                  onChange={(e) => update({ primary: e.target.value.replace(/[\r\n]+/g, ' ') })}
                />
              </label>
            )}
            {action === 'defaults' && (
              <>
                {input('默认标签', '验收 运维')}
                <small>用空格分隔，例如「验收 运维」或「@验收 @owner(小周)」。</small>
              </>
            )}
            {action === 'view' && (
              <>
                {input('视图名称', '例如 待验收')}
                <div className="td-view-fields">
                  <label className="pc-field">
                    标签
                    <TextInput
                      maxLength={80}
                      value={fields.secondary}
                      placeholder="例如 验收"
                      onChange={(event) => update({ secondary: event.target.value })}
                    />
                  </label>
                  <label className="pc-field">
                    任务状态
                    <select value={fields.option} onChange={(event) => update({ option: event.target.value })}>
                      <option value="">全部状态</option>
                      {todoViewStates.map(([value, text]) => (
                        <option key={value} value={value}>
                          {text}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </>
            )}
            {action === 'reference' && (
              <>
                <div className="pc-field choice-field">
                  <span>引用类型</span>
                  <SegmentedControl
                    label="引用类型"
                    value={fields.option}
                    options={[
                      { value: '共享', label: '文件共享' },
                      { value: '工具', label: '工作台栏目或桌面工具' },
                    ]}
                    onChange={(option) => update({ option, primary: '' })}
                  />
                </div>
                {fields.option === '共享' ? (
                  <>
                    <button type="button" className="text-button" onClick={() => void loadShares()}>
                      选择文件共享
                    </button>
                    {shares &&
                      (shares.length ? (
                        <label className="pc-field">
                          可引用的共享
                          <select
                            value={shares.some((item) => item.name === fields.primary) ? fields.primary : ''}
                            onChange={(event) => update({ primary: event.target.value })}
                          >
                            <option value="">选择共享</option>
                            {shares.map((item) => (
                              <option key={item.id} value={item.name}>
                                {item.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : (
                        <p>暂无可引用的共享。</p>
                      ))}
                    <RelatedLink page="file-shares">查看文件共享</RelatedLink>
                  </>
                ) : (
                  <label className="pc-field">
                    工作台栏目
                    <select
                      value={modules.some((item) => item.name === fields.primary) ? fields.primary : ''}
                      onChange={(event) => update({ primary: event.target.value })}
                    >
                      <option value="">选择栏目</option>
                      {modules.map((item) => (
                        <option key={item.id} value={item.name}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {input('引用名称', fields.option === '共享' ? '例如 发布材料' : '例如 JSON 格式化')}
              </>
            )}
            {action === 'wait' && (
              <label className="pc-field">
                等待对象
                <TextInput
                  maxLength={240}
                  list={peopleList}
                  value={fields.primary}
                  onChange={(e) => update({ primary: e.target.value })}
                />
                <datalist id={peopleList}>
                  {[...new Set(tasks.map(({ task }) => task.waiting?.person).filter(Boolean))].map((person) => (
                    <option key={person} value={person} />
                  ))}
                </datalist>
              </label>
            )}
            {action === 'repeat' && (
              <label className="pc-field">
                重复周期
                <select required value={fields.option} onChange={(event) => update({ option: event.target.value })}>
                  <option value="">选择周期</option>
                  {todoRepeatRules.map((rule) => (
                    <option key={rule} value={rule}>
                      {rule}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {(action === 'wait' || action === 'repeat') && (
              <label className="pc-field">
                {action === 'wait' ? '回访日期' : '本期到期日'}
                <input
                  type="date"
                  aria-invalid={!!error}
                  value={fields.secondary}
                  onChange={(event) => update({ secondary: event.target.value })}
                />
              </label>
            )}
            {action === 'dependency' && (
              <label className="pc-field">
                前置任务
                <select
                  required
                  value={fields.related || ''}
                  onChange={(event) => update({ related: Number(event.target.value) })}
                >
                  <option value="">选择任务</option>
                  {tasks
                    .filter(
                      (item) =>
                        item.task.line !== fields.target &&
                        (!query.trim() ||
                          item.task.line === fields.related ||
                          item.title.toLowerCase().includes(query.trim().toLowerCase()) ||
                          String(item.task.line).includes(query.trim())),
                    )
                    .map(({ task, title }) => (
                      <option key={task.line} value={task.line}>
                        {title} · 第 {task.line} 行
                      </option>
                    ))}
                </select>
              </label>
            )}
            {error && (
              <p className="td-alert" role="alert">
                {error}
              </p>
            )}
          </ModalForm>
        </Modal>
      )}
    </>
  );
}
