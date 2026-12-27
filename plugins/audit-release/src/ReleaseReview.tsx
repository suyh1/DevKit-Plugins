import { useLayoutEffect, useRef, useState } from 'react';
import { actionNames as operations, type ReviewAction as Action, reviewActions, releaseReady } from './release-board';
import { Modal, ModalCancel } from 'devkit:v1/forms';
import { MotionButton } from 'devkit:v1/Motion';
import { opsRequest } from 'devkit:v1/operations';

type Person = { id: string; name: string };
export type Member = Person & { generation: number; active: boolean; submit: boolean; review: boolean };
export type ReviewAccess = { desktop: boolean; readOnly: boolean; named: boolean; submit: boolean; review: boolean };
type Fields = {
  title: string;
  version: string;
  project: string;
  gitRef: string;
  rollbackPlan: string;
  notes: string;
  checklist: { id: string; label: string; module: string; done: boolean }[];
};
type Receipt = { at: string; actor: Person; comment: string };
type Round = {
  revision: number;
  digest: string;
  snapshot: Fields;
  submitter: Person;
  submittedAt: string;
  decision?: { reviewer: Person; at: string; result: 'approve' | 'reject'; comment: string };
  release?: Receipt;
  rollback?: Receipt;
};
export type ReleaseTicket = Fields & {
  id: string;
  revision?: number;
  sequence?: number;
  history?: Round[];
  legacy?: boolean;
  status: 'draft' | 'ready' | 'pending' | 'approved' | 'returned' | 'released' | 'rolled-back';
  updatedAt: string;
  updatedBy?: string;
};

const labels = {
  title: '标题',
  version: '版本',
  project: '项目',
  gitRef: 'Git 引用',
  rollbackPlan: '回滚预案',
  notes: '变更备注',
  checklist: '核查清单',
};
const localTime = (date: string) => new Date(date).toLocaleString('zh-CN', { hour12: false });
type Input = { name: string; password: string; comment: string };

function describe(fields: Fields, key: keyof Fields) {
  return key === 'checklist'
    ? fields.checklist
        .map(
          (row, i) =>
            i + 1 + '. ' + (row.done ? '已核查' : '未核查') + ' · ' + row.label + (row.module ? ' · ' + row.module : ''),
        )
        .join('\n')
    : fields[key];
}

function Compare({ before, after }: { before?: Fields; after: Fields }) {
  const keys = (Object.keys(labels) as (keyof Fields)[]).filter((k) => !before || describe(before, k) !== describe(after, k));
  return keys.length ? (
    <div className="ar-comparison">
      {keys.map((k) => (
        <div className="ar-delta" key={k}>
          <strong>{labels[k]}</strong>
          {before && (
            <div>
              <small>上次提交</small>
              <p>{describe(before, k) || '未填写'}</p>
            </div>
          )}
          <div>
            <small>本次提交</small>
            <p>{describe(after, k) || '未填写'}</p>
          </div>
        </div>
      ))}
    </div>
  ) : (
    <p>与上次提交的内容一致。</p>
  );
}

function RoundDetails({ round }: { round: Round }) {
  const { decision, release, rollback } = round;
  return (
    <div className="ar-round">
      <span>
        {round.submitter.name} 提交 · {localTime(round.submittedAt)}
      </span>
      {decision && (
        <div>
          <strong>
            {decision.reviewer.name} {decision.result === 'approve' ? '核准' : '退回'} · {localTime(decision.at)}
          </strong>
          {decision.comment && <p>{decision.comment}</p>}
        </div>
      )}
      {release && (
        <span>
          {release.actor.name} 登记发布 · {localTime(release.at)} {release.comment}
        </span>
      )}
      {rollback && (
        <span>
          {rollback.actor.name} 登记回退 · {localTime(rollback.at)} {rollback.comment}
        </span>
      )}
      <details>
        <summary>复核凭据与受审快照</summary>
        <small>提交人标识 {round.submitter.id}</small>
        {decision && <small>复核人标识 {decision.reviewer.id}</small>}
        <small>SHA-256 {round.digest}</small>
        <Compare after={round.snapshot} />
      </details>
    </div>
  );
}

