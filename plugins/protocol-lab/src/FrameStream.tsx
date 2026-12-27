import { useLayoutEffect, useEffect, useRef, useMemo, useState, type ReactNode } from 'react';
import { ChevronRight, Copy, X } from 'lucide-react';
import SegmentedControl from 'devkit:v1/SegmentedControl';
import { JsonValuePreview } from 'devkit:v1/JsonViewer';
import { jsonTree, type JsonNode } from 'devkit:v1/json';
import { copyText } from 'devkit:v1/clipboard';
import { opsRequest } from 'devkit:v1/operations';
import type { Field } from './frame-layout';
import { frameLayout } from './frame-layout';

export type FrameHeader = {
  id: string;
  at: string;
  dir: 'tx' | 'rx';
  peer: string;
  bytes: number;
  truncated?: boolean;
  excerpt?: string;
  hexExcerpt?: string;
};
type FrameEntry = FrameHeader & {
  hex: string;
  text: string;
  decoded: { name: string; offset: number; value: string; hex: string }[];
  decodeBytes?: number;
};
const frameTime = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

export function FrameFields({ fields }: { fields: Field[] }) {
  const rows = frameLayout(fields);
  return (
    <div className="ops-table-wrap frame-offsets">
      <table className="ops-table">
        <caption>字段顺序与起始偏移</caption>
        <thead>
          <tr>
            <th>偏移</th>
            <th>名称</th>
            <th>类型</th>
            <th>字节数</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td>{r.offset ?? '—'}</td>
              <td>{r.label}</td>
              <td>
                {r.type}
                {r.note && <small>{r.note}</small>}
              </td>
              <td>{r.bytes ?? '剩余'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FrameText({ value }: { value: string }) {
  const formatted = useMemo(() => {
    try {
      const node = jsonTree(value, { length: 4096, nodes: 220, depth: 12 });
      if (node.kind === 'value') return;
      function print(node: JsonNode, depth = 0): string {
        if (node.kind === 'value' || !node.children.length) return node.raw;
        const object = node.kind === 'object';
        const indent = '  '.repeat(depth);
        const rows = node.children.map(
          (child) => indent + '  ' + (object ? JSON.stringify(child.key) + ': ' : '') + print(child.node, depth + 1),
        );
        return (object ? '{' : '[') + '\n' + rows.join(',\n') + '\n' + indent + (object ? '}' : ']');
      }
      return print(node);
    } catch {
      return undefined;
    }
  }, [value]);
  const raw = <pre tabIndex={0}>{value || '（空帧）'}</pre>;
  return formatted ? (
    <>
      <pre tabIndex={0}>{formatted}</pre>
      <JsonValuePreview text={value}>{null}</JsonValuePreview>
    </>
  ) : (
    raw
  );
}

function FrameDetail({ endpoint, header, close }: { endpoint: string; header: FrameHeader; close: () => void }) {
  const [mode, pick] = useState<'fields' | 'text' | 'hex'>('fields');
  const [detail, setDetail] = useState<FrameEntry>();
  const [error, fail] = useState('');
  const [notice, report] = useState('');
  const id = header.id;
  useEffect(() => {
    let live = true;
    void opsRequest<{ frame?: FrameEntry; frames?: FrameEntry[] }>('protocol-lab', 'frames', { id: endpoint, detailId: id }).then(
      (data) => {
        if (!live) return;
        const f = data.frame ?? data.frames?.find((item) => item.id === id);
        if (f && f.id === id) setDetail(f);
        else fail('报文已过期或已清空。');
      },
      (e) => {
        if (live) fail(e.message);
      },
    );
    return () => {
      live = false;
    };
  }, [endpoint, id]);
  const hex = mode === 'hex';
  const value = detail ? (hex ? detail.hex : detail.text) : '';
  const truncated = header.bytes > (hex ? 2048 : 4096);
  const raw = <pre tabIndex={0}>{value || '（空帧）'}</pre>;
  return (
    <section
      className="protocol-detail ops-card"
      aria-label="报文详情"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
    >
      <div className="ops-toolbar">
        <strong>报文详情</strong>
        <button className="icon-button" aria-label="关闭报文详情" title="关闭报文详情" onClick={close}>
          <X size={16} />
        </button>
      </div>
      <div>
        <span className="ops-badge" data-tone={header.dir === 'rx' ? 'ok' : 'accent'}>
          {header.dir === 'rx' ? '接收' : '发送'}
        </span>{' '}
        {new Date(header.at).toLocaleTimeString()} · {header.bytes} 字节
        {header.peer && <small>{header.peer}</small>}
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !detail ? (
        <small role="status">正在读取报文…</small>
      ) : (
        <>
          <SegmentedControl
            label="解码结果"
            value={mode}
            options={[
              { value: 'fields', label: '结构' },
              { value: 'text', label: '原文' },
              { value: 'hex', label: '十六进制' },
            ]}
            onChange={(v) => {
              pick(v);
              report('');
            }}
          />
          {mode === 'fields' && detail.decoded.length ? (
            <div className="protocol-decoded">
              {detail.decoded.map((field, i) => (
                <div key={i}>
                  <span>
                    {field.name} · +{field.offset}
                  </span>
                  <code>{field.value}</code>
                  <small>{field.hex}</small>
                </div>
              ))}
              {detail.decodeBytes && <small>字段仅读取前 {detail.decodeBytes / 1024} KiB。</small>}
            </div>
          ) : mode === 'fields' && !truncated ? (
            <FrameText value={value} />
          ) : (
            raw
          )}
          {truncated && <small>原文限前 4096 字节，HEX 限前 2048 字节。</small>}
          <button
            className="secondary-button"
            onClick={() =>
              void copyText(value).then(
                () => report('已复制'),
                (e) => report(e.message),
              )
            }
          >
            <Copy size={14} />
            {hex ? '复制 HEX' : '复制正文'}
            {truncated ? '（预览段）' : ''}
          </button>
          {notice && <span role="status">{notice}</span>}
        </>
      )}
    </section>
  );
}

export function FrameStream({
  endpoint,
  frames,
  hex,
  children,
  controls,
}: {
  endpoint: string;
  frames: FrameHeader[];
  hex: boolean;
  children: ReactNode;
  controls: ReactNode;
}) {
  const [id, select] = useState('');
  const [compact, inline] = useState(false);
  const rail = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const source = useRef<HTMLButtonElement>(null);
  const newest = frames[0]?.id;
  const follow = useRef(true);
  const rows = useMemo(() => frames.slice().reverse(), [frames]);
  const selected = rows.find((f) => f.id === id);
  useLayoutEffect(() => {
    if (!root.current || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver((entries) => inline(entries[0].contentRect.width < 860));
    obs.observe(root.current);
    return () => obs.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (!selected && id) select('');
    const list = rail.current;
    if (list && !selected && follow.current) list.scrollTop = list.scrollHeight;
  }, [newest, selected, id]);
  useLayoutEffect(() => {
    const list = rail.current;
    const expanded = list?.querySelector<HTMLElement>('.protocol-entry:has([aria-expanded=true])');
    if (!compact || !list || !expanded) return;
    const start = expanded.getBoundingClientRect().top - list.getBoundingClientRect().top;
    list.scrollTop += start;
  }, [compact, id]);
  function close() {
    select('');
    requestAnimationFrame(() => source.current?.focus());
  }
  const detail = selected && <FrameDetail key={id} endpoint={endpoint} header={selected} close={close} />;
  return (
    <div className="protocol-stream" ref={root} data-side={!!detail && !compact}>
      <section className="ops-card protocol-timeline">
        {controls}
        {frames.length ? (
          <div
            className="protocol-records"
            ref={rail}
            aria-label="收发记录"
            onScroll={(e) => {
              const list = e.currentTarget;
              follow.current = list.scrollHeight - list.scrollTop - list.clientHeight < 12;
            }}
          >
            {rows.map((f) => {
              const active = f.id === id;
              const text = hex ? f.hexExcerpt : f.excerpt;
              return (
                <div className="protocol-entry" key={f.id} data-direction={f.dir}>
                  <button
                    type="button"
                    aria-expanded={active}
                    className="protocol-message"
                    onClick={(e) => {
                      source.current = e.currentTarget;
                      if (active) close();
                      else select(f.id);
                    }}
                  >
                    <span>
                      <b>{f.dir === 'tx' ? '发送' : '接收'}</b>
                      <time>{frameTime.format(new Date(f.at))}</time>
                      {f.bytes} 字节
                    </span>
                    <span>
                      <code>
                        {text === undefined ? '查看报文' : text || '（空帧）'}
                        {f.bytes > (hex ? 36 : 128) ? '…' : ''}
                      </code>
                      <ChevronRight size={14} />
                    </span>
                  </button>
                  {compact && active && detail}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="ops-empty">暂无收发帧。建立连接后发送数据或等待对端推送。</div>
        )}
        {children}
      </section>
      {!compact && detail}
    </div>
  );
}
