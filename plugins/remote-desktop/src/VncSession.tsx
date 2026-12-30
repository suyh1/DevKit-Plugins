import { TextInput } from 'devkit:v1/TextControl';
import FloatingDetails from 'devkit:v1/FloatingDetails';
import { createPortal } from 'react-dom';
import { SessionTools, SessionToolGroup } from 'devkit:v1/SessionDock';
import { useEffect, useRef, useState } from 'react';
import RFB from './vnc-rfb';
import { dibToPng, pngToDib } from './vnc-bitmap';
import type { ConnectionSummary } from 'devkit:v1/connections';
import { VncChannel } from './vnc-channel';
import SegmentedControl from 'devkit:v1/SegmentedControl';

import { bindRemoteClipboard, copyScreen } from './remote-clipboard';
import SessionClipboard from './SessionClipboard';
import RemoteDesktop from './RemoteDesktop';

const fieldLabels: Record<string, string> = { username: '用户名', password: 'VNC 密码', target: '目标' };
type DisplayProps = {
  id: string;
  name?: string;
  endpoint?: string;
  portal?: boolean;
  fullscreen?: boolean;
  summaryTarget?: HTMLElement | null;
  onHostsChanged: (hosts: ConnectionSummary[]) => void;
  onConnectionState?: (state: 'connected' | 'connecting' | 'failed' | 'disconnected') => void;
};
export default function VncSession({
  id,
  name = 'VNC',
  endpoint,
  portal = false,
  fullscreen,
  summaryTarget,
  onHostsChanged,
  onConnectionState,
}: DisplayProps) {
  const submitCredentials = useRef<(values: Record<string, string>, remember: boolean) => void>(() => {});
  const savedPassword = useRef('');
  const viewport = useRef<HTMLDivElement>(null),
    client = useRef<RFB | undefined>(undefined);
  const [running, setRunning] = useState(true);
  const resumeDeadline = useRef<() => void>(() => {});
  const [connected, setConnected] = useState(false),
    [message, setMessage] = useState('');
  const [fields, setFields] = useState<string[]>([]),
    [fingerprint, setFingerprint] = useState('');
  const [scale, setScale] = useState(true),
    [viewOnly, setViewOnly] = useState(false);
  const [terminal, setTerminal] = useState(false);
  const [percent, setPercent] = useState<number>();
  const [failed, setFailed] = useState(false);
  const [secureAuth, setSecureAuth] = useState(false);
  const [gateway, setGateway] = useState(false);
  const [remote, setRemote] = useState('');
  const [limited, setLimited] = useState(false);
  const [image, setImage] = useState<Blob | null>(null);
  const report = useRef(onConnectionState);
  report.current = onConnectionState;
  useEffect(() => {
    report.current?.(connected ? 'connected' : running ? 'connecting' : failed ? 'failed' : 'disconnected');
  }, [connected, running, failed]);
  useEffect(() => {
    const canvas = viewport.current?.querySelector('canvas');
    if (!canvas || !connected || !running) return;
    const observer = new ResizeObserver(() => {
      const width = canvas.getBoundingClientRect().width;
      if (width && canvas.width) setPercent(Math.round((width * 100) / canvas.width));
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [connected, running, scale]);
  // The RFB event can arrive a frame before React reveals the canvas.
  // Transfer focus after the visible tree commits and leave any new editor alone.
  useEffect(() => {
    if (!connected || !running) return;
    const frame = requestAnimationFrame(() => {
      const screen = viewport.current;
      const focus = document.activeElement;
      if (!screen?.getClientRects().length || screen.closest('[inert]')) return;
      const panel = screen.closest('[data-session-panel]');
      // Older hosts still use tab panels and have no session-state callback.
      const mayFocus = panel ? focus === document.body || focus === panel || screen.contains(focus)
        : !focus?.closest('dialog, .lan-session-dock, input, textarea, select');
      if (mayFocus) client.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [connected, running]);
  const shortcuts = useRef<ReturnType<typeof bindRemoteClipboard> | undefined>(undefined);
  const options = useRef({ scale, viewOnly, terminal });
  options.current = { scale, viewOnly, terminal };
  useEffect(() => {
    if (!running || !viewport.current) return;
    let disposed = false,
      failure = '';
    savedPassword.current = '';
    setFailed(false);
    setSecureAuth(false);
    setLimited(false);
    setRemote('');
    setImage(null);
    setMessage('正在连接 VNC…');
    setFields([]);
    setFingerprint('');
    setConnected(false);
    const channel = new VncChannel(
      id,
      (message) => {
        failure ||= message;
      },
      portal,
    );
    const rfb = new RFB(viewport.current, channel);
    client.current = rfb;
    rfb.showDotCursor = true;
    rfb.scaleViewport = options.current.scale;
    rfb.viewOnly = options.current.viewOnly;
    let ready = false,
      disconnected = false;
    let pendingPassword = '',
      triedSavedPassword = false;
    submitCredentials.current = (values, remember) => {
      pendingPassword = remember && values.password !== savedPassword.current ? values.password || '' : '';
      deadline();
      rfb.sendCredentials(values);
      setFields([]);
      setMessage('正在验证凭据…');
    };
    function persistPassword(password: string) {
      return channel
        .savePassword(password)
        .then((hosts) => {
          onHostsChanged(hosts);
          return true;
        })
        .catch((error) => {
          if (!disposed && !disconnected) setMessage('更新已保存的 VNC 密码失败：' + error.message);
          return false;
        });
    }
    const clipboard = bindRemoteClipboard(viewport.current, {
      enabled: () => ready && !disposed && !rfb.viewOnly,
      // Direct portal connections use the same RFB limits as desktop VNC.
      protocol: 'desktop-vnc',
      onText: portal ? setRemote : undefined,
      onImage: portal ? setImage : undefined,
      onLimited: portal ? () => setLimited(true) : undefined,
      terminalShortcuts: () => options.current.terminal,
      prepareChord: ({ releaseMeta }) => rfb.prepareClipboardChord(releaseMeta),
      isModifierDown: (code) => rfb.isRemoteKeyDown(code),
      async sendFiles(files, usable) {
        if (files.length !== 1 || files[0].type !== 'image/png')
          throw new Error('VNC 文件剪贴板未标准化，请使用 SFTP 或 FTP 会话传文件。');
        if (!usable()) return false;
        const dib = await pngToDib(files[0]);
        if (!usable()) return false;
        rfb.clipboardPasteDib(dib, usable);
        return true;
      },
      sendText: (text, usable) => rfb.clipboardPasteFrom(text, usable),
      key: (symbol, code, down) => rfb.sendKey(symbol, code, down),
      notice: (message) => setMessage(message || 'VNC 已连接'),
    });
    shortcuts.current = clipboard;
    let timer: ReturnType<typeof setTimeout>;
    function deadline() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        failure = 'VNC 握手超时，请检查服务和端口。';
        rfb.disconnect();
      }, 20000);
    }
    resumeDeadline.current = deadline;
    deadline();
    rfb.addEventListener('connect', async () => {
      clearTimeout(timer);
      if (!disposed) {
        const password = pendingPassword;
        pendingPassword = '';
        savedPassword.current = '';
        ready = true;
        setConnected(true);
        if (password) setMessage('VNC 已连接，正在保存此设备的登录凭据…');
        const saved = !password || (await persistPassword(password));
        if (disposed || disconnected) return;
        if (saved) setMessage('VNC 已连接');
      }
    });
    rfb.addEventListener('protocolerror', (event) => {
      console.warn('VNC protocol error:', (event as CustomEvent).detail);
    });
    rfb.addEventListener('clipboard', (event) => {
      const value = (event as CustomEvent).detail.text;
      if (!disposed && typeof value === 'string') void clipboard.receive(value);
    });
    rfb.addEventListener('clipboardimage', (event) => {
      void clipboard.receiveImage(() => dibToPng((event as CustomEvent).detail));
    });
    rfb.addEventListener('clipboarderror', (event) => {
      if (!disposed) {
        clipboard.cancelCopy();
        setMessage((event as CustomEvent).detail);
      }
    });
    rfb.addEventListener('credentialsrequired', async (event) => {
      clearTimeout(timer);
      const types = (event as CustomEvent).detail.types as string[];
      let prompt = '目标要求登录';
      if (!portal && types.includes('password')) {
        try {
          const password = await channel.readPassword();
          if (disposed) return;
          savedPassword.current = password;
          if (password && types.length === 1 && !triedSavedPassword) {
            triedSavedPassword = true;
            submitCredentials.current({ password }, false);
            return;
          }
        } catch {
          prompt = '无法读取已保存的密码，请输入 VNC 凭据。';
        }
      }
      if (!disposed) {
        setFields(types);
        setMessage(prompt);
      }
    });
    function requireSecureAuth(method: string) {
      if (disposed || disconnected) return;
      clearTimeout(timer);
      failure = method + ' 认证需要浏览器的安全加密接口。请通过 HTTPS 重新打开共享页，或选择支持该认证的 guacd 网关。';
      setSecureAuth(true);
    }
    rfb.addEventListener('secureauthrequired', event => requireSecureAuth((event as CustomEvent<string>).detail));
    rfb.addEventListener('serververification', async (event) => {
      clearTimeout(timer);
      if (!window.crypto?.subtle) {
        requireSecureAuth('RA2ne');
        rfb.disconnect();
        return;
      }
      try {
        const hash = await window.crypto.subtle.digest('SHA-256', (event as CustomEvent).detail.publickey);
        if (!disposed && !disconnected) {
          setFingerprint(Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join(':'));
          setMessage('请与管理员核对服务器公钥的 SHA-256 指纹');
        }
      } catch {
        if (disposed || disconnected) return;
        failure = '无法计算服务器公钥的 SHA-256 指纹，已终止验证。请检查浏览器安全设置或选择支持该认证的 guacd 网关。';
        setSecureAuth(true);
        rfb.disconnect();
      }
    });
    rfb.addEventListener('securityfailure', (event) => {
      if (disposed) return;
      failure = (event as CustomEvent).detail.reason || 'VNC 认证失败，请检查凭据。';
      if (triedSavedPassword) {
        persistPassword('');
        failure += ' 请重新连接并输入密码。';
      }
    });
    rfb.addEventListener('disconnect', (event) => {
      disconnected = true;
      ready = false;
      clipboard.reset();
      if (!disposed) {
        setMessage(
          failure ||
            ((event as CustomEvent).detail.clean ? 'VNC 会话已断开' : 'VNC 连接失败，请检查目标端口、认证方式和服务状态。'),
        );
        setFailed(!!failure || !(event as CustomEvent).detail.clean);
        setRemote('');
        setImage(null);
        setConnected(false);
        setRunning(false);
      }
    });
    void channel.connect();
    return () => {
      disposed = true;
      pendingPassword = '';
      savedPassword.current = '';
      submitCredentials.current = () => {};
      clipboard.dispose();
      shortcuts.current = undefined;
      clearTimeout(timer);
      if (!disconnected) rfb.disconnect();
      channel.close();
      client.current = undefined;
    };
  }, [id, running, portal, onHostsChanged]);
  useEffect(() => {
    if (client.current) {
      client.current.scaleViewport = scale;
      client.current.viewOnly = viewOnly;
      if (viewOnly) {
        shortcuts.current?.reset();
        setRemote('');
        setImage(null);
      }
    }
  }, [scale, viewOnly]);

  function stop() {
    setFailed(false);
    setRunning(false);
    setConnected(false);
    setMessage('已断开连接');
    setRemote('');
    setImage(null);
    setFingerprint('');
    setFields([]);
  }
  function focusScreen() {
    client.current?.focus({ preventScroll: true });
  }
  function closeTools(el: HTMLElement) {
    const details = el.closest('details');
    if (details) details.open = false;
    focusScreen();
  }
  function capture(el: HTMLElement, download = false) {
    const rfb = client.current;
    if (rfb) void copyScreen(
      new Promise((resolve, reject) => rfb.toBlob((blob) => (blob ? resolve(blob) : reject()), 'image/png')),
      message => { if (client.current === rfb) setMessage(message); },
      download,
    );
    closeTools(el);
  }
  const tools = (
    <>
      <SessionToolGroup label="画面">
        <button
          type="button"
          className="text-button"
          onClick={(event) => capture(event.currentTarget)}
        >
          复制画面
        </button>
        {portal && <button type="button" className="text-button" onClick={(event) => capture(event.currentTarget, true)}>
          下载画面 PNG
        </button>}
      </SessionToolGroup>
      <SessionToolGroup label="远端输入">
        {viewOnly ? <small>仅查看，远端输入已停用</small> :
          <small>剪贴板可发送文本或单张 PNG。传文件请使用已授权的 SFTP 或 FTP 会话。</small>}
        <label title="把 Ctrl+C 和 Ctrl+V 转为远端终端使用的 Ctrl+Shift+C 和 Ctrl+Shift+V">
          <input
            type="checkbox"
            className="form-check"
            checked={terminal}
            disabled={viewOnly}
            onChange={(event) => {
              setTerminal(event.target.checked);
              closeTools(event.currentTarget);
            }}
          />
          终端复制粘贴
        </label>
        <button
          type="button"
          disabled={viewOnly}
          className="text-button"
          onClick={(event) => {
            client.current?.sendCtrlAltDel();
            closeTools(event.currentTarget);
          }}
        >
          发送 Ctrl+Alt+Del
        </button>
      </SessionToolGroup>
    </>
  );
  return (
    <div className="lan-vnc-session">
      {fullscreen &&
        summaryTarget &&
        createPortal(
          <span>
            {!running
              ? '已断开'
              : !connected
                ? '正在连接'
                : (viewOnly ? '仅查看' : '可控制') + (percent ? ' · ' + percent + '%' : '')}
          </span>,
          summaryTarget,
        )}
      <SessionTools>
        <div className="lan-terminal-message lan-vnc-tools">
          <span role="status">{message}</span>
          {running && connected && (
            <>
              <SessionToolGroup label="当前画面">
                <SegmentedControl
                  label="远端控制"
                  value={viewOnly ? 'view' : 'control'}
                  options={[
                    { value: 'control', label: '可控制' },
                    { value: 'view', label: '仅查看' },
                  ]}
                  onChange={(value) => setViewOnly(value === 'view')}
                />
                <SegmentedControl
                  label="桌面缩放"
                  value={scale ? 'fit' : 'original'}
                  options={[
                    { value: 'fit', label: '适应窗口' },
                    { value: 'original', label: '原始大小' },
                  ]}
                  onChange={(value) => setScale(value === 'fit')}
                />
                <span className="lan-vnc-scale" aria-label="画面比例">
                  {percent ? percent + '%' : '—'}
                </span>
              </SessionToolGroup>
              {fullscreen ? (
                tools
              ) : (
                <FloatingDetails
                  className="lan-vnc-menu"
                  panelTitle="VNC 会话工具"
                  onToggle={(event) => {
                    if (!event.currentTarget.open && event.currentTarget.contains(document.activeElement)) focusScreen();
                  }}
                >
                  <summary>会话工具</summary>
                  {tools}
                </FloatingDetails>
              )}
            </>
          )}
          <SessionToolGroup label="连接">
            {portal && secureAuth && !running && (
              <button type="button" className="text-button" onClick={() => setGateway(true)}>
                改用 guacd 网关
              </button>
            )}
            {running ? (
              <button type="button" className="text-button" onClick={stop}>
                断开连接
              </button>
            ) : (
              <button type="button" className="secondary-button" onClick={() => setRunning(true)}>
                重新连接
              </button>
            )}
          </SessionToolGroup>
        </div>
        {portal && running && connected && !viewOnly && (
          <SessionClipboard
            protocol="desktop-vnc"
            limited={limited}
            remote={remote}
            image={image}
            clearImage={() => setImage(null)}
            restore={focusScreen}
            send={text => {
              if (!shortcuts.current) throw new Error('会话已断开。');
              return shortcuts.current.sendManual(text);
            }}
          />
        )}
      </SessionTools>
      {gateway && portal && !running && (
        <RemoteDesktop
          gateway
          host={{ id, name, address: endpoint || name, mode: 'vnc' }}
          close={() => setGateway(false)}
          direct={() => { setGateway(false); setRunning(true); }}
        />
      )}
      {running && fields.length > 0 && (
        <form
          className="lan-vnc-login"
          aria-label="VNC 登录"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const values = new FormData(form);
            submitCredentials.current(
              Object.fromEntries(fields.map((name) => [name, String(values.get(name) || '')])),
              values.has('remember'),
            );
            form.reset();
          }}
        >
          <h3>{name}</h3>
          {endpoint && <code>{endpoint}</code>}
          {fields.map((name) => (
            <label className="lan-field" key={name}>
              {fieldLabels[name] || name}
              <TextInput
                autoFocus={name === fields[0]}
                name={name}
                defaultValue={name === 'password' ? savedPassword.current : ''}
                type={name === 'password' ? 'password' : 'text'}
                autoComplete={name === 'password' ? 'current-password' : 'off'}
                maxLength={1024}
              />
            </label>
          ))}
          {!portal && fields.includes('password') && (
            <label className="lan-vnc-remember">
              <input className="form-check" type="checkbox" name="remember" />
              在此设备记住密码
            </label>
          )}
          <footer>
            <button type="button" className="text-button" onClick={stop}>
              取消
            </button>
            <button className="run-button">登录</button>
          </footer>
        </form>
      )}
      {running && fingerprint && (
        <section
          className="lan-vnc-login"
          aria-label="核对服务器公钥"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              event.preventDefault();
              stop();
            }
          }}
        >
          <h3>{name}</h3>
          {endpoint && <code>{endpoint}</code>}
          <strong>SHA-256 指纹</strong>
          <code className="lan-vnc-fingerprint">{fingerprint}</code>
          <footer>
            <button type="button" className="text-button" autoFocus onClick={stop}>
              取消
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                resumeDeadline.current();
                client.current?.approveServer();
                setFingerprint('');
                setMessage('正在验证…');
              }}
            >
              信任本次连接
            </button>
          </footer>
        </section>
      )}
      <div ref={viewport} data-session-focus className="lan-vnc-screen" hidden={!running || !connected} />
    </div>
  );
}
