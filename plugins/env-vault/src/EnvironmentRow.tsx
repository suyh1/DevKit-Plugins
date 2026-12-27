import { useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Copy, Eye, EyeOff, LockKeyhole, Braces, Trash2 } from 'lucide-react';
import { copyText } from 'devkit:v1/clipboard';
import type { EnvEntry } from './vault-model';

type Props = {
  entry: EnvEntry;
  index: number;
  writable: boolean;
  canReveal: boolean;
  busy: boolean;
  revealed?: string;
  toggle: () => void;
  update: (row: EnvEntry) => void;
  remove: () => void;
  report: (message: string, error?: boolean) => void;
};
export function EnvironmentRow({ entry, index, writable, canReveal, busy, revealed, toggle, update, remove, report }: Props) {
  const [expanded, expand] = useState(false);
  const note = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = entry.key || '第 ' + (index + 1) + ' 行';
  const sensitive = entry.secret || !!entry.masked;
  const visible = canReveal && revealed !== undefined;
  const value = visible ? revealed : entry.masked ? '' : entry.value;
  const copyable = !sensitive || visible;
  async function copy() {
    if (!copyable) return;
    try {
      await copyText(value);
      report('已复制 ' + title + ' 的值。');
    } catch (error) {
      report((error as Error).message, true);
    }
  }
  return (
    <div className="ops-kv-row vault-row" data-row={index} data-sensitive={sensitive} data-expanded={expanded}>
      <label className="vault-key">
        {sensitive ? <LockKeyhole size={15} /> : <Braces size={15} />}
        <input
          readOnly={!writable || busy || entry.masked}
          title={entry.masked ? '先替换敏感值即可更名' : entry.key}
          aria-label={'变量名称，第 ' + (index + 1) + ' 行'}
          placeholder="KEY_NAME"
          spellCheck={false}
          value={entry.key}
          onChange={(event) => update({ ...entry, key: event.target.value })}
        />
      </label>
      <div className="vault-value">
        <input
          type={sensitive && !visible ? 'password' : 'text'}
          autoComplete="off"
          spellCheck={false}
          aria-label={title + ' 的值'}
          value={value}
          readOnly={!writable || busy}
          placeholder={entry.masked ? '••••••••' : '值'}
          onFocus={(event) => {
            if (entry.masked && !visible) event.currentTarget.select();
          }}
          onCut={(event) => {
            if (!copyable) event.preventDefault();
          }}
          onCopy={(event) => {
            if (!copyable) event.preventDefault();
          }}
          onChange={(event) => update({ ...entry, value: event.target.value, masked: false })}
        />
        {canReveal && sensitive && (
          <button
            type="button"
            className="icon-button"
            aria-label={'显示或隐藏 ' + title}
            title={visible ? '隐藏敏感值' : '查看敏感值'}
            aria-pressed={visible}
            disabled={busy}
            onClick={toggle}
          >
            {visible ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        )}
        <button
          type="button"
          className="icon-button"
          aria-label={'复制 ' + title + ' 的值'}
          title={copyable ? '复制值' : '显示后可复制'}
          disabled={!copyable || busy}
          onClick={() => void copy()}
        >
          <Copy size={14} />
        </button>
      </div>
      <label className="vault-secret">
        <input
          type="checkbox"
          className="form-check"
          disabled={busy || !writable || (sensitive && !canReveal)}
          checked={entry.secret}
          aria-label={title + ' 敏感'}
          onChange={(e) => update({ ...entry, secret: e.target.checked })}
        />
        敏感
      </label>
      <button
        className="vault-note-trigger"
        aria-label={'编辑或查看 ' + title + ' 的备注'}
        aria-expanded={expanded}
        ref={trigger}
        onClick={() => {
          expand(!expanded);
          if (!expanded) requestAnimationFrame(() => note.current?.focus());
        }}
      >
        <span>{entry.note || '备注'}</span>
        {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
      </button>
      {expanded && (
        <div className="vault-note">
          <label>
            备注
            <input
              className="env-entry-note"
              ref={note}
              aria-label={title + ' 的备注'}
              placeholder="用途或注意事项"
              readOnly={!writable || busy}
              maxLength={120}
              value={entry.note}
              onChange={(event) => update({ ...entry, note: event.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  expand(false);
                  trigger.current?.focus();
                }
              }}
            />
          </label>
          {writable && (
            <button type="button" className="text-button" aria-label={'删除变量 ' + title} disabled={busy} onClick={remove}>
              <Trash2 size={14} />
              删除变量
            </button>
          )}
        </div>
      )}
    </div>
  );
}
