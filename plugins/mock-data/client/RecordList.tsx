import { useMemo, useState, useRef } from 'devkit:react';
import { TextInput } from 'devkit:TextControl';
import { fields, sampleColumns, valueText } from './samples';

export function Value({ value, compact = false }: { value: unknown; compact?: boolean }) {
  if (value === undefined || value === '')
    return (
      <span className="mock-absent" aria-label={value === '' ? '空字符串' : '未提供'}>
        —
      </span>
    );
  if (typeof value === 'boolean' || value === 'true' || value === 'false') {
    return (
      <span className="mock-flag" data-positive={String(value)}>
        {String(value)}
      </span>
    );
  }
  const raw = valueText(value);
  if (compact)
    return (
      <span title={raw.slice(0, 640)}>
        {raw.slice(0, 240)}
        {raw.length > 240 ? '…' : ''}
      </span>
    );
  if ((typeof value === 'object' && value !== null) || raw.length > 96) {
    return (
      <details>
        <summary>
          {Array.isArray(value)
            ? '数组 · ' + value.length
            : typeof value === 'object'
              ? '对象 · ' + Object.keys(value as object).length
              : raw.slice(0, 72) + '…'}
        </summary>
        <pre>{typeof value === 'string' ? value : JSON.stringify(value, null, 2)}</pre>
      </details>
    );
  }
  return <span>{raw}</span>;
}

export function RecordFields({ record }: { record: unknown }) {
  const [max, more] = useState(40);
  const list = useRef<HTMLDListElement>(null);
  function showNext() {
    more(max + 40);
    requestAnimationFrame(() => {
      const field = list.current?.children[max] as HTMLElement | undefined;
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: 'nearest' });
    });
  }
  const row = fields(record);
  const names = Object.keys(row);
  const nameKey = names.find((k) => /^(?:name|姓名|用户名)$/i.test(k));
  const idKey = names.find((k) => /^id$/i.test(k));
  const name = nameKey && typeof row[nameKey] === 'string' ? String(row[nameKey]) : '';
  const title = name.length > 0 && name.length <= 64;
  const badge = idKey && valueText(row[idKey]).length <= 80 ? idKey : undefined;
  const labels = names.filter((k) => !(title && nameKey === k) && k !== badge);
  return (
    <>
      {(title || badge) && (
        <div className="mock-identity">
          {title && <span aria-hidden="true">{Array.from(name)[0]}</span>}
          <div>
            {title && <strong>{name}</strong>}
            {badge && (
              <div>
                <span>{badge}</span> <Value value={row[badge]} />
              </div>
            )}
          </div>
        </div>
      )}
      <dl ref={list}>
        {labels.slice(0, max).map((key) => (
          <div key={key} tabIndex={-1}>
            <dt>{key || '""'}</dt>
            <dd>
              <Value value={row[key]} />
            </dd>
          </div>
        ))}
      </dl>
      {!names.length && <p>{Array.isArray(record) ? '空数组' : '空对象'}</p>}
      {labels.length > max && (
        <footer>
          <button type="button" className="text-button" onClick={showNext}>
            再显示 {Math.min(40, labels.length - max)} 个字段
          </button>
        </footer>
      )}
    </>
  );
}

type Inspect = (restore: () => void) => void;

