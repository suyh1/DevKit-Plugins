import { useActionFocus } from '../../../tool-ui/useActionFocus';
import { pathSuffix } from 'devkit:v1/PathSummary';
import { useRef, useState } from 'react';
import { useConfirmation } from 'devkit:v1/Confirmation';
import { gitRequest, useGitRead, type GitState } from './git-api';
import type { LocalProps } from './GitLocal';
import { GitHostDirectory } from './GitHostControls';

type Tree = { folder: string; branch: string; locked: boolean; missing: boolean; current: boolean };
type Plan = {
  target: string;
  branch: string;
  createBranch: boolean;
  tip: string;
  token: string;
  enabled: boolean;
};

export default function Worktrees({ portal, id, generation, busy, mutate, state }: LocalProps & { state: GitState }) {
  const { data, error, loading } = useGitRead<Tree[]>(portal, 'worktrees', { id }, true, generation);
  const [picking, setPicking] = useState(false);
  const confirm = useConfirmation();
  const [createBranch, create] = useState(false);
  const [name, setName] = useState(''),
    [branch, setBranch] = useState('');
  const [plan, setPlan] = useState<Plan>(),
    [retry, setRetry] = useState(false);
  const [failure, report] = useState(''),
    [choosing, setChoosing] = useState(false);
  const [created, show] = useState('');
  const locked = loading || busy || choosing;
  const folder = useRef<HTMLInputElement>(null);
  const returnToPicker = useActionFocus(locked);
  const available = state.references.filter((r) => r.kind === 'heads' && !data?.some((t) => t.branch === r.name));
  async function preview(parent?: string) {
    if (!name.trim() || !branch || locked) return;
    if (portal && !parent) return setPicking(true);
    returnToPicker(folder.current);
    setChoosing(true);
    report('');
    show('');
    try {
      const result = await gitRequest<Plan | null>(portal, 'worktree-plan', {
        id,
        ...(portal && { parent }),
        branch,
        name,
        createBranch,
      });
      if (result) setPlan(result);
    } catch (e) {
      report((e as Error).message);
    } finally {
      setChoosing(false);
    }
  }
  async function apply() {
    if (!plan?.enabled || locked) return;
    const title = retry ? '补登记工作树' : '创建并登记工作树';
    if (
      !(await confirm({
        title: title + '？',
        context: plan.branch,
        confirm: title,
        detail:
          plan.target +
          '\n' +
          (retry
            ? '仅新增登记，不重建此目录。'
            : (plan.createBranch ? '新建分支，来源 ' : '检出分支，来源 ') +
              plan.tip.slice(0, 12) +
              '。\n新工作树默认不共享。与原工作树共用引用和贮藏。\n移除登记会保留磁盘文件。'),
      }))
    )
      return;
    report('');
    const done = await mutate(
      retry ? 'worktree-register' : 'worktree-create',
      { token: plan.token },
      '工作树已登记',
      (message) => {
        report(message);
        setRetry(message.includes('登记失败'));
      },
    );
    if (done) {
      show(plan.target);
      setPlan(undefined);
      setRetry(false);
      setBranch('');
      setName('');
    }
  }
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p>读取工作树…</p>;
  return (
    <section className="git-trees">
      {picking && <GitHostDirectory purpose="新工作树的父目录" close={() => setPicking(false)} select={(path) => void preview(path)} />}
      <p>同一仓库的工作树共享引用和贮藏，文件、暂存区和提交草稿各自独立。新登记的目录默认不共享。</p>
      {created && <p role="status">已登记 {created}。可在顶部切换仓库。</p>}
      {!plan ? (
        <>
          <div className="git-tree-form">
            <label>
              分支来源
              <select
                disabled={locked}
                value={createBranch ? 'new' : 'existing'}
                onChange={(e) => {
                  create(e.target.value === 'new');
                  setBranch('');
                  report('');
                }}
              >
                <option value="existing">检出现有分支</option>
                <option value="new">从当前提交新建分支</option>
              </select>
            </label>
            <label>
              {createBranch ? '新分支名称' : '未占用的本地分支'}
              {createBranch ? (
                <input disabled={locked} value={branch} onChange={(e) => setBranch(e.target.value)} placeholder="fix/order" />
              ) : (
                <select title={branch} disabled={locked} value={branch} onChange={(e) => setBranch(e.target.value)}>
                  <option value="">{available.length ? '选择分支' : '无可用分支，可新建'}</option>
                  {available.map((r) => (
                    <option key={r.name} value={r.name} title={r.name}>
                      {r.name.length > 16 ? r.name.slice(0, 7) + '…' + r.name.slice(-7) : r.name}
                    </option>
                  ))}
                </select>
              )}
            </label>
            <label>
              新文件夹名称
              <input
                ref={folder}
                disabled={locked}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="订单修复"
                maxLength={100}
              />
            </label>
            <button className="secondary-button" disabled={locked || !branch || !name.trim()} onClick={() => void preview()}>
              选择父目录并预览
            </button>
          </div>
          <small>请选择仓库以外的本机私人目录。预览有效期为 10 分钟。</small>
          {branch.length > 16 && (
            <details>
              <summary>查看完整分支名</summary>
              <code>{branch}</code>
            </details>
          )}
        </>
      ) : (
        <div className="git-tree-preview">
          <strong>
            {plan.createBranch ? '新建分支' : '检出分支'}　{plan.branch} · {plan.tip.slice(0, 12)}
          </strong>
          <p>
            {retry ? '已创建目录' : '新工作树目录'}　<code>{plan.target}</code>
          </p>
          {!plan.enabled && <p role="status">本平台尚未完成工作树写入验证，目前仅可预览。</p>}
          <div className="git-actions">
            <button
              className="text-button"
              disabled={locked}
              onClick={() => {
                setPlan(undefined);
                setRetry(false);
                report('');
              }}
            >
              {retry ? '返回清单' : '取消预览'}
            </button>
            {plan.enabled && (
              <button className="run-button" disabled={locked} onClick={() => void apply()}>
                {retry ? '补登记工作树' : '创建并登记工作树'}
              </button>
            )}
          </div>
        </div>
      )}
      {failure && <p role="alert">{failure}</p>}
      <div className="git-rows" tabIndex={0} aria-label="关联工作树列表">
        {data.map((tree) => (
          <div key={tree.folder}>
            <b>{tree.branch}</b> · {tree.current ? '当前工作树' : '已占用'} {tree.locked ? ' · 已锁定' : ''}
            {tree.missing ? ' · 目录可能缺失' : ''}
            <br />
            <code title={tree.folder}>{pathSuffix(tree.folder)}</code>
            {pathSuffix(tree.folder) !== tree.folder && (
              <details>
                <summary>完整目录</summary>
                <code>{tree.folder}</code>
              </details>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
