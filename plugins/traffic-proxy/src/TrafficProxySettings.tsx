import { useState, useRef } from 'react';
import { Save, Trash2 } from 'lucide-react';
import { Modal, ModalCancel } from 'devkit:v1/forms';
import { useConfirmation } from 'devkit:v1/Confirmation';
import { opsRequest } from 'devkit:v1/operations';
import { MotionButton } from 'devkit:v1/Motion';
import type { ProxyProfile, ProxyState } from './TrafficProxyWorkspace';

function draftFor(profile?: ProxyProfile) {
  return profile
    ? { name: profile.name, ...profile.config }
    : { name: '', listenHost: '127.0.0.1', port: 0, targetOrigin: 'http://127.0.0.1:8080', stripPrefix: '' };
}

export default function ProxySettings({
  state,
  canEdit,
  canControl,
  close,
  onSaved,
}: {
  state: ProxyState;
  canEdit: boolean;
  canControl: boolean;
  close: () => void;
  onSaved: (state: ProxyState, message: string) => void;
}) {
  const picker = useRef<HTMLSelectElement>(null);
  const [id, setId] = useState(state.proxyId);
  const profile = state.proxies.find((p) => p.id === id);
  const [draft, setDraft] = useState(() => draftFor(profile));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const confirm = useConfirmation();
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftFor(profile));

  async function choose(nextId: string) {
    const target = state.proxies.find((p) => p.id === nextId);
    if (
      dirty &&
      !(await confirm({
        title: '放弃未保存的代理设置？',
        context: draft.name || profile?.name || '新代理',
        detail: '将载入「' + (target?.name || '新增代理') + '」的设置，当前修改不会保存。',
        confirm: '放弃更改',
        cancel: '继续编辑',
      }))
    ) {
      requestAnimationFrame(() => picker.current?.focus());
      return;
    }
    setId(nextId);
    setDraft(draftFor(state.proxies.find((p) => p.id === nextId)));
    setError('');
  }

  async function submit(remove = false) {
    if (
      remove &&
      !(await confirm({
        title: '删除代理？',
        context: profile?.name,
        detail: '监听　终止该代理的运行。\n故障规则　移除该代理的规则。\n抓包　删除此代理的流量记录和共享标记。',
        confirm: '删除代理',
        cancel: '取消',
      }))
    )
      return;
    setBusy(true);
    setError('');
    try {
      const action = remove ? 'remove-proxy' : id ? 'save-config' : 'create-proxy';
      const next = await opsRequest<ProxyState>('traffic-proxy', action, { ...draft, proxyId: id, view: 'list' });
      onSaved(next, remove ? '代理已删除。' : '代理设置已保存。');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={id ? '代理管理' : '新增代理'}
      className="traffic-settings"
      closeLabel="关闭代理管理"
      close={close}
      busy={busy}
      draft={dirty}
      wide
      footer={
        <footer>
          {canEdit && profile && (!profile.running || canControl) && (
            <button className="text-button" onClick={() => void submit(true)}>
              <Trash2 size={14} />
              删除代理
            </button>
          )}
          <ModalCancel>{canEdit ? '取消' : '关闭'}</ModalCancel>
          {canEdit && (
            <MotionButton className="run-button" busy={busy} onClick={() => void submit()}>
              <Save size={14} />
              {id ? '保存设置' : '创建代理'}
            </MotionButton>
          )}
        </footer>
      }
    >
      <div className="ops-form-grid">
        <label className="ops-field full">
          选择代理
          <select ref={picker} disabled={busy} value={id} onChange={(e) => void choose(e.target.value)}>
            {state.proxies.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.running ? '运行中' : '已停止'}
                {p.port ? ' :' + p.port : ''}
              </option>
            ))}
            {canEdit && <option value="">＋ 新增代理</option>}
          </select>
        </label>
        {(canEdit || profile) && (
          <>
            <label className="ops-field full">
              代理名称
              <input
                readOnly={!canEdit}
                maxLength={80}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <h3 className="full">监听</h3>
            {profile?.running && (
              <div className="traffic-address full">
                <strong>当前运行地址</strong>
                <code>{profile.addresses.join(' · ')}</code>
              </div>
            )}
            <label className="ops-field">
              监听网卡
              <select
                disabled={!canEdit}
                value={draft.listenHost}
                onChange={(e) => setDraft({ ...draft, listenHost: e.target.value })}
              >
                <option value="127.0.0.1">仅本机 (127.0.0.1)</option>
                <option value="0.0.0.0">局域网开放 (0.0.0.0)</option>
              </select>
            </label>
            <label className="ops-field">
              代理端口（0 为自动分配）
              <input
                type="number"
                min="0"
                max="65535"
                readOnly={!canEdit}
                value={draft.port}
                onChange={(e) => setDraft({ ...draft, port: Number(e.target.value) })}
              />
            </label>
            {profile?.running && canEdit && (
              <small className="full traffic-body-note">更改网卡或监听端口后，重启此代理生效。</small>
            )}
            <h3 className="full">转发目标</h3>
            <label className="ops-field full">
              上游目标地址
              <input
                readOnly={!canEdit}
                value={draft.targetOrigin}
                onChange={(e) => setDraft({ ...draft, targetOrigin: e.target.value })}
              />
            </label>
            <label className="ops-field full">
              移除路径前缀
              <input
                readOnly={!canEdit}
                value={draft.stripPrefix}
                placeholder="可选，如 /api"
                onChange={(e) => setDraft({ ...draft, stripPrefix: e.target.value })}
              />
            </label>
          </>
        )}
        {error && (
          <div className="full ops-banner-note" data-tone="error" role="alert">
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
}