export default function RecordList({
  records,
  keys,
  selected,
  choose,
  open,
  source,
  edit,
  hidden,
}: {
  records: unknown[];
  keys: string[];
  selected: number;
  choose: (n: number) => void;
  open: Inspect;
  source: Inspect;
  edit?: () => void;
  hidden: boolean;
}) {
  const [query, filter] = useState('');
  const [page, move] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const selectedRow = useRef<HTMLButtonElement>(null);
  function inspect(visit: Inspect, trigger: HTMLButtonElement) {
    // Keep the original row and viewport even if the detail slider moves.
    const destination = selectedRow.current ?? trigger;
    const top = viewport.current?.scrollTop ?? 0;
    const left = viewport.current?.scrollLeft ?? 0;
    visit(() => {
      if (viewport.current) {
        viewport.current.scrollTop = top;
        viewport.current.scrollLeft = left;
      }
      destination.focus({ preventScroll: true });
      destination.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    });
  }
  const matches = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return keys.flatMap((key, index) => (!needle || key.includes(needle) ? [index] : []));
  }, [keys, query]);
  const { columns, count } = useMemo(() => sampleColumns(records), [records]);
  const perPage = 25;
  const pages = Math.ceil(matches.length / perPage);
  const current = Math.max(0, Math.min(page, pages - 1));
  const rows = matches.slice(current * perPage, (current + 1) * perPage);
  const minimum = 106 + columns.reduce((sum, c) => sum + c.width, 0);
  function search(text: string) {
    filter(text);
    move(0);
  }
  return (
    <section className="report-card mock-batch output-card" hidden={hidden} tabIndex={-1}>
      <header className="rp-line">
        <h2>表格预览</h2>
        <span role="status">
          {query.trim() ? matches.length + ' 条匹配 · ' : ''}整批 {records.length} 条
        </span>
        <div className="rp-line rp-end">
          <TextInput
            ref={field}
            type="search"
            aria-label="筛选预览记录"
            placeholder="搜索记录"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {query && (
            <button
              className="text-button"
              type="button"
              onClick={() => {
                search('');
                field.current?.focus();
              }}
            >
              清除筛选
            </button>
          )}
          {edit && (
            <button type="button" className="text-button" onClick={edit}>
              编辑字段规则
            </button>
          )}
        </div>
      </header>
      {rows.length ? (
        <div ref={viewport} className="mock-record-scroll" key={current + ' ' + query}>
          <table aria-label="批量记录" style={{ minWidth: minimum }}>
            <colgroup>
              <col style={{ width: 106 }} />
              {columns.map((c) => (
                <col key={c.name} style={{ width: c.width }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th scope="col">记录</th>
                {columns.map((c) => (
                  <th scope="col" key={c.name}>
                    {c.name || '""'}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => {
                const values = fields(records[i]);
                return (
                  <tr key={i} data-current={selected === i} onClick={() => choose(i)}>
                    <th scope="row">
                      <button
                        ref={selected === i ? selectedRow : undefined}
                        aria-pressed={selected === i}
                        className="text-button"
                        type="button"
                      >
                        第 {i + 1} 条
                      </button>
                    </th>
                    {columns.map(({ name }) => (
                      <td key={name}>
                        <Value compact value={Object.hasOwn(values, name) ? values[name] : undefined} />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p>没有匹配的记录。可清除筛选后继续浏览。</p>
      )}
      <footer className="rp-line">
        <span>
          每页 {perPage} 条{count > 12 ? ' · 预览前 12 列，共 ' + count + ' 列' : ''}
        </span>
        <div className="rp-line rp-end">
          <button type="button" className="text-button" onClick={(event) => inspect(open, event.currentTarget)}>
            查看第 {selected + 1} 条 JSON
          </button>
          <button type="button" className="text-button" onClick={(event) => inspect(source, event.currentTarget)}>
            定位源码
          </button>
          {pages > 1 && (
            <nav className="rp-line" aria-label="预览分页">
              <button
                type="button"
                className="text-button"
                disabled={!current}
                onClick={() => move(current - 1)}
              >
                上一页
              </button>
              <select aria-label="记录页码" value={current} onChange={(e) => move(+e.target.value)}>
                {Array.from({ length: pages }, (_, p) => (
                  <option key={p} value={p}>
                    {p + 1} / {pages}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="text-button"
                disabled={current + 1 >= pages}
                onClick={() => move(current + 1)}
              >
                下一页
              </button>
            </nav>
          )}
        </div>
      </footer>
    </section>
  );
}
