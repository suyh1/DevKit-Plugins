import './display.css';
import SegmentedControl from 'devkit:v1/SegmentedControl';
import { DockButton, DockTools, SessionDock, SessionToolGroup } from 'devkit:v1/SessionDock';
import SessionClipboard from './SessionClipboard';
import { TextInput } from 'devkit:v1/TextControl';
import { useEffect, useRef, useState } from 'react';
import { Monitor } from 'lucide-react';
import { Field, Modal, ModalCancel } from 'devkit:v1/forms';
import { openRemoteDesktop } from './rdp-client';
import type { ConnectionSummary } from 'devkit:v1/connections';

export default function RemoteDesktop({
  host,
  close,
  direct,
  gateway = false,
}: {
  host: ConnectionSummary & { port?: number; displayPort?: number };
  close: () => void;
  direct: () => void;
  gateway?: boolean;
}) {
  const vnc = host.mode === 'vnc';
  const port = vnc || host.mode === 'rdp' ? host.port : host.displayPort;
  const address =
    host.address.includes(':') && !host.address.includes('://') && !host.address.startsWith('[')
      ? `[${host.address}]`
      : host.address;
  const [route, setRoute] = useState<'direct' | 'gateway'>(vnc && !gateway ? 'direct' : 'gateway');
  const terminal = useRef(false);
  const picker = useRef<HTMLInputElement>(null);
  const [drive, setDrive] = useState(false);
  const [original, setOriginal] = useState(false),
    [local, setLocal] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLElement>(null);
  const [maximized, setMaximized] = useState(false),
    [full, setFull] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const inputButton = useRef<HTMLButtonElement>(null);
  const restoring = useRef(false);
  function restore() {
    const surface = viewport.current?.querySelector<HTMLElement>('[tabindex]');
    (surface?.inert ? inputButton.current : surface)?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (full || maximized || restoring.current) restore();
    restoring.current = full || maximized;
  }, [full, maximized]);
  useEffect(() => {
    if (!maximized) return;
    function exit(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        setMaximized(false);
      }
    }
    window.addEventListener('keydown', exit);
    return () => window.removeEventListener('keydown', exit);
  }, [maximized]);
  const [remote, setRemote] = useState(''),
    [notice, setNotice] = useState('');
  const [limited, setLimited] = useState(false);
  useEffect(() => {
    const update = () => setFull(!!screen.current && document.fullscreenElement === screen.current);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  function resetScreen() {
    if (document.fullscreenElement === screen.current && screen.current) void document.exitFullscreen().catch(() => {});
    setDrive(false);
    setMaximized(false);
    setRemote('');
    setLimited(false);
    setNotice('');
    setLocal(false);
    setOriginal(false);
    terminal.current = false;
  }
  const session = useRef<ReturnType<typeof openRemoteDesktop> | null>(null);
  const [phase, setPhase] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [error, setError] = useState('');
  useEffect(() => () => session.current?.close(), []);

  useEffect(() => {
    if (phase !== 'idle' || !formRef.current) return;
    const field = formRef.current.querySelector<HTMLElement>(
      error ? '[name=password]' : '[name=username], .segmented-control button[aria-pressed=true]',
    );
    field?.focus({ preventScroll: true });
  }, [phase]);

  useEffect(() => {
    const input = picker.current;
    input?.addEventListener('cancel', restore);
    return () => input?.removeEventListener('cancel', restore);
  }, [phase, drive, local]);

  function disconnect() {
    session.current?.close();
    session.current = null;
    resetScreen();
    setPhase('idle');
  }

  return (
    <Modal
      title={`${vnc ? 'VNC' : '远程桌面'} · ${host.name}`}
      close={close}
      closeLabel="关闭远程桌面"
      icon={<Monitor size={18} />}
      className={phase === 'idle' ? 'lan-rdp-dialog' : 'lan-rdp-dialog lan-rdp-active'}
    >
      <form
        ref={formRef}
        hidden={phase !== 'idle'}
        className="lan-rdp-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (vnc && route === 'direct') {
            direct();
            return;
          }
          if (session.current || !viewport.current) return;
          const form = event.currentTarget,
            data = new FormData(form);
          const password = form.elements.namedItem('password') as HTMLInputElement;
          setError('');
          setPhase('connecting');
          session.current = openRemoteDesktop(
            viewport.current,
            host.id,
            {
              username: String(data.get('username') || ''),
              password: password.value,
              domain: String(data.get('domain') || ''),
              trustCertificate: data.has('trustCertificate'),
            },
            {
              resizeDesktop: !vnc,
              terminalShortcuts: () => vnc && terminal.current,
              onConnect: () => setPhase('connected'),
              onError: (message) => {
                session.current = null;
                resetScreen();
                setError(message);
                setPhase('idle');
              },
              onDrive: setDrive,
              onClipboard: setRemote,
              onLimited: () => setLimited(true),
              onNotice: setNotice,
            },
          );
          password.value = '';
        }}
      >
        {vnc && (
          <SegmentedControl
            label="VNC 连接方式"
            value={route}
            options={[
              { value: 'direct', label: '共享主机直连' },
              { value: 'gateway', label: 'guacd 网关' },
            ]}
            onChange={(value) => {
              setRoute(value);
              setError('');
            }}
          />
        )}
        <div className="lan-rdp-target">
          <small>目标主机</small>
          <code>
            {gateway ? host.address : address}
            {port ? (address.includes('://') ? ` · 桌面端口 ${port}` : ':' + port) : ''}
          </code>
          <small>启动方式</small>
          <strong>{route === 'direct' ? 'VNC · 共享主机直连' : (vnc ? 'VNC' : 'RDP') + ' · 共享主机网关'}</strong>
        </div>
        {!vnc && <p className="lan-rdp-hint">在当前工作区连接。系统客户端需从桌面端打开。</p>}
        {vnc && route === 'direct' && !window.crypto?.subtle && (
          <p className="lan-rdp-hint">普通 VNC 可直连。RA2ne 和 Apple 远程桌面认证需要 HTTPS 共享页，或使用支持该认证的 guacd 网关。</p>
        )}
        {vnc && route === 'gateway' && (
          <p className="lan-rdp-hint">需要共享主机配置支持目标认证方式的 guacd 网关。请在受信任的网络中输入凭据，建议使用 HTTPS 共享页。</p>
        )}
        {route === 'gateway' && (
          <>
            <div className="lan-rdp-account">
              <Field label={vnc ? 'VNC 用户名（选填）' : '远程桌面用户名'}>
                <TextInput name="username" data-modal-focus autoComplete="username" required={!vnc} maxLength={256} />
              </Field>
              {!vnc && (
                <Field label="域（可选）">
                  <TextInput name="domain" autoComplete="off" maxLength={256} />
                </Field>
              )}
            </div>
            <Field label={vnc ? 'VNC 密码' : '远程桌面密码'}>
              <TextInput name="password" type="password" autoComplete="current-password" maxLength={1024} />
            </Field>
            {!vnc && (
              <label className="lan-rdp-trust">
                <input name="trustCertificate" className="form-check" type="checkbox" />
                首次信任目标证书（用于自签名证书）
              </label>
            )}
          </>
        )}
        {error && (
          <p className="pc-error" role="alert">
            {error}
          </p>
        )}
        <footer className="pc-form-footer">
          <ModalCancel />
          <button className="run-button">
            {vnc ? (route === 'direct' ? '从共享主机直连 VNC' : '通过网关连接') : '进入远程桌面'}
          </button>
        </footer>
      </form>
      <section
        ref={screen}
        className={maximized ? 'lan-rdp-view lan-rdp-maximized' : 'lan-rdp-view'}
        hidden={phase === 'idle'}
        aria-label="远程桌面会话"
      >
        <SessionDock full={full || maximized}>
          <div className="lan-rdp-toolbar">
            {full || maximized ? <strong className="lan-gateway-name">{host.name}</strong> : null}
            <span role="status">{phase === 'connecting' ? '正在连接目标远程桌面…' : notice || '远程桌面已连接'}</span>
            <div>
              {phase === 'connected' && <span className="lan-input-mode">{local ? '本地输入' : '远端输入'}</span>}
              {phase === 'connected' && (
                <button
                  type="button"
                  ref={inputButton}
                  className="text-button"
                  aria-pressed={local}
                  onClick={() => {
                    session.current?.setLocalInput(!local);
                    setRemote('');
                    setLocal(!local);
                  }}
                >
                  {local ? '恢复远端输入' : '切回本地输入'}
                </button>
              )}
              {(full || maximized) && <DockButton panel="tools" />}
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  if (full) void document.exitFullscreen();
                  else if (maximized) setMaximized(false);
                  else if (document.fullscreenEnabled && screen.current)
                    void screen.current.requestFullscreen().catch(() => setMaximized(true));
                  else setMaximized(true);
                }}
              >
                {full || maximized ? '退出全屏' : '会话全屏'}
              </button>
            </div>
          </div>
          <DockTools inline={!full && !maximized}>
            <div className="lan-rdp-toolbar lan-gateway-tools">
              {phase === 'connected' && (
                <SessionToolGroup label="画面">
                  <button
                    type="button"
                    className="text-button"
                    aria-pressed={original}
                    onClick={() => {
                      session.current?.setOriginalSize(!original);
                      setOriginal(!original);
                      restore();
                    }}
                  >
                    {original ? '适配窗口' : '原始比例'}
                  </button>
                  <button type="button" className="text-button" onClick={() => session.current?.capture()}>
                    复制画面
                  </button>
                  <button type="button" className="text-button" onClick={() => session.current?.capture(true)}>
                    下载画面 PNG
                  </button>
                </SessionToolGroup>
              )}
              <SessionToolGroup label="远端输入">
                {vnc && phase === 'connected' && (
                  <label title="Ctrl+C 和 Ctrl+V 使用远端终端的复制粘贴快捷键">
                    <input
                      type="checkbox"
                      disabled={local}
                      defaultChecked={terminal.current}
                      onChange={(e) => {
                        terminal.current = e.target.checked;
                        viewport.current?.querySelector<HTMLElement>('[tabindex]')?.focus();
                      }}
                    />
                    终端复制粘贴
                  </label>
                )}
                <button
                  type="button"
                  className="text-button"
                  disabled={phase !== 'connected' || local}
                  onClick={() => session.current?.secureAttention()}
                >
                  发送 Ctrl+Alt+Del
                </button>
              </SessionToolGroup>
              {drive && !local && phase === 'connected' && (
                <SessionToolGroup label="文件">
                  <small>发往远端 DevKit 磁盘 · 远端放入 Download 可下载到本机</small>
                  <input
                    type="file"
                    aria-label="发送到远端 DevKit 磁盘"
                    ref={picker}
                    multiple
                    hidden
                    onChange={(event) => {
                      const files = Array.from(event.target.files || []);
                      event.target.value = '';
                      const current = session.current;
                      restore();
                      if (files.length)
                        void current?.sendFiles(files).catch((error) => {
                          if (current === session.current) setNotice(error.message);
                        });
                    }}
                  />
                  <button
                    type="button"
                    className="text-button"
                    title="远端文件资源管理器中的 DevKit 磁盘；将文件放进 Download 可下载到本机"
                    onClick={() => picker.current?.click()}
                  >
                    发送文件到远端
                  </button>
                </SessionToolGroup>
              )}
              <SessionToolGroup label="连接">
                <button type="button" className="secondary-button" onClick={disconnect}>
                  断开连接
                </button>
              </SessionToolGroup>
            </div>
            {!local && phase === 'connected' && (
              <SessionClipboard
                restore={restore}
                protocol={vnc ? 'web-vnc' : 'web-rdp'}
                limited={limited}
                remote={remote}
                send={(text) => {
                  if (!session.current) throw new Error('会话已断开。');
                  return session.current.paste(text);
                }}
              />
            )}
          </DockTools>
        </SessionDock>
        <div data-session-focus className="lan-rdp-viewport" data-original={original} data-local={local} ref={viewport} />
      </section>
    </Modal>
  );
}
