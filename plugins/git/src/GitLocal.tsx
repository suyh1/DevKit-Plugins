import { useRef, useState, useEffect } from 'react';
import { useConfirmation } from 'devkit:v1/Confirmation';
import { useGitRead, type GitMutation, type GitState } from './git-api';
import { DiffText } from './GitReview';

export type LocalProps = { id: string; generation: number; busy: boolean; mutate: GitMutation };
type RecordItem = { key: string; commit: string; time: string; description: string };
type Tree = { folder: string; branch: string; locked: boolean; missing: boolean; current: boolean };
type Candidate = { id: string; parent: string; subject: string };
type Reorder = { branch: string; base: string; rows: Candidate[] };

export function ApplyCommit({ id, source, generation, busy, mutate }: LocalProps & { source: string }) {
  const [kind, choose] = useState('');
  const { data, error, loading } = useGitRead<{
    token: string;
    head: string;
    files: string;
    message: string;
    branch: string;
  }>(false, 'apply-commit-plan', { id, kind, source }, !!kind, generation);
  const confirm = useConfirmation();
  const verb = kind === 'revert' ? '反做' : '挑选';
  return (
    <div className="git-local">
      <div className="git-actions">
        <button className="text-button" disabled={busy} onClick={() => choose('cherry-pick')}>
          挑选到当前分支
        </button>
        <button className="text-button" disabled={busy} onClick={() => choose('revert')}>
          新增反做提交
        </button>
        {kind && (
          <button className="text-button" onClick={() => choose('')}>
            取消
          </button>
        )}
      </div>
      {kind &&
        (error ? (
          <p role="alert">{error}</p>
        ) : loading || !data ? (
          <p>正在核对提交…</p>
        ) : (
          <>
            <strong>
              {source.slice(0, 8)} → {data.branch} · {data.head.slice(0, 8)}
            </strong>
            <p>预计提交标题　{data.message}</p>
            <pre>{data.files}</pre>
            <button
              className="secondary-button"
              disabled={busy}
              onClick={async () => {
                if (
                  await confirm({
                    title: verb + '此提交？',
                    context: data.branch,
                    detail:
                      '将在 ' + data.branch + ' 上新增一次提交，保留原历史，不推送。若发生冲突，可继续或中止。',
                    confirm: verb + '提交',
                  })
                ) {
                  if (
                    await mutate(
                      'apply-commit',
                      { kind, source, token: data.token },
                      '已完成' + verb + '，未推送。',
                    )
                  )
                    choose('');
                }
              }}
            >
              {verb}提交
            </button>
          </>
        ))}
    </div>
  );
}
export function OperationBanner({
  state,
  mutate,
  busy,
  review,
  editable,
}: {
  editable: boolean;
  state: GitState;
  mutate: GitMutation;
  busy: boolean;
  review: () => void;
}) {
  const confirm = useConfirmation();
  const task = state.operation;
  if (!task) return null;
  if (!editable || task.kind === 'external') return <p role="status">本机有未完成的 Git 操作，请在主机核对。</p>;
  const name = task.kind === 'revert' ? '反做' : '挑选';
  const conflicts = state.files.filter((f) => f.conflict).length;
  return (
    <section className="git-merge-progress">
      <div>
        <strong>
          正在{name} {task.source.slice(0, 8)} 到 {state.branch}
        </strong>
        <small>{conflicts ? '剩余 ' + conflicts + ' 个冲突文件' : '请核对已暂存的改动。结果为空时可中止。'}</small>
      </div>
      <button className="secondary-button" onClick={review}>
        查看改动
      </button>
      <button
        className="run-button"
        disabled={busy || !!conflicts || !state.files.length}
        onClick={async () => {
          if (
            await confirm({
              title: '继续' + name + '？',
              detail: '将根据当前暂存区完成提交。',
              confirm: '继续' + name,
            })
          )
            await mutate('apply-continue', { index: task.index }, '已完成' + name);
        }}
      >
        继续{name}
      </button>
      <button
        className="text-button"
        disabled={busy}
        onClick={async () => {
          if (
            await confirm({
              title: '中止' + name + '？',
              detail: 'Git 将恢复开始前的状态。如果文件已有其他修改，会停止并保留现有内容。',
              confirm: '中止' + name,
            })
          )
            await mutate('apply-abort', {}, '已中止' + name);
        }}
      >
        中止{name}
      </button>
    </section>
  );
}