export function ReviewPanel({
  ticket,
  access,
  busy,
  send,
}: {
  ticket: ReleaseTicket;
  access?: ReviewAccess;
  busy: boolean;
  send: (action: Action, ticket: ReleaseTicket, input: Input) => Promise<void>;
}) {
  const [open, setOpen] = useState<Action | null>(null);
  const [historyOpen, showHistory] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [comment, setComment] = useState('');
  const password = useRef<HTMLInputElement>(null);
  const reason = useRef<HTMLTextAreaElement>(null);
  const member = useRef<HTMLInputElement>(null);
  const retry = useRef(false);
  useLayoutEffect(() => {
    if (!busy && error && retry.current) {
      retry.current = false;
      password.current?.focus();
    }
  }, [busy, error]);
  const rounds = ticket.history ?? [];
  const last = rounds.at(-1);
  if (ticket.legacy) return <div className="ops-banner-note">旧版历史记录 · 原状态为手工标记，无独立核准。只能查看和导出。</div>;
  const allowed = reviewActions(ticket, access);
  const incomplete = allowed.includes('submit') && !releaseReady(ticket);
  const deciding = open === 'approve' || open === 'reject';
  const stale = ticket.status === 'draft' && last;
  const process = async () => {
    if (busy || !open || !password.current) return;
    if (open === 'reject' && !comment.trim()) {
      setError('请填写退回原因。');
      reason.current?.focus();
      return;
    }
    if (!name.trim()) {
      setError('请填写成员姓名。');
      member.current?.focus();
      return;
    }
    const secret = password.current.value;
    if (!secret) {
      setError('请填写个人口令。');
      password.current.focus();
      return;
    }
    password.current.value = '';
    setError('');
    try {
      await send(open, ticket, { name, password: secret, comment });
      setOpen(null);
    } catch (e) {
      setError((e as Error).message);
      retry.current = true;
    }
  };
  return (
    <section className="ar-review" aria-label="发布单复核">
      {access && !access.named && <small>共用访客无法参与复核。请使用具名访客登录并验证个人口令。</small>}
      {last && !stale && <RoundDetails round={last} />}
      {last && ticket.status === 'pending' && (
        <details open>
          <summary>{rounds.length > 1 ? '与上次提交的差异' : '首次提交的内容'}</summary>
          <Compare before={rounds.at(-2)?.snapshot} after={last.snapshot} />
        </details>
      )}
      {rounds.length > 0 && (
        <details onToggle={(event) => showHistory(event.currentTarget.open)}>
          <summary>复核历史（{rounds.length}）</summary>
          <div className="ar-round-history">
            {historyOpen &&
              rounds
                .map((round, i) => (
                  <details key={i}>
                    <summary>
                      第 {i + 1} 次提交 · 修订 {round.revision} ·{' '}
                      {round.decision ? (round.decision.result === 'approve' ? '已核准' : '已退回') : '未核准'}
                    </summary>
                    <RoundDetails round={round} />
                  </details>
                ))
                .reverse()}
          </div>
        </details>
      )}
      {(allowed.length > 0 || stale) && (
        <div className="ops-toolbar">
          <div>
            <strong>
              修订 {ticket.revision || 1}
              {stale && ' · 内容已修改，须重新提交复核'}
            </strong>
            {incomplete && <small>提交前请填写版本、关联项目和回滚预案。</small>}
          </div>
          <div className="ops-row-actions">
            {allowed.map((action) => (
              <button
                key={action}
                className={action === 'reject' || action === 'rollback' ? 'secondary-button' : 'run-button'}
                disabled={busy || incomplete}
                onClick={() => {
                  setError('');
                  setName('');
                  setComment('');
                  setOpen(action);
                }}
              >
                {action === 'submit' && rounds.length ? '重新提交复核' : operations[action]}
              </button>
            ))}
          </div>
        </div>
      )}
      {open && allowed.includes(open) && (
        <Modal
          title={operations[open]}
          closeLabel="取消操作"
          busy={busy}
          close={() => setOpen(null)}
          feedback={error}
          footer={
            <footer>
              <ModalCancel />
              <MotionButton className="run-button" busy={busy} onClick={() => void process()}>
                确认{operations[open]}
              </MotionButton>
            </footer>
          }
        >
          <div className="ar-review">
            <strong>{ticket.title}</strong>
            <span>
              {ticket.project} · {ticket.version} · 修订 {ticket.revision}
            </span>
            {open === 'submit' ? (
              <p>提交后由其他成员复核。修改内容将使本轮核准失效。</p>
            ) : deciding ? (
              <p>提交人　{last?.submitter.name} · 请核对提交快照。提交人不能自审。</p>
            ) : (
              <p>提交人　{last?.submitter.name} · 仅限本人登记已发生的结果。此操作不会执行外部部署或回退。</p>
            )}
            {!access?.desktop && <small>请仅通过受信任的加密连接提交个人口令。</small>}
            <div className="ops-form-grid">
              <label className="ops-field">
                {deciding ? '复核人姓名' : open === 'submit' ? '提交人姓名' : '登记人姓名'}
                <input ref={member} autoComplete="off" maxLength={48} value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label className="ops-field">
                个人口令
                <input type="password" autoComplete="off" maxLength={128} ref={password} />
              </label>
            </div>
            {open !== 'submit' && (
              <label className="ops-field">
                {open === 'reject' ? '退回原因（必填）' : deciding ? '复核意见（选填）' : '结果说明（选填）'}
                <textarea
                  rows={3}
                  ref={reason}
                  required={open === 'reject'}
                  maxLength={1000}
                  value={comment}
                  onChange={(e) => {
                    setComment(e.target.value);
                    if (open === 'reject' && error === '请填写退回原因。') setError('');
                  }}
                />
              </label>
            )}
          </div>
        </Modal>
      )}
    </section>
  );
}

