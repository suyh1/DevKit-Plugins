import { useId, useState } from 'react';
import { FolderPlus, FolderOpen } from 'lucide-react';
import { HostPathPicker, type RemoteDirectory, Modal, ModalCancel } from './archive-plugin-api';
import type { ArchiveState } from './ProjectArchive';

export function DirectoryField({
  title,
  value,
  change,
  browse,
}: {
  title: string;
  value: string;
  change: (path: string) => void;
  browse: () => void;
}) {
  const id = useId();
  return (
    <div className="ar-field">
      <label htmlFor={id}>{title}</label>
      <div className="ar-path-controls">
        <input
          id={id}
          spellCheck={false}
          value={value}
          placeholder="选择目录或输入绝对路径"
          onChange={(e) => change(e.target.value)}
        />
        <button type="button" aria-label={'浏览' + title} onClick={browse}>
          <FolderOpen />
          浏览
        </button>
      </div>
    </div>
  );
}

export default function ArchiveFolderAuthorization({
  state,
  personal,
  active,
  initialPath,
  request,
  added,
  close,
}: {
  state: ArchiveState;
  personal: boolean;
  active: boolean;
  initialPath: string;
  request: <T>(action: string, value?: unknown) => Promise<T>;
  added: (root: ArchiveState['roots'][number]) => void;
  close: () => void;
}) {
  const [hostId, setHostId] = useState(''),
    [path, setPath] = useState(initialPath);
  const [peerRoots, setPeerRoots] = useState<ArchiveState['roots']>([]);
  const [peerDirect, setPeerDirect] = useState(false);
  const [useGrant, setUseGrant] = useState(false);
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const host = state.hosts.find((h) => h.id === hostId);
  const peer = host?.mode === 'share';
  const direct = peer && personal && peerDirect && !useGrant;
  const formId = useId();

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function changeHost(id: string) {
    setHostId(id);
    setPath('');
    setPeerRoots([]);
    setPeerDirect(false);
    setUseGrant(false);
    if (state.hosts.find((h) => h.id === id)?.mode === 'share')
      void run(async () => {
        const result = await request<{ roots: ArchiveState['roots']; direct: boolean } | ArchiveState['roots']>(
          'peer-roots', { hostId: id, details: true },
        );
        setPeerRoots(Array.isArray(result) ? result : result.roots);
        setPeerDirect(!Array.isArray(result) && result.direct);
      });
  }
  function browse() {
    if (hostId || personal) {
      setPicker(true);
      return;
    }
    void run(async () => {
      const selected = await request<string>('choose-directory', { purpose: 'source' });
      if (selected) setPath(selected);
    });
  }
  const ready = !!path.trim();
  return (
    <>
      <Modal
        title={personal ? '选择项目来源' : '授权文件夹'}
        active={active}
        busy={busy}
        close={close}
        closeLabel={personal ? '关闭项目来源选择' : '关闭授权文件夹'}
        className="ar-modal"
        icon={<FolderPlus />}
        draft={{ hostId, path }}
        footer={
          <footer>
            <ModalCancel />
            <button type="submit" form={formId} className="ar-primary" disabled={!ready || busy}>
              {personal ? '使用此目录' : '确认授权'}
            </button>
          </footer>
        }
      >
        <form
          id={formId}
          className="ar-create-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready && !busy)
              void run(async () => {
                const root = await request<ArchiveState['roots'][number]>('add-root', {
                  hostId,
                  path: path.trim(),
                  ...(direct && { peerDirect: true }),
                });
                added(root);
              });
          }}
        >
          {error && (
            <p className="ar-alert" role="alert">
              {error}
            </p>
          )}
          <label className="ar-field">
            来源主机
            <select value={hostId} disabled={busy} onChange={(e) => changeHost(e.target.value)}>
              <option value="">{personal ? '共享主机' : '本机'}</option>
              {state.hosts.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </label>
          {peer && peerDirect && !!peerRoots.length && (
            <label className="ar-field">
              来源方式
              <select value={useGrant ? 'grant' : 'direct'} onChange={(e) => {
                setUseGrant(e.target.value === 'grant');
                setPath('');
              }}>
                <option value="direct">直接选择对端目录</option>
                <option value="grant">使用已授权目录</option>
              </select>
            </label>
          )}
          {peer && !direct ? (
            <label className="ar-field">
              远端已授权的来源目录
              <select
                value={path}
                onChange={(e) => {
                  setPath(e.target.value);
                }}
              >
                <option value="">选择目录</option>
                {peerRoots.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <DirectoryField title={direct ? '对端项目目录' : personal ? '项目目录' : hostId ? '远程授权路径' : '本机授权路径'} value={path} change={setPath} browse={browse} />
          )}
          <small className="ar-create-hint">{direct
            ? '两端各自保存个人目录，不会向普通访客授权。成品可另存到对端主机。'
            : personal && peer && !busy && !peerDirect
            ? '对端未开放直接选择。请核对对端插件版本、完整远程管理和创建打包权限，或选择已授权目录。'
            : personal
            ? '此目录仅保存到个人列表，不会授权给普通访客。'
            : '授权后，有打包权限的访客也可在规则中选择此文件夹。'}</small>
        </form>
      </Modal>
      {picker && active && (
        <HostPathPicker
          name={host?.name || '共享主机'}
          kind="directory"
          purpose="来源主机目录"
          hint={personal ? '选择后返回项目来源窗口。' : '选择后返回授权窗口，确认前不会授权。'}
          request={(directory) => hostId
            ? request<RemoteDirectory>('browse-host-directory', { hostId, directory })
            : request<RemoteDirectory>('browse-host-path', { directory, kind: 'directory' })}
          close={() => setPicker(false)}
          select={(selected) => {
            setPath(selected);
            setPicker(false);
          }}
        />
      )}
    </>
  );
}
