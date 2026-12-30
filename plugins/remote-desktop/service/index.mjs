import { spawn } from 'node:child_process';
import path from 'node:path';
import { fail } from 'devkit:service';
import { createRdpSessions } from './lan-rdp.mjs';
import { createVncSockets } from './lan-vnc.mjs';
export { createRdpSessions, createVncSockets };

export function clientEndpoint(lan,id) {
  const {address,port,protocol}=lan.displayTarget(id,'rdp');
  if(protocol && protocol!=='rdp') throw Error('请选择支持本机客户端的连接。');
  return (address.includes(':') ? '['+address+']' : address)+':'+port;
}

export async function open({ managers, plugins }) {
  const lan = managers.lan();
  const rdpSessions = createRdpSessions(process.env, plugins);
  const sockets = createVncSockets(lan.displayHosts.find, lan.displayHosts, plugins);
  return {
    release: token => rdpSessions.release(token),
    invalidate: () => sockets.invalidate(),
    disconnect: () => sockets.close(),
    async close() { rdpSessions.close(); await sockets.close(); },
    async local(action, value) {
      if (action === 'open-rdp') {
        const linux = process.platform === 'linux';
        const mac = process.platform === 'darwin';
        if (!linux && !mac && process.platform !== 'win32') throw new Error('当前平台不支持打开系统 RDP 客户端。');
        const endpoint = clientEndpoint(lan,value?.id);
        const executable = linux ? 'remmina' : mac ? 'open' : path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'mstsc.exe');
        const args = linux ? ['-c', `rdp://${endpoint}`] : mac ? [`rdp://full%20address=s:${endpoint}`] : [`/v:${endpoint}`, '/f'];
        await new Promise((resolve, reject) => {
          const child = spawn(executable, args, { detached: true, stdio: 'ignore' });
          child.once('error', error => reject(new Error(linux ? '无法打开 Remmina，请安装 Remmina 及其 RDP 插件。' : mac ? '无法打开系统 RDP 客户端，请安装 Windows App（Microsoft Remote Desktop）。' : `无法打开 Windows 远程桌面：${error.message}`)));
          if (mac) child.once('exit', code => code === 0 ? resolve() : reject(new Error('未找到可用的 macOS RDP 客户端，请安装 Windows App（Microsoft Remote Desktop）。')));
          else child.once('spawn', () => { child.unref(); resolve(); });
        });
        return true;
      }
      return sockets.request(action, value);
    },
    async shared(action, payload, { coordinator, access, file, token, sessionStream, manage, ensureCurrentSession, remoteAdmin }) {
      if (action === 'rdp-file-upload') {
        if (!access.rdp) fail(403, '未授予远程桌面权限。');
        return rdpSessions.upload(payload, file, token);
      }
      if (action === 'rdp-clipboard') return rdpSessions.clipboard(payload, token);
      if (action === 'vnc-input') return rdpSessions.vncInput(payload, token);
      if (action === 'rdp-input') return rdpSessions.input(payload, token);
      if (action === 'rdp-close') return rdpSessions.disconnect(payload, token);
      if (action === 'rdp-open' || action === 'vnc-open') {
        if (!sessionStream) fail(400, '缺少远程桌面显示通道。');
        const target = coordinator.displayTarget(payload?.id,action==='vnc-open'?'vnc':'rdp');
        const hostId = payload.id;
        return manage(token, session => rdpSessions.open(target, payload, { token, stream: sessionStream, direct: action === 'vnc-open', allowFiles: access.files && access.terminal, remoteAdmin: remoteAdmin === true, verify() {
          if (session.closed) fail(401, '请先登录共享工作台。');
          ensureCurrentSession();
          const current = coordinator.displayTarget(hostId,action==='vnc-open'?'vnc':'rdp');
          if (target.address !== current.address || target.port !== current.port || target.protocol !== current.protocol) fail(409, '远程桌面目标已更新，请重新连接。');
        } }));
      }
      fail(404, '接口不存在。');
    },
  };
}
