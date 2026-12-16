import SegmentedControl from 'devkit:v1/SegmentedControl';
import Worktrees from './GitWorktrees';
import { useRef, useState, useEffect } from 'react';
import { useConfirmation } from 'devkit:v1/Confirmation';
import { useGitRead, type GitMutation, type GitState } from './git-api';
import { DiffText } from './GitReview';

export type LocalProps = { id: string; generation: number; busy: boolean; mutate: GitMutation };
type RecordItem = { reference: string; key: string; commit: string; time: string; description: string };
type Candidate = { id: string; parent: string; subject: string };
type Reorder = {
  branch: string;
  head: string;
  base: string;
  rows: Candidate[];
  token?: string;
  blocked?: string;
};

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
                      '将在 ' +
                      data.branch +
                      ' 上新增一次提交，保留原历史，不推送。若发生冲突，可继续或中止。',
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
  if (!editable || task.kind === 'external')
    return <p role="status">本机有未完成的 Git 操作，请在主机核对。</p>;
  if (task.kind === 'rebase') {
    const stopLabel = task.closeOnly ? '结束变基记录' : '中止变基';
    const resume = async (stop: boolean) => {
      const verb = stop ? stopLabel : '继续变基';
      if (
        await confirm({
          title: verb + '？',
          context: task.branch,
          confirm: verb,
          detail: task.closeOnly
            ? '再次核对原分支、提交和本机文件后，仅结束本次记录。保留恢复引用，不更改仓库。'
            : stop
            ? '中止本次重放并核对原分支。遇到额外修改将停止，不覆盖文件。'
            : '将按已确认顺序继续重放。请先核对冲突处理结果和暂存区。',
        })
      )
        await mutate(stop ? 'rebase-abort' : 'rebase-continue', { index: task.index }, verb + '完成');
    };
    return (
      <section className="git-merge-progress git-replay-progress">
        <div>
          <strong>
            {task.closeOnly ? '待核对原分支' : '正在整理'} {task.branch} · 第 {task.step} / {task.total} 条
          </strong>
          <small>
            {task.closeOnly ? '上次中断在' : '当前版本是 ' + task.branch + ' 已重放的结果。合入版本是'}{' '}
            {task.source.slice(0, 10)} · {task.subject}。
          </small>
          <small role="status">{task.reason}</small>
        </div>
        <button className="secondary-button" onClick={review}>
          查看改动
        </button>
        <button
          className="run-button"
          disabled={busy || !task.canContinue}
          onClick={() => void resume(false)}
        >
          继续变基
        </button>
        <button className="text-button" disabled={busy || !task.canAbort} onClick={() => void resume(true)}>
          {stopLabel}
        </button>
      </section>
    );
  }
  const name = task.kind === 'revert' ? '反做' : '挑选';
  const conflicts = state.files.filter((f) => f.conflict).length;
  return (
    <section className="git-merge-progress">
      <div>
        <strong>
          正在{name} {task.source.slice(0, 8)} 到 {state.branch}
        </strong>
        <small>
          {conflicts ? '剩余 ' + conflicts + ' 个冲突文件' : '请核对已暂存的改动。结果为空时可中止。'}
        </small>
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

function Recovery({ id, generation, busy, mutate, initialScope }: LocalProps & { initialScope?: 'branches' }) {
  const [key, select] = useState(''),
    [name, setName] = useState('');
  const [recordScope, setRecordScope] = useState<string>(initialScope ?? 'head');
  const { data, error } = useGitRead<RecordItem[]>(false, 'recovery-list', { id, recordScope }, true, generation);
  const preview = useGitRead<{ token: string; diff: string; commit: string; head: string }>(
    false,
    'recovery-preview',
    { id, key, recordScope },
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
  return (
    <>
      <div hidden={!!key}>
        <SegmentedControl
          label="操作记录范围"
          value={recordScope}
          onChange={setRecordScope}
          options={[
            { value: 'head', label: '当前工作树' },
            { value: 'branches', label: '本地分支' },
          ]}
        />
        <p>
          这里列出{recordScope === 'head' ? '当前工作树' : '本地分支'}最近 100 条记录。
          无法据此确定操作者，也无法保证找回已过期的记录或未提交的编辑。
        </p>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p>正在读取本机记录…</p>
        ) : (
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
                      {new Date(item.time).toLocaleString()} · {item.reference} · {item.description}
                    </span>
                    <small>{item.commit.slice(0, 10)}</small>
                  </button>
                ))}
          </div>
        )}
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
                      if (
                        await mutate('recovery-branch', { key, recordScope, token: result.token, name }, '已新建恢复分支')
                      )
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
function Rearrange({ plan, busy, mutate }: { plan: Reorder } & LocalProps) {
  const confirm = useConfirmation();
  const [ack, acknowledge] = useState(false);
  const [rows, update] = useState(plan.rows),
    [merged, set] = useState<string[]>([]);
  function move(i: number, delta: number) {
    acknowledge(false);
    const next = [...rows];
    [next[i], next[i + delta]] = [next[i + delta], next[i]];
    update(next);
    set(merged.filter((x) => x !== next[0].id));
    requestAnimationFrame(() =>
      document.activeElement?.closest('.git-reorder')?.scrollIntoView?.({ block: 'nearest' }),
    );
  }
  const changed = !!merged.length || rows.some((row, i) => row.id !== plan.rows[i].id);
  const allowed = !busy && !plan.blocked && !!plan.token && changed && ack;
  async function execute() {
    if (!allowed) return;
    if (
      !(await confirm({
        title: '在本机重写这段提交历史？',
        context: plan.branch,
        confirm: '执行变基',
        detail:
          '从 ' +
          plan.base.slice(0, 12) +
          ' 到 ' +
          plan.head.slice(0, 12) +
          '，由 ' +
          rows.length +
          ' 条整理为 ' +
          (rows.length - merged.length) +
          ' 条。将先保存可恢复的原尖端。重放可能产生冲突，不会推送。',
      }))
    )
      return;
    acknowledge(false);
    await mutate(
      'rebase-execute',
      {
        token: plan.token,
        count: rows.length,
        order: rows.map((row) => row.id),
        merged,
        privateConfirmed: true,
      },
      '已执行变基，请核对分支状态',
    );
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
                  onChange={(e) => {
                    acknowledge(false);
                    set(e.target.checked ? [...merged, r.id] : merged.filter((x) => x !== r.id));
                  }}
                />
                并入前一条
              </label>
            </div>
          </div>
        ))}
      </div>
      {plan.blocked || !plan.token || !plan.head ? (
        <p role="status">仅预演。{plan.blocked || '本机尚未完成写入能力验证。'}</p>
      ) : (
        <section className="git-replay-guard">
          <p>
            受影响分支　{plan.branch}　原尖端 <code>{plan.head}</code>　基准 <code>{plan.base}</code>
          </p>
          <small>
            开始前将保留恢复引用。提交标识会变化。并入的内容沿用前一条说明，顺序变化可能引发冲突。执行后可在「本机恢复」中核对撤销条件。
          </small>
          <label>
            <input
              type="checkbox"
              checked={ack}
              disabled={busy || !changed}
              onChange={(e) => acknowledge(e.target.checked)}
            />
            我已核对顺序，确认这些提交从未发布或与他人共享。
          </label>
          <div className="git-actions">
            <button className="run-button" disabled={!allowed} onClick={() => void execute()}>
              执行变基
            </button>
            {!changed && <small>先调整提交次序或并入前一条。</small>}
          </div>
        </section>
      )}
    </>
  );
}
function RebasePreview(props: LocalProps) {
  const { id, generation } = props;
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
      <p>调整顺序只会更新预演，不会修改历史。无法确认提交从未共享时，请勿执行。</p>
      {error ? (
        <p role="alert">{error}</p>
      ) : loading || !data ? (
        <p>正在核对提交范围…</p>
      ) : (
        <Rearrange key={data.rows.at(-1)?.id + '-' + count} plan={data} {...props} />
      )}
    </>
  );
}
function UndoReplay({ id, generation, busy, mutate }: LocalProps) {
  const [show, set] = useState(false);
  const confirm = useConfirmation();
  const [ack, check] = useState(false);
  const { data, error, loading } = useGitRead<{
    branch: string;
    head: string;
    original: string;
    token: string;
    blocked?: string;
  }>(false, 'rebase-undo-plan', { id }, show, generation);
  return (
    <div>
      <button
        className="text-button"
        disabled={busy}
        aria-expanded={show}
        onClick={() => {
          set(!show);
          check(false);
        }}
      >
        {show ? '收起撤销预览' : '预览撤销上次变基'}
      </button>
      {show &&
        (error ? (
          <p role="alert">{error}</p>
        ) : loading || !data ? (
          <p>核对恢复引用…</p>
        ) : (
          <section className="git-replay-guard">
            <b>
              {data.branch}　当前版本 {data.head} → 恢复至 {data.original}
            </b>
            {data.blocked ? (
              <p role="status">{data.blocked}</p>
            ) : (
              <>
                <label>
                  <input type="checkbox" checked={ack} onChange={(e) => check(e.target.checked)} />
                  变基后的提交从未共享，我已核对恢复范围。
                </label>
                <button
                  className="secondary-button"
                  disabled={busy || !data.token || !ack}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: '撤销上次变基？',
                        context: data.branch,
                        confirm: '撤销变基',
                        detail:
                          '当前分支将移回 ' +
                          data.original +
                          '。仅在没有其他修改且恢复记录仍有效时执行。不会推送。',
                      })
                    ) {
                      check(false);
                      if (
                        await mutate(
                          'rebase-undo',
                          { token: data.token, privateConfirmed: true },
                          '已撤销变基',
                        )
                      )
                        set(false);
                    }
                  }}
                >
                  撤销变基
                </button>
              </>
            )}
          </section>
        ))}
    </div>
  );
}

export function LocalTools(props: LocalProps & { state: GitState; initial?: string; initialScope?: 'branches' }) {
  const [tool, choose] = useState(props.initial || '');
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
      {tool === 'recovery' && (
        <>
          <UndoReplay {...props} key={props.generation} />
          <Recovery {...props} />
        </>
      )}
      {tool === 'trees' && <Worktrees {...props} />}
      {tool === 'plan' && <RebasePreview {...props} />}
    </section>
  );
}