type Management = { members: Member[]; member: Person; issued?: string };
export function MembersDialog({
  members,
  update,
  close,
}: {
  members: Member[];
  update: (members: Member[]) => void;
  close: () => void;
}) {
  const [current, select] = useState<Member | null>(null);
  const [name, rename] = useState('');
  const [submit, setSubmit] = useState(true);
  const [review, setReview] = useState(false);
  const [issued, setIssued] = useState<Management | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState('');
  const choose = (person: Member | null) => {
    select(person);
    rename(person?.name ?? '');
    setSubmit(person?.submit ?? true);
    setReview(person?.review ?? false);
    setConfirm('');
    setError('');
  };
  const save = async (operation: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await opsRequest<Management>('audit-release', 'manage-member', {
        operation,
        name,
        id: current?.id,
        generation: current?.generation,
        submit,
        review,
      });
      update(result.members);
      choose(result.members.find((member) => member.id === result.member.id) ?? null);
      setIssued(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const operation = confirm === 'reset' ? '重置口令' : confirm === 'disable' ? '停用成员' : '重新启用并签发口令';
  const changed = current && (current.submit !== submit || current.review !== review);
  const forget = () => setIssued(null);
  return (
    <Modal
      key={issued?.issued ? 'issued' : 'manage'}
      title={issued?.issued ? '个人口令已签发' : '管理复核成员'}
      close={issued?.issued ? forget : close}
      closeLabel={issued?.issued ? '返回成员管理' : '关闭成员管理'}
      busy={busy}
      feedback={error}
      footer={
        <footer>
          {issued?.issued ? (
            <button className="run-button" onClick={forget}>
              已保存口令，返回管理
            </button>
          ) : confirm ? (
            <>
              <button
                className="secondary-button"
                disabled={busy}
                onClick={() => {
                  setConfirm('');
                  setError('');
                }}
              >
                取消操作
              </button>
              <MotionButton className="run-button" busy={busy} onClick={() => void save(confirm)}>
                确认{operation}
              </MotionButton>
            </>
          ) : (
            <>
              <ModalCancel>关闭</ModalCancel>
              <MotionButton className="run-button" busy={busy} onClick={() => void save(current ? 'permissions' : 'create')}>
                {current ? '保存授权' : '签发个人口令'}
              </MotionButton>
            </>
          )}
        </footer>
      }
    >
      <div className="ar-review ar-member">
        {issued?.issued ? (
          <section role="status" className="ar-credential">
            <strong>{issued.member.name} 的个人口令</strong>
            <p>仅此一次显示，请通过安全渠道单独交给本人。请勿共用或粘贴到发布单。</p>
            <input
              aria-label="签发的个人口令"
              autoComplete="off"
              readOnly
              value={issued.issued}
              onFocus={(e) => e.target.select()}
            />
          </section>
        ) : (
          <>
            {issued && (
              <small role="status">
                {issued.member.name} · {current?.active ? '已更新授权' : '已停用'}
              </small>
            )}
            <label className="ops-field">
              选择成员
              <select
                value={current?.id || ''}
                disabled={busy || !!confirm}
                onChange={(e) => {
                  choose(members.find((m) => m.id === e.target.value) ?? null);
                  forget();
                }}
              >
                <option value="">新增成员</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} · {m.active ? [m.submit && '提交', m.review && '复核'].filter(Boolean).join(' / ') : '已停用'}
                  </option>
                ))}
              </select>
            </label>
            {current ? (
              <small>成员标识 {current.id}</small>
            ) : (
              <label className="ops-field">
                成员姓名
                <input maxLength={48} value={name} onChange={(e) => rename(e.target.value)} />
                <small>每人只登记一次，同名人员请附工号。</small>
              </label>
            )}
            <small>网页端还须单独授予具名访客维护或复核权限。</small>
            <label>
              <input
                className="form-check"
                disabled={busy || !!confirm}
                type="checkbox"
                checked={submit}
                onChange={(e) => {
                  setSubmit(e.target.checked);
                  forget();
                }}
              />{' '}
              提交复核、登记发布和回退
            </label>
            <label>
              <input
                className="form-check"
                disabled={busy || !!confirm}
                type="checkbox"
                checked={review}
                onChange={(e) => {
                  setReview(e.target.checked);
                  forget();
                }}
              />{' '}
              核准或退回他人的提交
            </label>
            {current &&
              (confirm ? (
                <div className="ar-consequences" role="status">
                  <strong>
                    {current.name} · {operation}
                  </strong>
                  {confirm === 'disable' ? (
                    <p>停用后将无法提交、复核或登记发布与回退。保留已有复核历史。</p>
                  ) : confirm === 'enable' ? (
                    <>
                      <p>恢复上面列出的成员权限。</p>
                      <p>签发新口令，旧口令立即失效。</p>
                    </>
                  ) : (
                    <p>重新签发个人口令，旧口令立即失效。</p>
                  )}
                </div>
              ) : (
                <div className="ar-person-actions">
                  <strong>成员操作</strong>
                  {changed ? (
                    <small>请先保存权限变更。</small>
                  ) : (
                    <>
                      {current.active && (
                        <button
                          className="secondary-button"
                          disabled={busy}
                          onClick={() => {
                            forget();
                            setConfirm('reset');
                          }}
                        >
                          重置口令
                        </button>
                      )}
                      <button
                        className="secondary-button"
                        disabled={busy}
                        onClick={() => {
                          forget();
                          setConfirm(current.active ? 'disable' : 'enable');
                        }}
                      >
                        {current.active ? '停用成员' : '重新启用并签发口令'}
                      </button>
                    </>
                  )}
                </div>
              ))}
          </>
        )}
      </div>
    </Modal>
  );
}
