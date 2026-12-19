import type { ConflictDraft } from './GitReview';
import FloatingDetails from 'devkit:v1/FloatingDetails';
import { remoteAccess } from 'devkit:v1/remote';
import { OperationBanner, LocalTools } from './GitLocal';
import { GitDirectory, directoryScope } from './GitDirectory';
import { useWorkspaceDraft, type DraftSession } from '../../../sdk/workspace-draft';
import { TextArea } from 'devkit:v1/TextControl';
import { useCallback, useLayoutEffect, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Files,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  GitPullRequest,
  Globe2,
  History,
  Plus,
  RefreshCw,
  Tag,
} from 'lucide-react';
import { useBeforeUnload, useConfirmation } from 'devkit:v1/Confirmation';
import { MotionButton } from 'devkit:v1/Motion';
import SegmentedControl from 'devkit:v1/SegmentedControl';
import Skeleton from 'devkit:v1/Skeleton';
import { ResourceLink, useWorkspaceResource } from 'devkit:v1/navigation';
import { useCardLight } from 'devkit:v1/card';
import GitFileGroup from './GitFileGroup';
import GitStashes from './GitStashes';
import { createPortal } from 'react-dom';
import { Modal, ModalForm } from 'devkit:v1/forms';
import { ToastStack, type Notice } from 'devkit:v1/ToastStack';
import GitDelivery from './GitDelivery';
import { FileReview, ConflictReview } from './GitReview';
import { MergeProgress, MergePanel } from './GitMerge';
import { RepoGrants, CloneRepo } from './GitHostControls';
import { GitHistory } from './GitHistory';
import {
  gitRequest,
  useGitRead,
  type GitSeed,
  type GitMode,
  type GitMutation,
  type GitState,
  type Repository,
} from './git-api';
import './git-workspace.css';

const views = [
  { value: 'changes', label: '工作区', Icon: Files },
  { value: 'history', label: '提交历史', Icon: History },
  { value: 'refs', label: '分支与同步', Icon: GitFork },
  { value: 'stash', label: '贮藏', Icon: Archive },
] as const;
const branchName = (state: GitState) => (state.branch === '(detached)' ? '分离 HEAD' : state.branch);

type CommitDraft = {
  repo: string;
  message?: string;
  conflicts?: Record<string, ConflictDraft>;
  amend?: { head: string; message?: string; active: boolean };
};
type Drafts = Record<string, CommitDraft>;
type UpdateDraft = (patch: Partial<CommitDraft>) => void;

