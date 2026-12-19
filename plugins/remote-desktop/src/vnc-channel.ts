import { VncWrites } from './vnc-writes';
import { remoteRequest, remoteResponse } from 'devkit:v1/remote';
import { lanRequest as send, type ConnectionSummary } from 'devkit:v1/connections';

const lanRequest=<T>(action:string, payload:unknown) =>
  send<T>('protocol-call',{slot:'vnc',action,payload});

function bytesToBase64(bytes: Uint8Array) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

// noVNC accepts a WebSocket-compatible ordered binary channel.
export class VncChannel {
  readyState = 'connecting';
  binaryType = 'arraybuffer';
  protocol = '';
  onopen = () => {};
  onmessage = (_event: { data: ArrayBuffer }) => {};
  onclose = (_event: { code: number; reason: string; wasClean: boolean }) => {};
  onerror = () => {};
  private id = '';
  private writes = new VncWrites(bytes => this.portal
    ? remoteRequest('lan-hosts', 'vnc-input', { id: this.id, data: bytesToBase64(bytes) }, this.controller.signal)
    : lanRequest('vnc-write', { id: this.id, data: bytes.slice().buffer }), error => this.fail(error));
  get bufferedAmount() { return this.writes.bufferedAmount; }
  get queueDelayMs() { return this.writes.queueDelayMs; }
  private controller = new AbortController();
  constructor(private hostId: string, private report: (message: string) => void, private portal = false) {}

  async connect() {
    try {
      if (this.portal) { await this.readPortal(); return; }
      const { id } = await lanRequest<{ id: string }>('vnc-open', { id: this.hostId });
      if (this.readyState === 'closed') { await lanRequest('vnc-close', { id }); return; }
      this.id = id;
      this.readyState = 'open';
      this.onopen();
      while (this.readyState === 'open') {
        const chunk = await lanRequest<ArrayBuffer | null>('vnc-read', { id });
        if (this.readyState !== 'open') break;
        if (chunk === null) { this.fail(new Error('VNC 服务端已关闭连接。')); break; }
        this.onmessage({ data: chunk });
      }
    } catch (error) { this.fail(error); }
  }

  readPassword() {
    if (this.portal || !this.id) return Promise.resolve('');
    return lanRequest<string>('vnc-password-read', { id: this.id });
  }

  savePassword(password: string) {
    if (this.portal || !this.id) throw new Error('请在桌面端保存 VNC 密码。');
    return lanRequest<ConnectionSummary[]>('vnc-password-save', { id: this.id, password });
  }

  private async readPortal() {
    const response = await remoteResponse('/api/lan-hosts/vnc-open', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: this.hostId }), signal: this.controller.signal,
    });
    this.id = response.headers.get('X-DevKit-Session') || '';
    if (!this.id || !response.body) throw new Error('VNC 显示通道不可用。');
    if (this.controller.signal.aborted) { void remoteRequest('lan-hosts', 'rdp-close', { id: this.id }, undefined, {keepalive:true}).catch(() => {}); return; }
    const reader = response.body.getReader();
    this.readyState = 'open';
    this.onopen();
    try {
      while (this.readyState === 'open') {
        const { done, value } = await reader.read();
        if (done) { this.fail(new Error('VNC 显示通道已关闭。')); break; }
        if (this.readyState === 'open') this.onmessage({ data: value.byteOffset === 0 && value.byteLength === value.buffer.byteLength
          && value.buffer instanceof ArrayBuffer ? value.buffer : value.slice().buffer });
      }
    } finally { reader.releaseLock(); }
  }

  send(bytes: Uint8Array) {
    if (this.readyState !== 'open') return;
    this.writes.send(bytes);
  }

  private fail(error: unknown) {
    if (this.readyState === 'closed') return;
    this.report((error as Error).message);
    this.close();
  }

  close() {
    if (this.readyState === 'closed') return;
    this.readyState = 'closed';
    this.writes.close();
    this.controller.abort();
    if (this.id) {
      const close = this.portal ? remoteRequest('lan-hosts', 'rdp-close', { id: this.id }, undefined, {keepalive:true}) : lanRequest('vnc-close', { id: this.id });
      void close.catch(() => {});
    }
    queueMicrotask(() => this.onclose({ code: 1000, reason: '', wasClean: true }));
  }
}
