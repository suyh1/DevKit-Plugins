import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindRemoteClipboard, copyScreen, readSessionClipboard } from './remote-clipboard';
import type { ClipboardProtocol } from './clipboard-formats';

vi.mock('devkit:v1/connections', () => ({
  hasDesktopConnections: () => false,
  desktopPlatform: () => undefined,
  lanRequest: () => { throw Error('Unexpected desktop request'); },
}));

const click = vi.fn();
const createURL = vi.fn(() => 'blob:fixture');
const execCommand = vi.fn(() => false);
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('HTMLElement', class {});
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    activeElement: null, hasFocus: () => true, execCommand,
    createElement: () => ({ click, select() {}, remove() {}, style: {}, setAttribute() {} }),
    body: { appendChild() {} },
  }));
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('URL', { createObjectURL: createURL, revokeObjectURL: vi.fn() });
});
afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function webSession(protocol: ClipboardProtocol = 'desktop-vnc') {
  let enabled = true, visible = true;
  const viewport = Object.assign(new EventTarget(), { getClientRects: () => visible ? [{}] : [], contains: () => true });
  const opts = {
    protocol, enabled: () => enabled, onText: vi.fn(), onImage: vi.fn(), onLimited: vi.fn(),
    sendText: vi.fn(), sendFiles: vi.fn(), notice: vi.fn(), key: vi.fn(),
  };
  const clipboard = bindRemoteClipboard(viewport as unknown as HTMLElement, opts);
  const interact = () => viewport.dispatchEvent(new Event('pointerdown'));
  return { ...opts, clipboard, interact, disable: () => { enabled = false; }, hide: () => { visible = false; } };
}

describe('Session-scoped browser clipboard', () => {
  it.each(['desktop-vnc', 'web-vnc', 'web-rdp'] as const)('keeps HTTP text usable in %s without issuing remote keys', async protocol => {
    const s = webSession(protocol);
    await expect(readSessionClipboard()).rejects.toThrow('粘贴');
    await s.clipboard.receive('before focus');
    expect(s.onText).toHaveBeenCalledWith('before focus');
    expect(execCommand).not.toHaveBeenCalled();
    s.interact();
    await s.clipboard.receive('远端文本');
    expect(s.onText).toHaveBeenLastCalledWith('远端文本');
    expect(s.onLimited).toHaveBeenCalledOnce();
    expect(s.notice).toHaveBeenCalledWith(expect.stringContaining('文本剪贴板'));
    s.clipboard.sendManual('local');
    expect(s.sendText).toHaveBeenCalledWith('local', expect.any(Function));
    expect(s.key).not.toHaveBeenCalled();
    await s.clipboard.receive('local');
    expect(s.onText).toHaveBeenCalledTimes(2);
    expect(() => s.clipboard.sendManual('x'.repeat(4 * 1024 * 1024 + 1))).toThrow(/MiB|KiB/);
    s.disable();
    expect(() => s.clipboard.sendManual('no')).toThrow();
    await s.clipboard.receive('no');
    expect(s.onText).toHaveBeenCalledTimes(2);
    expect(s.sendText).toHaveBeenCalledOnce();
    s.clipboard.dispose();
  });

  it('does not leak data to a hidden session or after disposal', async () => {
    const s = webSession();
    s.interact(); s.hide();
    await s.clipboard.receive('secret');
    expect(s.onText).not.toHaveBeenCalled();
    expect(() => s.clipboard.sendManual('no')).toThrow();
    s.clipboard.dispose();
    expect(() => s.clipboard.sendManual('no')).toThrow();
    expect(s.sendText).not.toHaveBeenCalled();
  });

  it('offers a PNG on failed image writes without starting an unsolicited download', async () => {
    const s = webSession();
    const png = new Blob(['png'], { type: 'image/png' });
    s.interact();
    await s.clipboard.receiveImage(async () => png);
    expect(s.onImage).toHaveBeenLastCalledWith(png);
    expect(s.notice).toHaveBeenCalledWith(expect.stringContaining('下载 PNG'));
    expect(click).not.toHaveBeenCalled();
    await s.clipboard.receive('new');
    expect(s.onImage).toHaveBeenLastCalledWith(null);
    const delayed = s.clipboard.receiveImage(async () => png);
    s.clipboard.reset();
    await delayed;
    expect(s.onImage).toHaveBeenLastCalledWith(null);
    s.clipboard.dispose();
  });

  it('supports automatic writes, explicit screen download and the denied-write fallback', async () => {
    const s = webSession();
    const png = new Blob(['png'], { type: 'image/png' });
    const writeText = vi.fn();
    const write = vi.fn();
    vi.stubGlobal('ClipboardItem', class {});
    vi.stubGlobal('navigator', { clipboard: { writeText, write, readText: async () => 'local' } });
    s.interact();
    expect(await readSessionClipboard()).toBe('local');
    await s.clipboard.receive('from remote');
    expect(writeText).toHaveBeenCalledWith('from remote');
    expect(s.onLimited).not.toHaveBeenCalled();
    await s.clipboard.receiveImage(async () => png);
    expect(write).toHaveBeenCalledOnce();
    expect(s.onImage).not.toHaveBeenCalledWith(png);
    await copyScreen(Promise.resolve(png), s.notice, true);
    expect(write).toHaveBeenCalledOnce();
    expect(createURL).toHaveBeenCalledWith(png);
    expect(click).toHaveBeenCalledOnce();
    write.mockRejectedValueOnce(Error('denied'));
    await copyScreen(Promise.resolve(png), s.notice);
    expect(click).toHaveBeenCalledTimes(2);
    expect(s.notice).toHaveBeenLastCalledWith(expect.stringContaining('改为下载 PNG'));
    s.clipboard.dispose();
  });
});
