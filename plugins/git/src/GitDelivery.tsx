import { useState } from 'react';
import { Modal } from 'devkit:v1/forms';
import { ArrowUpFromLine, GitCommitHorizontal } from 'lucide-react';
import { useGitRead, type GitState, type GitMutation } from './git-api';
type Plan = {
  token: string;
  remote: string;
  target: string;
  first: boolean;
  total: number;
  incoming: number;
  commits: string[];
};

export default function GitDelivery({
  state,
  id,
  portal,
  busy,
  generation,
  mutate,
  open,
  setOpen,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  state: GitState;
  id: string;
  portal: boolean;
  busy: boolean;
  generation: number;
  mutate: GitMutation;
}) {
  const [choice, setChoice] = useState('');
  const upstream = state.remotes.filter((r) => state.upstream.startsWith(r + '/')).sort((a, b) => b.length - a.length)[0];
  const remote = upstream || (state.remotes.includes(choice) ? choice : state.remotes[0]) || '';
  const ready = !!remote && !!state.head && state.branch !== '(detached)' && !state.mergeHead;
  const { data: plan, loading, error } = useGitRead<Plan>(portal, 'push-plan', { id, remote }, open && ready, generation);
  const title = state.upstream ? '推送提交' : '首次发布分支';
  return (
    <section className="git-delivery">
      <div className="git-delivery-bar">
        <button
          className="git-push"
          title={remote ? state.branch + ' → ' + (state.upstream || remote + '/' + state.branch) : '请在主机配置远端'}
          aria-haspopup="dialog"
          disabled={busy || !ready}
          onClick={() => setOpen(!open)}
        >
          <ArrowUpFromLine size={15} />
          {state.upstream && state.tracked !== false ? '推送 ' + state.ahead + ' 个提交' : title}
        </button>
      </div>
      {open && ready && (
        <Modal
          title={upstream ? '推送预览' : '首次发布分支'}
          description="核对目标引用和待发送的提交。"
          closeLabel="关闭推送预览"
          close={() => setOpen(false)}
          busy={busy}
          className="git-push-dialog"
        >
          <div className="git-push-preview">
            <div>
              本地分支　<code>{state.branch}</code>
            </div>
            <label>
              目标远端
              <select disabled={!!upstream || busy} value={remote} onChange={(e) => setChoice(e.target.value)}>
                {state.remotes.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            {error ? (
              <p role="alert">{error}</p>
            ) : !plan ? (
              <p role="status">正在核对待推送提交…</p>
            ) : (
              <>
                <div>
                  <h3>
                    {plan.first ? '↓ 新上游' : '↓ 目标引用'}{' '}
                    <code>
                      {plan.remote}/{plan.target}
                    </code>
                  </h3>
                  <small>
                    本地跟踪记录 · 待发送 {plan.total} 个提交 · 远端领先 {plan.incoming}
                  </small>
                </div>
                {plan.commits.length > 0 && (
                  <ul>
                    {plan.commits.map((c) => (
                      <li key={c}>
                        <GitCommitHorizontal size={14} />
                        {c}
                      </li>
                    ))}
                  </ul>
                )}
                {plan.incoming > 0 && <p role="status">远端有 {plan.incoming} 个本地未包含的提交，请先整合。</p>}
                <button
                  className="run-button"
                  disabled={busy || loading || plan.incoming > 0 || (!plan.total && !plan.first)}
                  onClick={async () => {
                    if (await mutate('push', { remote, token: plan.token }, plan.first ? '分支已推送并设置上游' : '推送完成'))
                      setOpen(false);
                  }}
                >
                  <ArrowUpFromLine size={15} />
                  {plan.first ? '推送并设置上游' : plan.total ? '确认推送 ' + plan.total + ' 个提交' : '已与上游同步'}
                </button>
              </>
            )}
          </div>
        </Modal>
      )}
    </section>
  );
}
