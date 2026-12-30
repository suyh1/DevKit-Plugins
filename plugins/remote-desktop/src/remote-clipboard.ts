import { lanRequest, hasDesktopConnections, desktopPlatform } from 'devkit:v1/connections';

import { checkText, type ClipboardProtocol } from './clipboard-formats';

type PasteContent = { kind: 'text'; text: string } | { kind: 'files'; files?: File[] } | { kind: 'png'; bytes: ArrayBuffer };

export async function writeSessionImage(blob: Blob) {
  if (hasDesktopConnections()) return lanRequest('clipboard-write-image', await blob.arrayBuffer());
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('浏览器不支持写入图片。');
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function copyScreen(png: Promise<Blob>, notice: (message: string) => void, download = false) {
  try {
    if (!download) {
      try {
        if (!hasDesktopConnections() && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined')
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
        else await writeSessionImage(await png);
        notice('远端画面已复制到本机。');
        return;
      } catch { /* A user-requested screen capture can still be saved as PNG. */ }
    }
    downloadBlob(await png, '远端画面.png');
    notice(download ? '已提交画面 PNG 下载。' : '无法复制画面，已改为下载 PNG。');
  } catch { notice('无法读取或下载当前画面。'); }
}

export async function readSessionClipboard(): Promise<string> {
  if (hasDesktopConnections()) return lanRequest<string>('clipboard-read');
  if (!navigator.clipboard?.readText) throw new Error('请在输入框中粘贴本机文本。');
  return navigator.clipboard.readText();
}

// LAN HTTP pages can write during a recent user gesture through the native copy event.
function copyWithEvent(text: string, onTemporaryFocus?: (active: boolean) => void) {
  if (typeof document.execCommand !== 'function') return false;
  let written = false;
  function copy(event: ClipboardEvent) {
    if (!event.clipboardData) return;
    event.preventDefault();
    event.clipboardData.setData('text/plain', text);
    written = true;
  }
  document.addEventListener('copy', copy, true);
  try {
    if (document.execCommand('copy') && written) return true;
    // Some browsers require an active text selection before execCommand('copy') fires the copy event.
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const area = document.createElement('textarea');
    area.value = text;
    area.readOnly = true;
    area.setAttribute('aria-hidden', 'true');
    area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none;';
    onTemporaryFocus?.(true);
    try {
      document.body.appendChild(area);
      area.select();
      return document.execCommand('copy') && written;
    } finally {
      area.remove();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
      onTemporaryFocus?.(false);
    }
  } catch { return false; }
  finally { document.removeEventListener('copy', copy, true); }
}

function isMacHost() {
  return desktopPlatform() === 'darwin' || /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

function clipboardLetter(event: KeyboardEvent): 'c' | 'v' | null {
  const letter = event.key.toLowerCase();
  if (letter === 'c' || letter === 'v') return letter;
  if (!event.isComposing && (event.key === 'Process' || event.key === 'Unidentified')) {
    if (event.code === 'KeyC') return 'c';
    if (event.code === 'KeyV') return 'v';
  }
  return null;
}

type Options = {
  protocol: ClipboardProtocol;
  sendLongText?: (text: string, usable: () => boolean) => Promise<void>;
  sendFiles: (files: File[], usable: () => boolean) => Promise<boolean>;
  terminalShortcuts?: () => boolean;
  prepareChord?: (options: { releaseMeta: boolean }) => void;
  isModifierDown?: (code: string) => boolean;
  enabled: () => boolean;
  sendText: (text: string, usable: () => boolean) => void | Promise<void>;
  key: (symbol: number, code: string, down: boolean) => void;
  notice: (message: string) => void;
  onText?: (text: string) => void;
  onImage?: (image: Blob | null) => void;
  onLimited?: () => void;
};

export function bindRemoteClipboard(viewport: HTMLElement, { protocol, enabled, terminalShortcuts, prepareChord, isModifierDown, sendText, sendFiles, sendLongText, key, notice, onText, onImage, onLimited }: Options) {
  const listeners = new AbortController(), capture = { capture: true, signal: listeners.signal };
  const held = new Set<string>();
  const modifiers: Record<string, number> = { ControlLeft: 0xffe3, ControlRight: 0xffe4, ShiftLeft: 0xffe1, ShiftRight: 0xffe2 };
  let interacted = false, generation = 0, suppressFocusOut = false, lastCopyAt = 0, lastDesktopPasteAt = 0;
  const consumed = new Set<string>();
  let lastSent: string | undefined;
  let pasteQueue = Promise.resolve(), copyRevision = 0;
  let pending: { deliver?: (text: string) => void; cancel: () => void; written?: Promise<boolean> } | undefined;
  let pendingBrowserPaste: { shift: boolean; releaseMeta: boolean; timer: ReturnType<typeof setTimeout> } | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const focused = () => viewport.contains(document.activeElement) && viewport.getClientRects().length > 0;
  const active = () => !listeners.signal.aborted && enabled() && focused();

  function clearPendingBrowserPaste() {
    if (!pendingBrowserPaste) return;
    clearTimeout(pendingBrowserPaste.timer);
    pendingBrowserPaste = undefined;
  }

  function chord(letter: 'c' | 'v', shift: boolean, releaseMeta = false) {
    // Flush any pending platform modifier deferral (such as noVNC's Windows AltGr timer)
    // and check actual remote modifier state before synthesizing missing modifiers.
    prepareChord?.({ releaseMeta });
    const remoteDown = (code: string) => isModifierDown ? isModifierDown(code) : held.has(code);
    const added: string[] = [];
    if (!remoteDown('ControlLeft') && !remoteDown('ControlRight')) added.push('ControlLeft');
    if (shift && !remoteDown('ShiftLeft') && !remoteDown('ShiftRight')) added.push('ShiftLeft');
    for (const name of added) key(modifiers[name], name, true);
    const code = letter === 'c' ? 'KeyC' : 'KeyV';
    const symbol = (shift ? letter.toUpperCase() : letter).charCodeAt(0);
    key(symbol, code, true);
    key(symbol, code, false);
    for (const name of added.reverse()) key(modifiers[name], name, false);
  }
  function cancelCopy() {
    copyRevision++;
    clearTimeout(timeout);
    pending?.cancel();
    pending = undefined;
  }
  function beginCopy(shift: boolean, releaseMeta = false) {
    cancelCopy();
    lastCopyAt = performance.now();
    pending = { cancel() {} };
    // Start the secure-browser write while the key gesture is live. Resolve it with the new remote selection.
    if (!hasDesktopConnections() && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      const item = pending;
      const data = new Promise<Blob>((resolve, reject) => {
        item.deliver = text => resolve(new Blob([text], { type: 'text/plain' }));
        item.cancel = () => reject(new Error('Copy cancelled'));
      });
      void data.catch(() => {});
      try { item.written = navigator.clipboard.write([new ClipboardItem({ 'text/plain': data })]).then(() => true, () => false); }
      catch { /* Use the native copy event when the remote text arrives. */ }
    }
    timeout = setTimeout(() => {
      cancelCopy();
      if (active()) notice('未收到支持的剪贴板格式，请确认远端允许复制。');
    }, 5000);
    chord('c', shift, releaseMeta);
  }
  function paste(read: Promise<PasteContent> | PasteContent, shift: boolean, releaseMeta = false) {
    cancelCopy();
    const current = generation;
    const usable = () => current === generation && active() && document.hasFocus();
    // Capture each native paste once, then send clipboard data and its matching keystroke in order.
    pasteQueue = pasteQueue.then(async () => {
      const content = await read;
      if (!usable()) return;
      if (content.kind !== 'text') {
        const files = content.kind === 'png' ? [new File([content.bytes], '截图.png', { type: 'image/png' })] : content.files || [];
        if (await sendFiles(files, usable) && usable()) chord('v', shift, releaseMeta);
        return;
      }
      const text = content.text;
      if (!text) return;
      const problem = checkText(text, protocol);
      if (problem) {
        if (sendLongText) await sendLongText(text, usable);
        else notice(problem);
        return;
      }
      lastSent = text;
      await sendText(text, usable);
      if (usable()) chord('v', shift, releaseMeta);
    }).catch(error => { if (usable()) notice(error.message || '粘贴失败，请检查会话的剪贴板权限。'); });
  }
  viewport.addEventListener('pointerdown', () => { interacted = true; }, capture);
  viewport.addEventListener('keydown', event => {
    if (!event.isTrusted || !active()) return;
    interacted = true;
    if (event.code in modifiers) held.add(event.code);
    const letter = clipboardLetter(event);
    const macCmd = isMacHost() && event.metaKey && !event.ctrlKey && !event.altKey;
    const ctrl = event.ctrlKey && !event.metaKey && !event.altKey;
    if ((!ctrl && !macCmd) || (event.shiftKey && protocol === 'web-rdp') || !letter) return;
    event.stopImmediatePropagation();
    consumed.add(event.code);
    if (event.repeat) { event.preventDefault(); return; }
    notice('');
    const shift = event.shiftKey || !!terminalShortcuts?.();
    if (letter === 'c') { event.preventDefault(); beginCopy(shift, macCmd); }
    else if (hasDesktopConnections()) { event.preventDefault(); lastDesktopPasteAt = performance.now(); paste(lanRequest<PasteContent>('clipboard-content'), shift, macCmd); }
    else {
      // In a browser let Ctrl+V / Cmd+V dispatch its trusted paste event, including on ordinary LAN HTTP.
      // Fall back to Clipboard API if the browser suppresses paste on Ctrl+Shift+V over a non-editable canvas.
      clearPendingBrowserPaste();
      const releaseMeta = macCmd;
      const current = generation;
      pendingBrowserPaste = {
        shift, releaseMeta,
        timer: setTimeout(() => {
          pendingBrowserPaste = undefined;
          if (current !== generation || !active() || !document.hasFocus()) return;
          void readSessionClipboard().then(text => {
            if (current === generation && active() && document.hasFocus()) paste({ kind: 'text', text }, shift, releaseMeta);
          }, () => {
            if (current !== generation || !active()) return;
            onLimited?.();
            notice('请展开「文本剪贴板」，粘贴本机文本后发送。');
          });
        }, 80),
      };
    }
  }, capture);
  viewport.addEventListener('keyup', event => {
    held.delete(event.code);
    if (consumed.delete(event.code)) { event.stopImmediatePropagation(); event.preventDefault(); }
  }, capture);
  document.addEventListener('copy', event => {
    // Handle macOS menu-triggered Cmd+C if the menu intercepted keydown before the canvas saw it.
    if (!event.isTrusted || !active() || !isMacHost() || performance.now() - lastCopyAt < 120) return;
    event.preventDefault(); event.stopImmediatePropagation();
    notice('');
    beginCopy(!!terminalShortcuts?.(), true);
  }, capture);
  document.addEventListener('paste', event => {
    if (!event.isTrusted || !active()) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const pendingPaste = pendingBrowserPaste;
    clearPendingBrowserPaste();
    const shift = pendingPaste?.shift ?? (!!terminalShortcuts?.() || (protocol !== 'web-rdp' && (held.has('ShiftLeft') || held.has('ShiftRight'))));
    const releaseMeta = pendingPaste?.releaseMeta ?? isMacHost();
    if (hasDesktopConnections()) {
      if (performance.now() - lastDesktopPasteAt < 120) return;
      paste(lanRequest<PasteContent>('clipboard-content'), shift, releaseMeta);
      return;
    }
    const data = event.clipboardData;
    if (data?.files.length) paste({ kind: 'files', files: Array.from(data.files) }, shift, releaseMeta);
    else if (data?.types.includes('text/plain')) paste({ kind: 'text', text: data.getData('text/plain') }, shift, releaseMeta);
  }, capture);
  function releaseInput(cancelInFlightCopy = false) {
    clearPendingBrowserPaste();
    if (enabled()) for (const name of held) {
      if (!isModifierDown || isModifierDown(name)) key(modifiers[name], name, false);
    }
    generation++; held.clear(); interacted = false; consumed.clear();
    if (cancelInFlightCopy) { lastSent = undefined; cancelCopy(); }
  }
  function reset() {
    releaseInput(true);
  }
  viewport.addEventListener('focusout', event => {
    if (suppressFocusOut) return;
    // Keep an in-flight Ctrl+C copy alive if the user immediately clicks elsewhere to paste.
    if (event.relatedTarget instanceof Node && !viewport.contains(event.relatedTarget)) releaseInput(false);
    else if (!event.relatedTarget) {
      // Changing applications can blur the element before the remote copy reply.
      queueMicrotask(() => { if (!suppressFocusOut && document.hasFocus() && !focused()) releaseInput(false); });
    }
  }, capture);
  window.addEventListener('blur', () => { clearPendingBrowserPaste(); held.clear(); consumed.clear(); interacted = false; generation++; }, { signal: listeners.signal });

  return {
    sendManual(text: string) {
      // Do not synthesize a keystroke: the user decides where to paste on the remote desktop.
      const usable = () => enabled() && !listeners.signal.aborted && viewport.getClientRects().length > 0;
      const problem = checkText(text, protocol);
      if (problem) throw new Error(problem);
      if (!usable()) throw new Error('当前会话无法发送文本，请确认远端输入已开启。');
      cancelCopy();
      lastSent = text;
      return sendText(text, usable);
    },
    async receive(text: string) {
      if (listeners.signal.aborted || !enabled() || !viewport.getClientRects().length) return;
      // Some servers echo ClientCutText. Preserve richer formats on the local clipboard in that case.
      const echoed = text === lastSent;
      lastSent = undefined;
      if (echoed && !pending) return;
      copyRevision++;
      const item = pending;
      pending = undefined; clearTimeout(timeout);
      const problem = checkText(text, protocol === 'web-rdp' ? 'web-vnc' : protocol);
      if (problem) { item?.cancel(); notice(problem); return; }
      onImage?.(null);
      onText?.(text);
      // Updating the session panel must never grant permission to modify the OS clipboard.
      if (!item && !(interacted && focused() && document.hasFocus())) return;
      try {
        if (hasDesktopConnections()) { await lanRequest('clipboard-write', text); return; }
        if (item?.deliver) {
          item.deliver(text);
          if (await item.written) return;
        }
        if (!enabled() || listeners.signal.aborted || !viewport.getClientRects().length || !document.hasFocus() || (!item && !active())) return;
        if (copyWithEvent(text, state => { suppressFocusOut = state; })) return;
        if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return; }
      } catch { /* Keep the validated selection available in this session only. */ }
      if (!enabled() || listeners.signal.aborted) return;
      onLimited?.();
      if (active()) notice(onText ? '浏览器未允许写入本机剪贴板，可从「文本剪贴板」复制。' : '写入本机剪贴板失败，请检查剪贴板权限。');
    },
    async receiveImage(convert: () => Promise<Blob>) {
      if (!enabled() || listeners.signal.aborted || !viewport.getClientRects().length || (!pending && !(interacted && focused() && document.hasFocus()))) return;
      cancelCopy();
      const revision = copyRevision;
      const current = () => revision === copyRevision && enabled() && !listeners.signal.aborted && viewport.getClientRects().length > 0;
      onImage?.(null);
      try {
        const png = await convert();
        if (!current()) return;
        try { await writeSessionImage(png); }
        catch (error) {
          if (!onImage) throw error;
          if (!current()) return;
          // Never start a download on an unsolicited server event.
          onImage(png);
          notice('无法自动复制图片，请展开「文本剪贴板」下载 PNG。');
        }
      } catch (error) { if (current()) notice((error as Error).message || '无法复制远端位图。'); }
    },
    cancelCopy,
    reset,
    dispose() { reset(); listeners.abort(); },
  };
}