function Changes({
  state,
  portal,
  id,
  edit,
  busy,
  mutate,
  generation,
  draft,
  updateDraft,
  onPreviewPush,
  seed,
  delivery,
}: {
  state: GitState;
  portal: boolean;
  id: string;
  edit: boolean;
  busy: boolean;
  mutate: GitMutation;
  generation: number;
  onPreviewPush?: () => void;
  seed?: GitSeed;
  delivery: ReactNode;
  draft: CommitDraft;
  updateDraft: UpdateDraft;
}) {
  const [selection, select] = useState({ path: seed?.path ?? '', staged: !!seed?.staged });
  const [query, setQuery] = useState('');
  const [composing, setComposing] = useState(!!seed?.compose && edit && !state.mergeHead && !state.operation);
  const amend = draft.amend?.head === state.head ? draft.amend : undefined;
  const amending = !!amend?.active;
  useEffect(() => {
    if (seed?.amend && state.head) updateDraft({ amend: { ...amend, head: state.head, active: true } });
  }, [seed]);
  const headCommit = useGitRead<{ id: string; parents: string[]; subject: string; message: string }>(
    portal,
    'head-commit',
    { id, head: state.head },
    composing && !!state.head,
    generation,
  );
  const lastCommit = headCommit.data;
  const commitMessage = amending ? (amend.message ?? lastCommit?.message ?? '') : draft.message || '';
  const hasMessage = amending ? amend.message !== undefined : !!draft.message;
  const confirm = useConfirmation();
  const stagedHeading = useRef<HTMLHeadingElement>(null);
  // Keep the reviewed bytes bound to the view that displayed them, including partially staged files.
  const reviewed = useRef(new Map<string, string>());
  const rememberReview = useCallback((path: string, staged: boolean, token: string) => {
    reviewed.current.set((staged ? 'index:' : 'work:') + path, token);
  }, []);
  const index = useMemo(() => {
    const paths = new Map(state.files.map(file => [file, file.path.toLowerCase()]));
    return [false, true].map(staged => ({
      staged, paths,
      all: state.files.filter(file => staged ? file.index !== '.' && !file.conflict : file.work !== '.' || file.conflict),
    }));
  }, [state.files]);
  const term = query.toLowerCase();
  const groups = useMemo(() => index.map(({ staged, paths, all }) => ({
    staged, all, visible: term ? all.filter(file => paths.get(file)!.includes(term)) : all,
  })), [index, term]);
  const items = useMemo(() => groups.flatMap(group =>
    group.visible.map(file => ({ file, staged: group.staged }))), [groups]);
  const current =
    items.find((i) => i.staged === selection.staged && i.file.path === selection.path) ??
    items.find((i) => i.file.path === selection.path);
  const lastFileButton = useRef<HTMLElement | null>(null),
    backButton = useRef<HTMLButtonElement | null>(null);
  const [wide, expand] = useState(false);
  useEffect(() => {
    if (current) backButton.current?.focus();
    else lastFileButton.current?.focus();
  }, [current?.file.path]);
  const stagedCount = groups[1].all.length;
  const selectedFiles = (paths: string[], staged: boolean) =>
    paths.map((path) => ({ path, token: reviewed.current.get((staged ? 'index:' : 'work:') + path) }));
  const [discard, setDiscard] = useState<{
    files: ReturnType<typeof selectedFiles>;
    revision: string;
    untracked: number;
  }>();
  const discardPlan = useGitRead<{ token: string }>(
    portal,
    'discard-plan',
    { id, files: discard?.files, revision: discard?.revision },
    !!discard,
    generation,
  );
  const requestDiscard = (paths: string[]) => {
    const targets = new Set(paths);
    const untracked = groups[0].all.filter((file) => targets.has(file.path) && file.work === '?').length;
    setDiscard({ files: selectedFiles(paths, false), revision: state.revision, untracked });
  };
  const forgetReviews = (paths: string[]) => {
    for (const path of paths) {
      reviewed.current.delete('index:' + path);
      reviewed.current.delete('work:' + path);
    }
  };
  const discardFiles = async () => {
    if (!discard || !discardPlan.data || discardPlan.loading || busy) return;
    const ok = await mutate(
      'discard',
      { files: discard.files, token: discardPlan.data.token, revision: discard.revision },
      '已放弃 ' + discard.files.length + ' 个文件的未暂存更改',
    );
    if (ok) forgetReviews(discard.files.map((file) => file.path));
    setDiscard(undefined);
  };
  const applyFiles = async (paths: string[], staged: boolean) => {
    const applied = await mutate(
      staged ? 'unstage' : 'stage',
      { files: selectedFiles(paths, staged) },
      (staged ? '已取消暂存 ' : '已暂存 ') + paths.length + ' 个文件',
    );
    if (applied) {
      if (paths.length === 1) select({ path: paths[0], staged: !staged });
      forgetReviews(paths);
    }
    return applied;
  };
  const stageAll = !amending && stagedCount === 0 && groups[0].all.length > 0;
  const canCommit =
    !busy &&
    !!commitMessage.trim() &&
    commitMessage.length <= 8000 &&
    (amending ? lastCommit?.id === state.head : stagedCount > 0 || stageAll) &&
    !state.mergeHead &&
    !state.files.some((f) => f.conflict);
  const commit = async (preview = false) => {
    if (!canCommit) return;
    if (
      stageAll &&
      !(await confirm({
        title: '暂存全部改动并提交？',
        context: state.branch,
        detail: '暂存区为空。这次提交将包含整个仓库的 ' + groups[0].all.length + ' 个变更文件，包括未跟踪文件。',
        confirm: '暂存全部并提交',
        cancel: '返回提交窗口',
      }))
    )
      return;
    const files = stageAll
      ? selectedFiles(
          groups[0].all.map((file) => file.path),
          false,
        )
      : undefined;
    if (
      await mutate(
        'commit',
        { message: commitMessage, amendHead: amending ? amend.head : undefined, stageAll, files },
        '已提交到 ' + state.branch,
      )
    ) {
      updateDraft({ message: amending ? draft.message : undefined, amend: undefined });
      setComposing(false);
      if (preview) onPreviewPush?.();
    }
  };
  const undoCommit = async () => {
    if (
      !lastCommit ||
      !(await confirm({
        title: '撤销上次提交？',
        context: branchName(state) + ' · ' + lastCommit.id.slice(0, 8),
        detail:
          '“' +
          lastCommit.subject +
          '” 将从本地分支撤回。' +
          (lastCommit.parents.length > 1 ? '这是合并提交，分支将回到第一父提交。' : '') +
          '改动保留在暂存区，工作文件保留当前内容。原提交说明会填回输入框。',
        confirm: '撤销上次提交',
        cancel: '返回提交窗口',
      }))
    )
      return;
    await mutate('undo-commit', { head: lastCommit.id }, '已撤销上次提交');
  };
  const conflictKey = current ? JSON.stringify(current.file.path) : '';
  const reviewProps = current
    ? { id, portal, file: current.file, staged: current.staged, generation, edit, busy, mutate }
    : null;
  return (
    <div className="git-working-layout devkit-bento" data-details={!!current} data-wide={wide && !!current}>
      {((edit && !state.mergeHead && !state.operation) || delivery) && (
        <div className="git-command-strip" role="group" aria-label="提交与推送">
          {edit && !state.mergeHead && !state.operation && (
            <MotionButton
              className="run-button git-open-commit"
              aria-label={`提交暂存区（${stagedCount} 个文件）`}
              aria-haspopup="dialog"
              disabled={busy}
              onClick={() => setComposing(true)}
            >
              <GitCommitHorizontal size={16} />
              提交… <span>{stagedCount}</span>
            </MotionButton>
          )}
          {delivery}
        </div>
      )}
      {discard && edit && !state.operation && (
        <Modal title="放弃未暂存更改？" closeLabel="保留更改" close={() => setDiscard(undefined)} busy={busy}>
          <div className="pc-modal-body">
            <p>
              {discard.files.length === 1 ? discard.files[0].path : '已选 ' + discard.files.length + ' 个文件'} ·
              已暂存内容会保留。
            </p>
            {discard.untracked > 0 && <p>其中 {discard.untracked} 个未跟踪文件将从磁盘删除。</p>}
            {discard.files.length > 1 && (
              <ul className="disclosure-scroll" tabIndex={0}>
                {discard.files.map((file) => (
                  <li key={file.path}>
                    <code>{file.path}</code>
                  </li>
                ))}
              </ul>
            )}
            {discardPlan.error && <p role="alert">{discardPlan.error}</p>}
          </div>
          <footer className="pc-form-footer">
            <button
              type="button"
              className="secondary-button"
              data-modal-focus
              disabled={busy}
              onClick={() => setDiscard(undefined)}
            >
              保留更改
            </button>
            <button
              type="button"
              className="run-button"
              disabled={busy || discardPlan.loading || !discardPlan.data}
              onClick={() => void discardFiles()}
            >
              放弃更改
            </button>
          </footer>
        </Modal>
      )}
      {composing && edit && !state.mergeHead && !state.operation && (
        <Modal
          title={'提交到 ' + branchName(state)}
          closeLabel="关闭提交窗口"
          className="git-commit-dialog"
          close={() => setComposing(false)}
          busy={busy}
        >
          <ModalForm
            className="git-commit-desk"
            onSubmit={(e) => {
              e.preventDefault();
              void commit();
            }}
            footer={
              <footer className="pc-form-footer">
                <MotionButton type="submit" className="run-button" disabled={!canCommit} title="Ctrl / ⌘ + Enter">
                  <GitCommitHorizontal size={16} />
                  {amending ? '修改上次提交 · ' : stageAll ? '暂存全部并提交到 ' : '提交到 '}
                  {branchName(state)}
                </MotionButton>
                {onPreviewPush && (
                  <button
                    type="button"
                    className="text-button git-submit-next"
                    disabled={!canCommit}
                    onClick={() => void commit(true)}
                  >
                    提交后预览推送 →
                  </button>
                )}
              </footer>
            }
          >
            <button
              type="button"
              className="text-button git-review-staged"
              disabled={!stagedCount || busy}
              onClick={() => {
                setComposing(false);
                setQuery('');
                select({ path: groups[1].all[0].path, staged: true });
                requestAnimationFrame(() => stagedHeading.current?.focus());
              }}
            >
              已暂存 {stagedCount} 个文件{stagedCount ? ' · 查看文件' : ''}
            </button>
            {lastCommit && (
              <label className="git-amend-choice">
                <input
                  type="checkbox"
                  checked={amending}
                  disabled={busy}
                  onChange={(event) =>
                    updateDraft({ amend: { ...amend, head: state.head, active: event.target.checked } })
                  }
                />
                修改上次提交（{lastCommit.id.slice(0, 8)}）
              </label>
            )}
            {headCommit.error && <p role="alert">{headCommit.error}</p>}
            {lastCommit && state.branch !== '(detached)' && (
              <button
                type="button"
                className="text-button"
                disabled={busy || state.files.some((f) => f.conflict)}
                onClick={() => void undoCommit()}
              >
                撤销上次提交…
              </button>
            )}
            <label htmlFor="git-message">提交说明</label>
            <TextArea
              id="git-message"
              data-modal-focus
              placeholder="概括这次提交的改动…"
              value={commitMessage}
              maxLength={8000}
              onChange={(e) =>
                amending
                  ? updateDraft({ amend: { ...amend, message: e.target.value } })
                  : updateDraft({ message: e.target.value })
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  void commit();
                }
              }}
            />
            {hasMessage && (
              <div className="git-actions">
                <small>说明草稿仅保留在本次会话中。</small>
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: '放弃提交说明草稿？',
                        detail: '将清除当前说明，暂存区和文件保持不变。',
                        confirm: '放弃草稿',
                        cancel: '继续编辑',
                      })
                    )
                      updateDraft(amending ? { amend: { ...amend, message: undefined } } : { message: undefined });
                  }}
                >
                  放弃说明草稿
                </button>
              </div>
            )}
          </ModalForm>
        </Modal>
      )}
      <section className="git-panel git-files-panel">
        <header>
          <h3>
            文件变更 <small>{state.files.length}</small>
          </h3>
          {state.files.length > 0 && (
            <input
              className="git-filter"
              placeholder="筛选文件路径"
              aria-label="筛选文件路径"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
        </header>
        <div className="git-file-groups">
          {groups.map(({ staged, visible, all }) => (
            <GitFileGroup
              key={String(staged)}
              allFiles={all}
              files={visible}
              filtered={!!query}
              staged={staged}
              headingRef={staged ? stagedHeading : undefined}
              activePath={current?.staged === staged ? current.file.path : undefined}
              edit={edit}
              busy={busy}
              onSelect={(path) => {
                lastFileButton.current = document.activeElement as HTMLElement;
                select({ path, staged });
              }}
              onApply={(paths) => applyFiles(paths, staged)}
              onDiscard={state.operation ? undefined : requestDiscard}
            />
          ))}
          {!items.length && (
            <p className="git-quiet">
              {state.files.length ? '没有匹配的文件。' : '工作区干净，所有改动均已提交。'}
            </p>
          )}
        </div>
      </section>
      {reviewProps && (
        <div className="git-change-detail">
          <div className="git-review-tools">
            <button
              className="text-button"
              ref={backButton}
              onClick={() => {
                select({ path: '', staged: false });
                expand(false);
              }}
            >
              返回文件
            </button>
            <span>
              {items.indexOf(current!) + 1} / {items.length}
            </span>
            <button className="text-button git-expand" onClick={() => expand(!wide)}>
              {wide ? '显示文件清单' : '收起文件清单'}
            </button>
          </div>
          {current?.file.conflict ? (
            <ConflictReview
              key={current.file.path}
              {...reviewProps}
              saved={draft.conflicts?.[conflictKey]}
              setSaved={(content) => {
                const conflicts = { ...draft.conflicts };
                if (content) conflicts[conflictKey] = content;
                else delete conflicts[conflictKey];
                updateDraft({ conflicts: Object.keys(conflicts).length ? conflicts : undefined });
              }}
            />
          ) : (
            <FileReview
              key={JSON.stringify([current?.file.path, current?.staged])}
              {...reviewProps}
              discardable={!state.operation}
              onReviewed={rememberReview}
              onChanged={(path, staged) => {
                forgetReviews([path]);
                select({ path, staged });
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

function References({
  state,
  edit,
  sync,
  busy,
  mutate,
}: {
  state: GitState;
  edit: boolean;
  sync: boolean;
  busy: boolean;
  mutate: GitMutation;
}) {
  const confirm = useConfirmation();
  const [kind, setKind] = useState('heads'),
    [name, setName] = useState(''),
    [choice, setChoice] = useState('');
  const remote = state.remotes.includes(choice) ? choice : state.remotes[0];
  const refs = state.references.filter((r) => r.kind === kind);
  const synchronize = async (action: string, label: string) => {
    if (
      action !== 'fetch' &&
      !(await confirm({
        title: label + '当前分支？',
        context: state.branch,
        detail: '从 ' + state.upstream + ' 获取并快进当前工作目录。',
        confirm: label,
      }))
    )
      return;
    await mutate(action, { remote }, label + '完成');
  };
  return (
    <div className="git-split devkit-bento">
      <section className="git-panel">
        <header>
          <h3>仓库引用</h3>
          <small>{state.references.length} 项</small>
        </header>
        <SegmentedControl
          label="引用类型"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'heads', label: '本地分支' },
            { value: 'remotes', label: '远端分支' },
            { value: 'tags', label: '标签' },
          ]}
        />
        {edit && kind !== 'remotes' && (
          <form
            className="git-compose"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await mutate(kind === 'tags' ? 'tag' : 'create-branch', { name: name.trim() }, '引用已创建'))
                setName('');
            }}
          >
            <label htmlFor="git-reference">从当前提交创建{kind === 'tags' ? '标签' : '分支'}</label>
            <input
              id="git-reference"
              placeholder={kind === 'tags' ? 'v1.0.0' : 'feature/search'}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={240}
            />
            <MotionButton className="secondary-button" disabled={!state.head || !name.trim() || busy}>
              <Plus size={15} />
              创建{kind === 'tags' ? '标签' : '分支'}
            </MotionButton>
          </form>
        )}
        <div className="git-rows">
          {refs.map((r) => (
            <div className="git-ref" key={r.name}>
              {kind === 'tags' ? <Tag size={16} /> : <GitBranch size={16} />}
              <span>
                <strong>{r.name}</strong>
                <small>
                  {r.hash.slice(0, 9)} {r.upstream && ' · ' + r.upstream}
                </small>
              </span>
              {kind === 'heads' &&
                (r.name === state.branch ? (
                  <small>当前</small>
                ) : (
                  edit && (
                    <button
                      className="text-button"
                      disabled={busy || !!state.files.length}
                      onClick={() => void mutate('switch', { name: r.name }, '已切换分支')}
                    >
                      切换
                    </button>
                  )
                ))}
            </div>
          ))}
          {!refs.length && <p className="git-quiet">暂无此类引用。</p>}
        </div>
      </section>
      <section className="git-panel git-sync">
        <header>
          <h3>远端同步</h3>
          <Globe2 size={18} />
        </header>
        <div className="git-tracking">
          <GitBranch size={18} />
          <strong>{branchName(state)}</strong>
          <ChevronRight size={15} />
          <code>{state.upstream || '未设置上游'}</code>
        </div>
        <div className="git-counts">
          <span>
            <ArrowUp size={16} />
            领先 <b>{state.upstream ? (state.tracked === false ? '未知' : state.ahead) : '—'}</b>
          </span>
          <span>
            <ArrowDown size={16} />
            落后 <b>{state.upstream ? (state.tracked === false ? '未知' : state.behind) : '—'}</b>
          </span>
        </div>
        {remote ? (
          <>
            <label>
              远端
              <select value={remote} onChange={(e) => setChoice(e.target.value)}>
                {state.remotes.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            {sync && (
              <div className="git-actions">
                {[
                  ['fetch', '获取'],
                  ['pull', '快进拉取'],
                ].map(([action, label]) => (
                  <MotionButton
                    className="secondary-button"
                    key={action}
                    disabled={
                      busy ||
                      (action !== 'fetch' && !state.upstream) ||
                      (action === 'pull' && !!state.files.length)
                    }
                    onClick={() => void synchronize(action, label)}
                  >
                    {label}
                  </MotionButton>
                ))}
              </div>
            )}
          </>
        ) : (
          <p className="git-quiet">在主机为此仓库配置远端后即可同步。</p>
        )}
      </section>
    </div>
  );
}

function RepositoryView({
  repo,
  keepCurrent,
  drafts,
  setDrafts,
  onModeChange,
  seed,
  portal,
  edit,
  sync,
  mode,
  generation,
  refresh,
  busy,
  setBusy,
  report,
}: {
  repo: Repository;
  keepCurrent: () => void;
  drafts: Drafts;
  setDrafts: React.Dispatch<React.SetStateAction<Drafts>>;
  onModeChange: (mode: GitMode) => void;
  seed?: import('./git-api').GitSeed;
  portal: boolean;
  edit: boolean;
  sync: boolean;
  mode: GitMode;
  generation: number;
  refresh: () => void;
  busy: boolean;
  setBusy: (v: boolean) => void;
  report: (message: string, error?: boolean) => void;
}) {
  const [pushOpen, setPushOpen] = useState(!!seed?.push);
  const { data: state, error, loading } = useGitRead<GitState>(portal, 'state', { id: repo.id }, true, generation);
  const mutate: GitMutation = async (action, payload, notice, onError) => {
    if (!state || busy || loading) return false;
    setBusy(true);
    report('');
    try {
      const result = await gitRequest<{ notice?: string; message?: string }>(portal, action, {
        id: repo.id,
        revision: state.revision,
        ...payload,
      });
      if (action === 'undo-commit' && result.message !== undefined)
        updateDraft({ message: result.message, amend: undefined });
      if (action === 'worktree-create' || action === 'worktree-register') keepCurrent();
      report(result.notice || notice);
      return true;
    } catch (failure) {
      onError?.((failure as Error).message);
      report((failure as Error).message, true);
      return false;
    } finally {
      setBusy(false);
      refresh();
    }
  };
  const key = JSON.stringify([repo.id, state?.branch, state?.branch === '(detached)' ? state.head : null]);
  const draft = drafts[key] ?? { repo: repo.id };
  useLayoutEffect(() => {
    if (!state || loading || !edit || !draft.conflicts) return;
    const pending = new Set(state.files.filter((f) => f.conflict).map((f) => JSON.stringify(f.path)));
    const keep = Object.entries(draft.conflicts).filter(([path]) => pending.has(path));
    if (keep.length !== Object.keys(draft.conflicts).length)
      updateDraft({ conflicts: keep.length ? Object.fromEntries(keep) : undefined });
  }, [state, loading, edit, draft.conflicts]);
  if (!state)
    return error ? (
      <p role="alert" className="git-error">
        {error}
      </p>
    ) : (
      <Skeleton kind="projects" label="正在读取仓库" />
    );
  const updateDraft: UpdateDraft = (patch) =>
    setDrafts((previous) => {
      const next = { ...previous, [key]: { ...previous[key], ...patch, repo: repo.id } };
      const item = next[key];
      if (!item.conflicts && !item.message && !item.amend?.active && item.amend?.message === undefined)
        delete next[key];
      return next;
    });
  const external = state.operation?.kind === 'external';
  const canEdit = edit && !external;
  const canManage = edit && !state.operation;
  const canSync = sync && !state.operation;
  const delivery = canSync && state.worktree && (
    <GitDelivery
      open={pushOpen}
      setOpen={setPushOpen}
      state={state}
      id={repo.id}
      portal={portal}
      busy={busy || loading}
      generation={generation}
      mutate={mutate}
    />
  );
  const latest = state.commits.find((c) => c.id === state.head);
  return (
    <>
      <div className="git-view-bar">
        <section className="git-hero">
          <FloatingDetails className="git-hero-main" panelTitle="仓库与分支">
            <summary title={repo.name + ' · ' + branchName(state)}>
              <span>{repo.name}</span>
              <span>
                <GitBranch size={14} />
                <b>{branchName(state)}</b>
              </span>
            </summary>
            <section className="git-context">
              <strong>{repo.name}</strong>
              {repo.root && !portal && <p>{repo.root}</p>}
              <p>当前分支　{branchName(state)}</p>
              {state.upstream && <p>上游　{state.upstream}</p>}
              <p>
                <code>{state.head.slice(0, 8) || 'HEAD'}</code>
                {latest?.subject || (state.head ? '当前提交' : '等待首次提交')}
              </p>
              <button
                className="text-button"
                disabled={busy}
                onClick={(event) => {
                  const context = event.currentTarget.closest('details');
                  if (context) context.open = false;
                  const select = event.currentTarget
                    .closest('.git-workspace')
                    ?.querySelector<HTMLSelectElement>('.git-repo-bar select');
                  select?.focus();
                  select?.scrollIntoView?.({ block: 'center' });
                }}
              >
                选择仓库
              </button>
            </section>
          </FloatingDetails>
          <div className="git-numbers">
            {state.worktree && (
              <div>
                <b>{state.files.length}</b>
                <span>变更文件</span>
              </div>
            )}
            <div>
              <b>{state.upstream && state.tracked !== false ? '↑ ' + state.ahead + ' ↓ ' + state.behind : '—'}</b>
              <span>
                {!state.worktree
                  ? '仅提交历史'
                  : !state.upstream
                    ? '未设置上游'
                    : state.tracked === false
                      ? '上游状态未知'
                      : '本地跟踪记录'}
              </span>
            </div>
          </div>
          <button
            className="icon-button"
            aria-label="更新仓库状态"
            title="更新仓库状态"
            disabled={busy || loading}
            onClick={refresh}
          >
            <RefreshCw size={16} />
          </button>
        </section>
        {state.worktree && (
          <SegmentedControl
            label="Git 仓库视图"
            value={mode}
            onChange={onModeChange}
            options={views
              .filter((v) => state.worktree || v.value === 'history')
              .map((v) => ({
                ...v,
                content: (
                  <>
                    <v.Icon size={15} />
                    {v.label}
                  </>
                ),
              }))}
          />
        )}
      </div>
      {state.operation && (
        <OperationBanner
          state={state}
          mutate={mutate}
          busy={busy || loading}
          editable={canEdit}
          review={() => onModeChange('changes')}
        />
      )}
      {!portal &&
        !repo.published &&
        edit &&
        !state.operation &&
        !state.mergeHead &&
        (mode === 'history' || mode === 'refs') && (
          <LocalTools id={repo.id} state={state} initial={seed?.localTool} initialScope={seed?.recordScope} generation={generation} busy={busy || loading} mutate={mutate} />
        )}
      {state.mergeHead && (
        <MergeProgress
          onChanges={() => onModeChange('changes')}
          state={state}
          mutate={mutate}
          edit={canManage}
          busy={busy || loading}
        />
      )}
      {mode === 'changes' && state.worktree ? (
        <Changes
          seed={seed?.mode === 'changes' ? seed : undefined}
          delivery={delivery}
          onPreviewPush={
            canSync && state.remotes.length && state.branch !== '(detached)' ? () => setPushOpen(true) : undefined
          }
          draft={draft}
          updateDraft={updateDraft}
          state={state}
          id={repo.id}
          portal={portal}
          edit={canEdit}
          busy={busy || loading}
          mutate={mutate}
          generation={generation}
        />
      ) : mode === 'history' || !state.worktree ? (
        <GitHistory
          local={
            !portal && !repo.published && edit && !state.operation && !state.mergeHead
              ? { id: repo.id, busy: busy || loading, mutate, generation }
              : undefined
          }
          initialPath={seed?.mode === 'history' ? seed.path : undefined}
          state={state}
          id={repo.id}
          portal={portal}
          generation={generation}
        />
      ) : mode === 'stash' ? (
        <GitStashes
          state={state}
          portal={portal}
          id={repo.id}
          edit={canManage}
          busy={busy || loading}
          mutate={mutate}
          generation={generation}
        />
      ) : (
        <>
          <MergePanel
            initialBranch={seed?.branch}
            state={state}
            portal={portal}
            id={repo.id}
            generation={generation}
            edit={canManage}
            busy={busy || loading}
            mutate={mutate}
          />
          {delivery}
          <References state={state} edit={canManage} sync={canSync} busy={busy || loading} mutate={mutate} />
        </>
      )}
    </>
  );
}

// The host creates a new in-memory DraftSession on login. Visitor names alone
// cannot separate two logins made with the same credentials.
const sessionIds = new WeakMap<DraftSession, number>();
let nextSession = 0;
export default function GitWorkspace(props: Parameters<typeof SessionWorkspace>[0]) {
  const session = props.draftSession;
  if (session && !sessionIds.has(session)) sessionIds.set(session, ++nextSession);
  const identity = JSON.stringify([
    props.portal === true,
    props.portal ? remoteAccess()?.visitor : '',
    session && sessionIds.get(session),
  ]);
  return <SessionWorkspace key={identity} {...props} />;
}

function SessionWorkspace({
  active,
  portal = false,
  edit = !portal,
  canSync: sync = !portal,
  seed,
  draftSession,
}: {
  active: boolean;
  draftSession?: DraftSession;
  portal?: boolean;
  edit?: boolean;
  canSync?: boolean;
  seed?: import('./git-api').GitSeed;
}) {
  const schema = portal ? 'git-v1:portal:' + JSON.stringify(remoteAccess()?.visitor ?? '') : 'git-v1';
  const [drafts, setDrafts] = useState<Drafts>(() => (edit ? (draftSession?.read<Drafts>(schema) ?? {}) : {}));
  const [request, setRequest] = useState<{ id: number; value?: GitSeed }>({ id: 0 });
  const [mode, setMode] = useState<GitMode>('changes'),
    [selected, setSelected] = useState('');
  const [generation, bump] = useState(0),
    [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const noticeId = useRef(0);
  const confirm = useConfirmation(),
    resource = useWorkspaceResource('git');
  const list = useGitRead<Repository[]>(portal, 'list', {}, active, generation);
  const repos = list.data,
    repo = repos?.find((r) => r.id === selected) || (!selected && repos?.length === 1 ? repos[0] : undefined);
  const container = useRef<HTMLDivElement>(null);
  useCardLight(container, active && !!repos && !repos.length, '[data-resource-card]');
  // Keep the drafts outside RepositoryView, which unmounts on every page
  // switch. Only a successful list response can revoke access to one repo.
  const dirty =
    edit && Object.values(drafts).some((d) => !!d.conflicts || !!d.message || d.amend?.message !== undefined);
  useBeforeUnload(dirty);
  useWorkspaceDraft(draftSession, schema, dirty ? { resource: repo?.id || selected, data: drafts } : null);
  useLayoutEffect(() => {
    if (edit && (!repos || list.loading)) return;
    const visible = new Set(repos?.filter((r) => r.access?.edit !== false).map((r) => r.id));
    setDrafts((previous) => {
      const kept = Object.entries(previous).filter(([, draft]) => edit && visible.has(draft.repo));
      return kept.length === Object.keys(previous).length ? previous : Object.fromEntries(kept);
    });
  }, [edit, repos, list.loading]);
  const clearRequest = () => setRequest((previous) => (previous.value ? { id: previous.id } : previous));
  useEffect(() => {
    if (!active) {
      clearRequest();
      return;
    }
    if (!seed) return;
    setMode(seed.mode);
    setRequest((previous) => ({ id: previous.id + 1, value: seed }));
    seed.consume?.();
  }, [active, seed]);
  useEffect(() => {
    if (active && resource) setSelected(resource);
  }, [active, resource]);
  const refresh = () => bump((n) => n + 1);
  const report = (message: string, error = false) =>
    setNotice(message ? { id: ++noticeId.current, kind: error ? 'error' : 'success', message } : undefined);
  async function manage(action: 'register' | 'publish' | 'remove') {
    if (busy) return;
    setBusy(true);
    report('');
    try {
      if (action === 'register') {
        const root = await gitRequest<string>(false, 'choose');
        if (!root) return;
        const updated = await gitRequest<Repository[]>(false, action, { root });
        setSelected(updated[updated.length - 1].id);
        report('已登记仓库');
      } else if (repo) {
        const publishing = action === 'publish' && !repo.published;
        const title = action === 'remove' ? '移除仓库登记' : publishing ? '发布仓库' : '撤下仓库';
        if (
          !(await confirm({
            title,
            context: repo.name,
            confirm: title,
            detail:
              action === 'remove'
                ? '只撤销当前工作台登记，磁盘目录、文件和 Git 工作树关联都会保留。'
                : publishing
                  ? '访客将按此仓库的访问权限查看内容。开放工作区也会公开未提交改动和贮藏。'
                  : '此仓库将从共享网页撤下。',
          }))
        )
          return;
        await gitRequest(false, action, { id: repo.id, published: !repo.published });
        if (action === 'remove') setSelected('');
        // The repository selector and publish action already display the resulting state.
      }
      refresh();
    } catch (error) {
      report((error as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  const historyOnly = portal && repo?.access?.worktree === false;
  const activeMode = historyOnly ? 'history' : mode;
  if (!active) return null;
  return (
    <div ref={container} className="git-workspace" aria-busy={busy}>
      <header className="git-heading workspace-banner">
        <div>
          <FolderGit2 size={24} />
          <h1>Git 仓库管理</h1>
        </div>
        <div className="git-actions">
          {!portal && (
            <CloneRepo
              key={request.id}
              initialSource={request.value?.clone}
              onAdded={(r) => {
                setSelected(r.id);
                refresh();
                report('克隆完成，仓库已登记');
              }}
            />
          )}
          {!portal && (
            <MotionButton disabled={busy} className="secondary-button" onClick={() => void manage('register')}>
              <Plus size={15} />
              登记仓库
            </MotionButton>
          )}
          <button className="icon-button" aria-label="刷新仓库" title="刷新仓库" disabled={busy} onClick={refresh}>
            <RefreshCw size={16} />
          </button>
        </div>
      </header>
      {notice &&
        createPortal(
          <ToastStack
            items={[notice]}
            dismiss={(id) => setNotice((current) => (current?.id === id ? undefined : current))}
          />,
          (notice.kind === 'error' && container.current?.querySelector('dialog[open]')) || document.body,
        )}
      {list.error ? (
        <p role="alert" className="git-error">
          {list.error}
        </p>
      ) : !repos ? (
        <Skeleton kind="projects" label="正在读取仓库列表" />
      ) : !repos.length ? (
        <div className="git-empty" data-resource-card>
          <GitPullRequest size={36} strokeWidth={1.25} />
          <h2>{portal ? '暂无已发布仓库' : '连接第一个 Git 仓库'}</h2>
          <p>
            {portal
              ? '主机发布仓库后，即可在这里审阅改动和提交。'
              : '选择已有工作目录，即可审阅差异、整理提交和切换分支。'}
          </p>
          {!portal && (
            <MotionButton className="run-button" disabled={busy} onClick={() => void manage('register')}>
              <FolderGit2 size={16} />
              选择工作目录
            </MotionButton>
          )}
        </div>
      ) : (
        <>
          {repos.length > 1 && (
            <GitDirectory
              key={directoryScope(portal, repos)}
              portal={portal}
              repos={repos}
              active={!repo}
              generation={generation}
              open={(id) => {
                setSelected(id);
                report('');
              }}
            />
          )}
          {repo && (
            <div className="git-repo-bar">
              {repos.length > 1 && (
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => {
                    clearRequest();
                    setSelected('');
                    report('');
                    refresh();
                  }}
                >
                  返回仓库一览
                </button>
              )}
              <label>
                <FolderGit2 size={17} />
                <select
                  title={repo?.root || repo?.name}
                  aria-label="当前仓库"
                  disabled={busy}
                  value={repo?.id || ''}
                  onChange={(e) => {
                    clearRequest();
                    setSelected(e.target.value);
                    report('');
                  }}
                >
                  {!repo && <option value="">选择仓库</option>}
                  {repos.map((r) => (
                    <option value={r.id} key={r.id}>
                      {r.name.length > 21 ? r.name.slice(0, 8) + '…' + r.name.slice(-8) : r.name}
                      {repos.some((other) => other.id !== r.id && other.name === r.name) &&
                        ' · ' + r.id.slice(0, 8)}
                    </option>
                  ))}
                </select>
              </label>
              {repo && (
                <div className="git-actions">
                  {!portal && repo.root && (
                    <details className="git-repo-path">
                      <summary>路径</summary>
                      {repo.root}
                    </details>
                  )}
                  {portal && repo.access && (
                    <small>
                      {historyOnly
                        ? '仅提交历史'
                        : [
                            repo.access.edit && edit ? '可编辑工作区' : '工作区只读',
                            repo.access.sync && sync ? '可同步远端' : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                    </small>
                  )}
                  {repo.published && <ResourceLink page="git" id={repo.id} compact />}
                  {!portal && (
                    <>
                      {repo && !portal && (
                        <RepoGrants
                          key={repo.id}
                          repo={repo}
                          onSaved={() => {
                            refresh();
                            report('仓库授权已保存');
                          }}
                        />
                      )}
                      <button className="text-button" disabled={busy} onClick={() => void manage('publish')}>
                        <Globe2 size={14} />
                        {repo.published ? '撤下共享' : '发布到网页'}
                      </button>
                      <button className="text-button" disabled={busy} onClick={() => void manage('remove')}>
                        移除登记
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
          {repo ? (
            <RepositoryView
              key={JSON.stringify([repo.id, request.id, repo.access, portal ? remoteAccess()?.visitor : ''])}
              repo={repo}
              keepCurrent={() => setSelected(repo.id)}
              drafts={drafts}
              setDrafts={setDrafts}
              seed={request.value}
              onModeChange={(mode) => {
                clearRequest();
                setMode(mode);
              }}
              portal={portal}
              edit={edit && (repo.access?.edit ?? true)}
              sync={sync && (repo.access?.sync ?? true)}
              mode={activeMode}
              generation={generation}
              refresh={refresh}
              busy={busy}
              setBusy={setBusy}
              report={report}
            />
          ) : (
            selected && (
              <p role="status">
                该仓库已移除或撤下。
                <button className="text-button" onClick={() => setSelected('')}>
                  重新选择
                </button>
              </p>
            )
          )}
        </>
      )}
    </div>
  );
}