function Recovery({ id, generation, busy, mutate }: LocalProps) {
  const [key, select] = useState(''),
    [name, setName] = useState('');
  const { data, error } = useGitRead<RecordItem[]>(false, 'recovery-list', { id }, true, generation);
  const preview = useGitRead<{ token: string; diff: string; commit: string; head: string }>(
    false,
    'recovery-preview',
    { id, key },
    !!key,
    generation,
  );
  const result = preview.data;
  const confirm = useConfirmation(),
    back = useRef<HTMLButtonElement | null>(null),
    last = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (key) back.current?.focus();
    else last.current?.focus();
  }, [key]);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p>正在读取本机记录…</p>;
  return (
    <>
      <p>最近 100 条本机 HEAD 记录。过期记录及未提交的编辑不保证可恢复。</p>
      <div hidden={!!key}>
        <div className="git-rows">
          {!data.length
            ? '没有可用记录'
            : data.map((item, i) => (
                <button
                  className="git-delta-row"
                  key={i}
                  onClick={(e) => {
                    last.current = e.currentTarget;
                    select(item.key);
                    setName('restore/' + item.commit.slice(0, 10));
                  }}
                >
                  <span>
                    {new Date(item.time).toLocaleString()} · {item.description}
                  </span>
                  <small>{item.commit.slice(0, 10)}</small>
                </button>
              ))}
        </div>
      </div>
      {key && (
        <>
          <button className="text-button" ref={back} onClick={() => select('')}>
            返回操作记录
          </button>
          {preview.error ? (
            <p role="alert">{preview.error}</p>
          ) : preview.loading || !result ? (
            <p>正在核对目标…</p>
          ) : (
            <>
              <p>
                当前版本 {result.head.slice(0, 10)} → 恢复目标 {result.commit.slice(0, 10)}
              </p>
              <div className="git-actions">
                <input aria-label="新恢复分支名称" value={name} onChange={(e) => setName(e.target.value)} />
                <button
                  className="secondary-button"
                  disabled={busy || !name.trim()}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: '新建恢复分支？',
                        detail:
                          '新分支 ' +
                          name +
                          ' 将指向 ' +
                          result.commit.slice(0, 10) +
                          '。不会切换分支、覆盖工作区或推送。',
                        confirm: '新建恢复分支',
                      })
                    ) {
                      if (await mutate('recovery-branch', { key, token: result.token, name }, '已新建恢复分支'))
                        select('');
                    }
                  }}
                >
                  新建恢复分支
                </button>
              </div>
              <DiffText text={result.diff || '与当前版本的文件内容相同。'} />
            </>
          )}
        </>
      )}
    </>
  );
}
function Worktrees({ id, generation }: { id: string; generation: number }) {
  const { data, error } = useGitRead<Tree[]>(false, 'worktrees', { id }, true, generation);
  return (
    <>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p>读取工作树…</p>
      ) : (
        <>
          <p>工作树共享仓库引用。此处只列出占用状态，可通过“登记仓库”加入已有目录。</p>
          <div className="git-rows">
            {data.map((tree) => (
              <p key={tree.folder}>
                <b>{tree.branch}</b> · {tree.current ? '当前工作树' : '已占用'} {tree.locked ? ' · 已锁定' : ''}
                {tree.missing ? ' · 目录可能缺失' : ''}
                <br />
                {tree.folder}
              </p>
            ))}
          </div>
        </>
      )}
    </>
  );
}
function Rearrange({ plan }: { plan: Reorder }) {
  const [rows, update] = useState(plan.rows),
    [merged, set] = useState<string[]>([]);
  function move(i: number, delta: number) {
    const next = [...rows];
    [next[i], next[i + delta]] = [next[i + delta], next[i]];
    update(next);
    set(merged.filter((x) => x !== next[0].id));
  }
  return (
    <>
      <p>
        {plan.branch} · 从 {plan.base.slice(0, 8)} 开始 · 预计 {rows.length - merged.length} 次提交
      </p>
      <small>聚焦任一行后按 Alt + ↑ 或 Alt + ↓ 调整顺序。合并以预演中的新顺序为准。</small>
      <details>
        <summary>查看原顺序</summary>
        {plan.rows.map((x) => (
          <p key={x.id}>
            {x.id.slice(0, 8)} · {x.subject}
          </p>
        ))}
      </details>
      <div className="git-rows">
        {rows.map((r, i) => (
          <div
            className="git-reorder"
            key={r.id}
            role="group"
            tabIndex={0}
            aria-label={`第 ${i + 1} 条，${r.subject}`}
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
            onKeyDown={(event) => {
              if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
              const delta = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
              if (!delta) return;
              event.preventDefault();
              if (i + delta >= 0 && i + delta < rows.length) move(i, delta);
            }}
          >
            <span>
              {i + 1}. {r.id.slice(0, 8)} · {r.subject}
            </span>
            <div className="git-actions">
              <button className="text-button" disabled={!i} onClick={() => move(i, -1)}>
                上移
              </button>
              <button className="text-button" disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
                下移
              </button>
              <label>
                <input
                  type="checkbox"
                  disabled={!i}
                  checked={merged.includes(r.id)}
                  onChange={(e) => set(e.target.checked ? [...merged, r.id] : merged.filter((x) => x !== r.id))}
                />
                并入前一条
              </label>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
function RebasePreview({ id, generation }: { id: string; generation: number }) {
  const [count, choose] = useState(3);
  const { data, error, loading } = useGitRead<Reorder>(false, 'rebase-plan', { id, count }, true, generation);
  return (
    <>
      <label>
        待整理提交数　
        <select value={count} onChange={(e) => choose(Number(e.target.value))}>
          {Array.from({ length: 19 }, (_, i) => (
            <option key={i}>{i + 2}</option>
          ))}
        </select>
      </label>
      <p>仅预演，不改写历史。本机跟踪引用无法证明从未发布，实际重放也可能遇到冲突。</p>
      {error ? (
        <p role="alert">{error}</p>
      ) : loading || !data ? (
        <p>正在核对提交范围…</p>
      ) : (
        <Rearrange key={data.rows.at(-1)?.id + '-' + count} plan={data} />
      )}
    </>
  );
}
export function LocalTools(props: LocalProps) {
  const [tool, choose] = useState('');
  return (
    <section className="git-local">
      <div className="git-actions">
        {Object.entries({ recovery: '本机恢复', trees: '关联工作树', plan: '变基预演' }).map(([k, label]) => (
          <button
            key={k}
            className="text-button"
            aria-expanded={tool === k}
            onClick={() => choose(tool === k ? '' : k)}
          >
            {label}
          </button>
        ))}
      </div>
      {tool === 'recovery' && <Recovery {...props} />}
      {tool === 'trees' && <Worktrees {...props} />}
      {tool === 'plan' && <RebasePreview {...props} />}
    </section>
  );
}
