import { useEffect, useRef, useState } from 'devkit:react';
import { ArrowRight, X, Upload, Download, Copy } from 'devkit:icons';
import { MotionButton } from 'devkit:Motion';
import type { ReactNode } from 'react';
import type { FileDesk } from './tool-types';

function Source({
  desk,
  accept,
  role,
  other,
  paired,
  meta,
}: {
  desk: FileDesk;
  accept: string;
  role: string;
  other: boolean;
  paired: boolean;
  meta?: ReactNode;
}) {
  const { file, right, pick, busy } = desk;
  const chosen = other ? right : file;
  const input = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLLabelElement>(null);
  const [over, setOver] = useState(false);
  const name = (chosen ? '更换' : '选择') + role;
  return (
    <div className="file-source" data-picked={!!chosen} data-over={over}>
      <label
        ref={picker}
        data-meta={!!meta}
        aria-label={name}
        role="button"
        aria-disabled={busy}
        tabIndex={busy ? -1 : 0}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && ['Enter', ' '].includes(e.key)) {
            e.preventDefault();
            input.current?.click();
          }
        }}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setOver(true);
          }
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOver(false);
          if (busy) return;
          const files = e.dataTransfer.files;
          if (files[0]) pick(files[0], other);
          if (!other && paired && files[1]) pick(files[1], true);
        }}
      >
        <input
          hidden
          type="file"
          aria-label={role}
          accept={accept}
          ref={input}
          disabled={busy}
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            if (f) pick(f, other);
            e.currentTarget.value = '';
          }}
        />
        <Upload size={16} aria-hidden="true" />
        {chosen ? (
          <>
            {paired && <span className="fr-direction">{role}</span>}
            {meta ? (
              <span className="fr-source-meta">
                <b className="file-name" title={chosen.name}>
                  {chosen.name}
                </b>
                <small>{meta}</small>
              </span>
            ) : (
              <b className="file-name" title={chosen.name}>
                {chosen.name}
              </b>
            )}
            <span className="fr-size">{chosen.size.toLocaleString()} 字节</span>
            <span className="fr-replace">更换{paired ? '' : '文件'}</span>
          </>
        ) : (
          <div>
            <b>{name}</b>
            <small>
              或拖入此处 · {accept.replaceAll('.', '').split(',').join(' / ').toUpperCase()} · ≤ 128 MiB
            </small>
          </div>
        )}
      </label>
      {chosen && (
        <button
          type="button"
          className="icon-button"
          aria-label={'移除' + role}
          disabled={busy}
          onClick={() => {
            pick(undefined, other);
            picker.current?.focus({ preventScroll: true });
          }}
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}
export function FileFrame({
  desk,
  accept,
  source,
  second,
  action,
  hint,
  commands,
  beforeRun,
  structured,
  sourceMeta,
  children,
}: {
  desk: FileDesk;
  accept: string;
  source: string;
  second?: string;
  action?: string;
  hint?: ReactNode;
  commands?: ReactNode;
  beforeRun?: ReactNode;
  structured?: boolean;
  sourceMeta?: (other: boolean) => ReactNode;
  children?: ReactNode;
}) {
  const { file, right, report, busy, error, run, cancel, saveMessage, headingActions } = desk;
  // Older workers have no display metadata. Keep their original bytes and
  // copy source, and never infer a new verdict or counts from the summary.
  const legacy = structured && report && !report.details ? report : undefined;
  return (
    <div
      className="fr-desk report-desk"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (busy) return;
        const files = e.dataTransfer.files;
        if (files[0]) desk.pick(files[0]);
        if (second && files[1]) desk.pick(files[1], true);
      }}
    >
      <header className="fr-files report-card" data-pair={!!second} data-full={!!file && (!second || !!right)}>
        <div className="fr-picks">
          <Source
            desk={desk}
            role={source}
            other={false}
            meta={sourceMeta?.(false)}
            accept={accept}
            paired={!!second}
          />
          {second && (
            <>
              <ArrowRight size={16} className="fr-direction-icon" aria-hidden="true" />
              <Source desk={desk} role={second} other paired meta={sourceMeta?.(true)} accept={accept} />
            </>
          )}
        </div>
        <div className="file-run-actions">
          {second && file && right && (
            <button type="button" className="secondary-button" disabled={busy} onClick={() => {
              desk.pick(right);
              desk.pick(file, true);
            }}>交换两份文件</button>
          )}
          {beforeRun}
          {action && (
            <MotionButton
              type="button"
              className={busy ? 'secondary-button' : report ? 'secondary-button run-button' : 'run-button'}
              disabled={!busy && (!file || (!!second && !right))}
              onClick={busy ? cancel : run}
            >
              {busy ? '取消处理' : action}
            </MotionButton>
          )}
          {legacy ? <Export desk={desk} label="下载结果" /> : commands}
          {headingActions}
        </div>
        {hint && !report && <span className="fr-hint">{hint}</span>}
        {[file, right].some((item) => item && item.name.length > 24) && (
          <details className="fr-file-names">
            <summary>核对完整文件名</summary>
            {file && (
              <p>
                {source} · {file.name} · {file.size.toLocaleString()} 字节
              </p>
            )}
            {second && right && (
              <p>
                {second} · {right.name} · {right.size.toLocaleString()} 字节
              </p>
            )}
          </details>
        )}
      </header>
      {busy && (
        <div role="status" className="fr-state">
          <progress aria-label="正在处理" />
          正在处理本地文件
        </div>
      )}
      {error && (
        <p role="alert" className="fr-state">
          {error}
        </p>
      )}
      {report && saveMessage && (
        <p role="status" className="fr-state">
          {saveMessage}
        </p>
      )}
      {legacy ? (
        <section className="report-card fr-controls">
          <h2>旧版结果</h2>
          <span>重新处理可查看详细分析。</span>
          <pre tabIndex={0} aria-label="原始报告预览"
            style={{ width: '100%', maxHeight: '40vh', overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {legacy.summary}{'\n'}{(legacy.data ?? legacy.rows).slice(0, 5000)}
            {(legacy.data ?? legacy.rows).length > 5000 ? '\n…仅预览前 5000 字符' : ''}
          </pre>
        </section>
      ) : children}
    </div>
  );
}

export function Export({ desk, label, copy = '复制结果' }: { desk: FileDesk; label: string; copy?: string }) {
  return (
    <div className="fr-actions">
      <button type="button" className="icon-button" aria-label={copy} title={copy} onClick={desk.copy}>
        <Copy size={15} />
      </button>
      <button type="button" className="secondary-button" onClick={desk.download}>
        <Download size={15} />
        {label}
      </button>
    </div>
  );
}

export function Detail({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef(document.activeElement);
  useEffect(() => {
    const current = dialog.current;
    current?.showModal();
    return () => {
      current?.close();
      requestAnimationFrame(() => {
        const node = opener.current;
        // Native close may already have returned focus or the user may have moved on.
        if (document.activeElement === document.body && node instanceof HTMLElement &&
            node.isConnected && !node.closest('[hidden],[inert]') && !node.matches(':disabled'))
          node.focus({ preventScroll: true });
      });
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="fr-detail report-detail"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button type="button" className="secondary-button" onClick={close}>
          关闭
        </button>
      </header>
      <div>{children}</div>
    </dialog>
  );
}
