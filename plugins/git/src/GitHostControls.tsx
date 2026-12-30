import { useEffect, useState } from 'react';
import { FolderDown, ShieldCheck, Users } from 'lucide-react';
import { gitRequest, type Repository, type RepoLevel, type RepoPolicy } from './git-api';
import { Modal, ModalCancel, ModalForm } from 'devkit:v1/forms';
import { pathSuffix } from 'devkit:v1/PathSummary';
import { visitorGrants, type VisitorGrant } from 'devkit:v1/grants';
import HostPathPicker, { type RemoteDirectory } from 'devkit:v1/HostPathPicker';

export function GitHostDirectory({ purpose, select, close }: {
  purpose: string;
  select: (path: string) => void;
  close: () => void;
}) {
  return <HostPathPicker
    name="共享主机"
    kind="directory"
    purpose={purpose}
    hint="新登记的仓库不会自动发布给访客。"
    request={(directory) => gitRequest<RemoteDirectory>(true, 'browse-host-path', { directory, kind: 'directory' })}
    close={close}
    select={(path) => {
      close();
      select(path);
    }}
  />;
}
const labels: Record<RepoLevel, string> = {
  none: '不可访问',
  history: '仅提交历史',
  worktree: '查看历史、工作区和贮藏',
  edit: '工作区读写',
  sync: '查看与远端同步',
  collaborate: '读写与同步',
};
export function sharingImpact(repo: Repository) {
  const level = repo.sharing?.default ?? repo.policy?.default;
  const overrides = repo.sharing?.exceptions ?? repo.policy?.visitors.map((v) => v.level) ?? [];
  const counts = new Map<RepoLevel, number>();
  for (const item of overrides) counts.set(item, (counts.get(item) ?? 0) + 1);
  const summary = [...counts].map(([grant, count]) => labels[grant] + ' ' + count + ' 人').join('、');
  return [
    '默认权限　' + (level ? labels[level] : '沿用主机设置'),
    '访客例外　' + (summary || '无'),
    '发布后，将按以上策略与栏目权限开放访问。工作区权限包含未提交的改动和贮藏。',
  ].join('\n');
}
export function GrantsDialog({ repo, close, onSaved }: { repo: Repository; close: () => void; onSaved: () => void }) {
  const [policy, setPolicy] = useState<RepoPolicy>(repo.policy ?? { default: 'history', visitors: [] });
  const [sharing, setSharing] = useState<VisitorGrant[]>();
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  useEffect(() => {
    let live = true;
    visitorGrants('git').then(
      (s) => {
        if (live) setSharing(s);
      },
      (e) => {
        if (live) setLoadError(e.message);
      },
    );
    return () => {
      live = false;
    };
  }, []);
  const names = [...new Set([...(sharing ?? []).map((v) => v.name), ...policy.visitors.map((v) => v.name)])];
  function effectiveGrant(name: string, level: RepoLevel) {
    if (!sharing) return '共享权限待读取';
    const visitor = sharing.find((item) => item.name === name);
    if (!visitor) return '访客未登记';
    if (!repo.published) return '仓库未共享';
    const limits = visitor.grants;
    if (!limits.enabled || level === 'none') return labels.none;
    if (level === 'history') return labels.history;
    const edit = limits.edit && (level === 'edit' || level === 'collaborate');
    const sync = limits.sync && (level === 'sync' || level === 'collaborate');
    if (edit && sync) return labels.collaborate;
    if (edit) return labels.edit;
    return sync ? labels.sync : labels.worktree;
  }
  const options = Object.entries(labels).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));
  return (
    <Modal
      title="仓库访问权限"
      description={repo.name}
      icon={<ShieldCheck size={20} />}
      closeLabel="关闭仓库访问权限"
      className="git-grants-dialog"
      close={close}
      draft={policy}
      busy={busy}
    >
      <ModalForm
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          setSaveError('');
          try {
            await gitRequest(false, 'policy', { id: repo.id, policy });
            onSaved();
            close();
          } catch (error) {
            setSaveError((error as Error).message);
            setBusy(false);
          }
        }}
        footer={
          <footer className="pc-form-footer">
            <ModalCancel />
            <button className="run-button" type="submit" disabled={busy}>
              {busy ? '正在保存…' : '保存仓库权限'}
            </button>
          </footer>
        }
      >
        <div className="git-grants-default">
          <label htmlFor="git-default-grant">默认权限</label>
          <p>使用通用口令或未单独授权的访客按此设置访问。</p>
          <select
            id="git-default-grant"
            aria-label="默认仓库权限"
            value={policy.default}
            onChange={(e) => setPolicy({ ...policy, default: e.target.value as RepoLevel })}
          >
            {options}
          </select>
        </div>
        <section className="git-visitor-grants" aria-label="访客例外">
          <h3>
            <Users size={16} />
            访客例外
          </h3>
          <p className="git-grants-note">实际访问范围同时受共享栏目的编辑和同步权限限制。</p>
          {names.map((name) => {
            const override = policy.visitors.find((v) => v.name === name)?.level;
            return (
              <div className="git-visitor-policy" key={name}>
                <span>{name}</span>
                <select
                  aria-label={name + '的仓库权限'}
                  value={override ?? ''}
                  onChange={(e) => {
                    const level = e.target.value as RepoLevel | '';
                    setPolicy({
                      ...policy,
                      visitors: [...policy.visitors.filter((v) => v.name !== name), ...(level ? [{ name, level }] : [])],
                    });
                  }}
                >
                  <option value="">继承默认权限</option>
                  {options}
                </select>
                <small>生效权限 · {effectiveGrant(name, override ?? policy.default)}</small>
              </div>
            );
          })}
          {loadError ? (
            <p role="alert">{loadError}</p>
          ) : (
            !names.length && <p>{sharing ? '在局域网共享设置中添加命名访客后，可在这里逐人授权。' : '正在读取访客…'}</p>
          )}
        </section>
        {saveError && (
          <p className="git-error" role="alert">
            {saveError}
          </p>
        )}
      </ModalForm>
    </Modal>
  );
}
export function CloneDialog({
  onAdded,
  portal,
  initialSource = '',
  close,
}: {
  initialSource?: string;
  portal: boolean;
  onAdded: (repo: Repository) => void;
  close: () => void;
}) {
  const [source, setSource] = useState(initialSource),
    [picking, setPicking] = useState(false),
    [parent, setParent] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <Modal
      title="克隆仓库"
      icon={<FolderDown size={20} />}
      close={close}
      busy={busy}
      closeLabel="关闭克隆仓库"
      className="git-clone-dialog"
    >
      <ModalForm
        onSubmit={async (event) => {
          event.preventDefault();
          if (!source.trim() || !parent || busy) return;
          setBusy(true);
          setError('');
          try {
            const list = await gitRequest<Repository[]>(portal, 'clone', { source: source.trim(), parent });
            onAdded(list[list.length - 1]);
            close();
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
        footer={
          <footer className="pc-form-footer">
            <ModalCancel />
            <button className="run-button" disabled={busy || !parent || !source.trim()}>
              {busy ? '正在克隆…' : '克隆并登记'}
            </button>
          </footer>
        }
      >
        <label className="pc-field">
          <span>仓库地址</span>
          <input placeholder="HTTPS、SSH 或主机仓库路径" value={source} required onChange={(e) => setSource(e.target.value)} />
        </label>
        <div className="pc-field">
          <span>目标父目录</span>
          <button
            type="button"
            className="secondary-button"
            onClick={async () => {
              if (portal) return setPicking(true);
              try {
                const dir = await gitRequest<string>(false, 'choose-parent');
                if (dir) setParent(dir);
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            <span className="git-clone-parent" title={parent}>
              {parent ? pathSuffix(parent) : '选择父目录'}
            </span>
          </button>
          {parent && (
            <details className="git-location">
              <summary>查看完整路径</summary>
              <code>{parent}</code>
            </details>
          )}
        </div>
        {error && (
          <p role="alert" className="git-error">
            {error}
          </p>
        )}
      </ModalForm>
      {picking && <GitHostDirectory purpose="克隆目标父目录" close={() => setPicking(false)} select={setParent} />}
    </Modal>
  );
}
