import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Copy, Search } from 'lucide-react';
import { JsonValuePreview } from 'devkit:v1/JsonViewer';
import { Modal } from 'devkit:v1/forms';
import { copyText } from 'devkit:v1/clipboard';
import { opsRequest } from 'devkit:v1/operations';
import { duration, type KeyInfo } from './db-display';

type Value = KeyInfo & { value: unknown; cursor?: string };
type Props = {
  id: string;
  keys: KeyInfo[];
  cursor?: string;
  reading: boolean;
  active: boolean;
  more: () => void;
};

export function RedisKeys({ id, keys, cursor, reading, active, more }: Props) {
  const [query, filter] = useState('');
  const [selected, show] = useState<Value | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, fail] = useState<{ key: string; message: string } | null>(null);
  const [notice, report] = useState('');
  const [full, expand] = useState(false);
  const request = useRef(0);
  const opener = useRef<HTMLButtonElement>(null);
  const inline = useRef<HTMLTableRowElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const value = useMemo(
    () => (typeof selected?.value === 'string' ? selected.value : (JSON.stringify(selected?.value, null, 2) ?? '')),
    [selected],
  );
  const long =
    !!selected &&
    ((typeof selected.value === 'object' && selected.value !== null) || value.length > 180 || value.split('\n').length > 3);
  const modal = (long || full) && selected;
  const rows = useMemo(() => keys.filter((row) => row.key.toLowerCase().includes(query.trim().toLowerCase())), [query, keys]);
  const moreAvailable = !!cursor && cursor !== '0';
  useLayoutEffect(() => {
    if (!modal && document.activeElement === opener.current) inline.current?.scrollIntoView({ block: 'nearest' });
  }, [selected, error, modal]);
  function reset() {
    ++request.current;
    show(null);
    expand(false);
    setPending(null);
    fail(null);
    report('');
  }
  useEffect(() => {
    if (!active) reset();
    return () => {
      ++request.current;
    };
  }, [active]);
  async function copy(text: string, message: string) {
    try {
      await copyText(text);
      report(message);
    } catch (e) {
      report((e as Error).message);
    }
  }
  async function read(key: string, position?: string) {
    const ticket = ++request.current;
    setPending(key);
    fail(null);
    report('');
    try {
      const data = await opsRequest<Value>('db-workbench', 'redis-get', { id, key, cursor: position });
      if (request.current === ticket && data.key === key) show(data);
    } catch (e) {
      if (request.current === ticket) fail({ key, message: (e as Error).message });
    } finally {
      if (request.current === ticket) setPending(null);
    }
  }
  return (
    <section className="db-keys">
      {(keys.length > 20 || query) && (
        <label className="ops-search">
          <Search size={15} />
          <input
            type="search"
            value={query}
            placeholder="在已读取的键中筛选"
            aria-label="筛选已读取的键"
            onChange={(event) => {
              reset();
              filter(event.target.value);
              list.current?.scrollTo({ top: 0 });
            }}
          />
        </label>
      )}
      {rows.length ? (
        <div className="ops-table-wrap db-key-list" ref={list}>
          <table className="ops-table">
            <thead>
              <tr>
                <th>键名</th>
                <th>类型</th>
                <th>有效期 TTL</th>
                <th aria-label="操作" />
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => {
                const open = selected?.key === item.key && !modal;
                return (
                  <Fragment key={item.key}>
                    <tr data-open={open} className="db-key-row">
                      <td>
                        <button
                          className="redis-value-toggle"
                          aria-expanded={!!open}
                          aria-label={(open ? '收起值 ' : '查看值 ') + item.key}
                          aria-busy={pending === item.key}
                          onClick={(event) => {
                            opener.current = event.currentTarget;
                            event.currentTarget.focus({ preventScroll: true });
                            reset();
                            if (!open && pending !== item.key) void read(item.key);
                          }}
                        >
                          {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                          <code>{item.key}</code>
                          {pending === item.key && <small>读取中</small>}
                        </button>
                      </td>
                      <td>
                        <span className="ops-badge" data-kind={item.type}>
                          {item.type}
                        </span>
                      </td>
                      <td title={item.ttl >= 0 ? item.ttl + ' 秒' : undefined}>{duration(item.ttl)}</td>
                      <td>
                        <button
                          className="icon-button"
                          aria-label={'复制键名 ' + item.key}
                          title="复制键名"
                          onClick={() => void copy(item.key, '已复制键名。')}
                        >
                          <Copy size={14} />
                        </button>
                      </td>
                    </tr>
                    {error?.key === item.key && !modal && (
                      <tr ref={inline}>
                        <td colSpan={4} role="alert">
                          {error.message}
                        </td>
                      </tr>
                    )}
                    {open && (
                      <tr ref={inline}>
                        <td colSpan={4}>
                          <div className="db-key-preview">
                            <JsonValuePreview text={value}>
                              <code className="redis-inline-value">{value || '（空字符串）'}</code>
                            </JsonValuePreview>
                            <div className="ops-row-actions">
                              <button className="text-button" onClick={() => void copy(value, '已复制值。')}>
                                <Copy size={14} />
                                复制值
                              </button>
                              <button className="text-button" onClick={() => expand(true)}>
                                展开
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="ops-empty">
          {query ? (
            <>
              <span>没有匹配的键。</span>
              <button className="text-button" onClick={() => filter('')}>
                清除筛选
              </button>
            </>
          ) : moreAvailable ? (
            '本批没有匹配的 Key，可继续扫描。'
          ) : (
            '没有匹配的 Key。'
          )}
        </div>
      )}
      <footer className="ops-toolbar">
        <span>
          {query ? '匹配 ' + rows.length + ' / ' : ''}已读取 {keys.length} 个键
        </span>
        {!modal && notice && <span role="status">{notice}</span>}
        {moreAvailable ? (
          <button
            type="button"
            className="text-button"
            disabled={reading}
            onClick={() => {
              reset();
              more();
            }}
          >
            扫描下一批
            <ChevronRight size={14} />
          </button>
        ) : (
          <span>
            <CheckCircle2 size={14} />
            扫描完成
          </span>
        )}
      </footer>
      {modal && (
        <Modal
          title="Redis 值"
          active={active}
          closeLabel="关闭值详情"
          wide
          close={() => {
            reset();
            requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }));
          }}
        >
          <div className="db-value-detail">
            <strong>{modal.key}</strong>
            <div className="ops-toolbar">
              <span>
                {modal.type} · {duration(modal.ttl)}
              </span>
              <div className="ops-row-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void copy(value, modal.cursor === undefined ? '已复制值。' : '已复制本批数据。')}
                >
                  <Copy size={14} />
                  {modal.cursor === undefined ? '复制值' : '复制本批'}
                </button>
                {modal.cursor && modal.cursor !== '0' && (
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={pending !== null}
                    onClick={() => void read(modal.key, modal.cursor)}
                  >
                    读取下一批
                  </button>
                )}
              </div>
            </div>
            {error && <p role="alert">{error.message}</p>}
            {notice && <span role="status">{notice}</span>}
            <JsonValuePreview text={value}>
              <pre className="ops-pre" tabIndex={0}>
                {value || '（空字符串）'}
              </pre>
            </JsonValuePreview>
          </div>
        </Modal>
      )}
    </section>
  );
}
