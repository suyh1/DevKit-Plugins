import { useEffect, useRef, useState } from 'react';
import { copyText } from 'devkit:v1/clipboard';
import { checkText, type ClipboardProtocol } from './clipboard-formats';
import { downloadBlob, readSessionClipboard } from './remote-clipboard';

export default function SessionClipboard({
  remote,
  send,
  readOnly = false,
  limited,
  image,
  clearImage,
  protocol,
  restore,
}: {
  protocol: ClipboardProtocol;
  remote: string;
  send: (text: string) => Promise<void> | void;
  readOnly?: boolean;
  limited: boolean;
  image?: Blob | null;
  clearImage?: () => void;
  restore: () => void;
}) {
  const [draft, setDraft] = useState(''),
    [outcome, setOutcome] = useState(''),
    [copied, setCopied] = useState('');
  const [busy, setBusy] = useState(false);
  const [restricted, setRestricted] = useState(false);
  const destination = useRef<HTMLTextAreaElement>(null);
  const draftField = useRef<HTMLTextAreaElement>(null);
  const manual = limited || restricted || !navigator.clipboard?.readText || !navigator.clipboard?.writeText;
  useEffect(() => setCopied(''), [remote]);
  useEffect(() => setOutcome(''), [image]);

  async function paste() {
    const problem = checkText(draft, protocol);
    if (problem) {
      setOutcome(problem);
      return;
    }
    setBusy(true);
    try {
      await send(draft);
      setOutcome('文本已发送到远端剪贴板，请在目标程序中选择粘贴。');
    } catch (error) {
      setOutcome((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function read() {
    setBusy(true);
    try {
      const value = await readSessionClipboard();
      const problem = checkText(value, protocol);
      if (problem) {
        setOutcome(problem);
        return;
      }
      setDraft(value);
      setRestricted(false);
      setOutcome('');
    } catch {
      setRestricted(true);
      setOutcome('请直接在输入框中粘贴本机文本。');
      requestAnimationFrame(() => draftField.current?.focus());
    } finally {
      setBusy(false);
    }
  }

  return (
    <details
      className="lan-session-clipboard"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && event.currentTarget.open && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.open = false;
          restore();
        }
      }}
      onToggle={(event) => {
        if (!event.currentTarget.open && event.currentTarget.contains(document.activeElement)) restore();
      }}
    >
      <summary>
        文本剪贴板 <small aria-live="polite">{manual ? '手动模式' : '自动模式'}{image && ' · PNG 可下载'}</small>
      </summary>
      <div>
        <small>
          {manual
            ? '浏览器限制剪贴板访问。可手动粘贴或选择文本复制，画面快捷键仍可尝试。'
            : '画面聚焦时可用复制、粘贴快捷键。浏览器或远端限制同步时，可在这里手动传递文本。'}
        </small>
        {image && (
          <div className="lan-clipboard-image">
            <span>远端图片未能自动复制</span>
            <button type="button" className="secondary-button" onClick={() => {
              try {
                downloadBlob(image, '远端剪贴板.png');
                setOutcome('已提交远端图片下载。');
              } catch { setOutcome('下载失败，请检查浏览器的下载权限。'); }
            }}>下载剪贴板 PNG</button>
            <button type="button" className="text-button" onClick={clearImage}>清除图片</button>
          </div>
        )}
        <section>
          <label>
            发送纯文本到远端剪贴板
            <textarea
              ref={draftField}
              placeholder="在这里输入或粘贴本机文本"
              spellCheck={false}
              rows={2}
              value={draft}
              disabled={busy || readOnly}
              onChange={(e) => {
                setDraft(e.target.value);
                setOutcome('');
              }}
            />
          </label>
          <div>
            {typeof navigator.clipboard?.readText === 'function' && (
              <button type="button" className="text-button" disabled={busy || readOnly} onClick={() => void read()}>
                读取本机文本
              </button>
            )}
            <button
              type="button"
              className="secondary-button"
              disabled={busy || readOnly || !draft}
              onClick={() => void paste()}
            >
              发送到远端
            </button>
            <span role="status">{outcome}</span>
          </div>
        </section>
        <section>
          <label>
            来自远端
            <textarea ref={destination} rows={2} readOnly value={remote} placeholder="在远端复制文本后显示在这里" spellCheck={false} />
          </label>
          <div>
            <button
              type="button"
              className="text-button"
              disabled={!remote}
              onClick={() =>
                void copyText(remote).then(
                  () => setCopied('已复制到本机'),
                  () => {
                    setRestricted(true);
                    setCopied('请全选远端文本并复制。');
                  },
                )
              }
            >
              复制到本机
            </button>
            <button type="button" className="text-button" disabled={!remote} onClick={() => {
              destination.current?.focus();
              destination.current?.select();
              setCopied('已全选，请使用复制快捷键或右键复制。');
            }}>全选文本</button>
            <span role="status">{copied}</span>
          </div>
        </section>
      </div>
    </details>
  );
}
