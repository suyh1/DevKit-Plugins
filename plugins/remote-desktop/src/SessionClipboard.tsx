import { useEffect, useState } from 'react';
import { copyText } from 'devkit:v1/clipboard';
import { checkText, type ClipboardProtocol } from './clipboard-formats';
import { readSessionClipboard } from './remote-clipboard';

export default function SessionClipboard({
  remote,
  send,
  readOnly = false,
  protocol,
  restore,
}: {
  protocol: ClipboardProtocol;
  remote: string;
  send: (text: string) => Promise<void> | void;
  readOnly?: boolean;
  restore: () => void;
}) {
  const [draft, setDraft] = useState(''),
    [outcome, setOutcome] = useState(''),
    [copied, setCopied] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setCopied(''), [remote]);

  async function paste() {
    const problem = checkText(draft, protocol);
    if (problem) {
      setOutcome(problem);
      return;
    }
    setBusy(true);
    try {
      await send(draft);
      setOutcome('文本已发送到远端剪贴板');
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
      setOutcome('');
    } catch {
      setOutcome('请直接在输入框中粘贴本机文本。');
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
      <summary>文本剪贴板</summary>
      <div>
        <section>
          <label>
            发送纯文本到远端剪贴板
            <textarea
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
            <button type="button" className="text-button" disabled={busy || readOnly} onClick={() => void read()}>
              读取本机文本
            </button>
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
            <textarea rows={2} readOnly value={remote} />
          </label>
          <div>
            <button
              type="button"
              className="text-button"
              disabled={!remote}
              onClick={() =>
                void copyText(remote).then(
                  () => setCopied('已复制到本机'),
                  () => setCopied('请选中远端文本并复制。'),
                )
              }
            >
              复制到本机
            </button>
            <span role="status">{copied}</span>
          </div>
        </section>
      </div>
    </details>
  );
}
