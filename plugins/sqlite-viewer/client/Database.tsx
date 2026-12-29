import { useMemo, useState, useRef, useEffect } from 'devkit:react';
import { TextInput } from 'devkit:TextControl';
import { FileFrame, Export, Detail } from '../../../tool-ui/FileReports';
import { RecordTable, csvRows } from '../../../tool-ui/RecordGrid';
import type { FileDesk } from '../../../tool-ui/tool-types';
import type { SqliteView, SqliteBatch } from '../tool';

type Catalog = {
  version: string;
  encoding: string;
  truncated: boolean;
  info: string[];
  objects: string[][];
  columns: Map<string, string>;
  sizes: Map<string, string>;
};
type Panel = FileDesk<SqliteView>;
const labels = { index: '索引', view: '视图', trigger: '触发器', table: '数据表' };
type Kind = keyof typeof labels;
type Part = Kind | 'info';
function useCatalog({ file, report }: Panel) {
  // Keep only structural information after a condition changes. The row grid
  // and export must disappear together while the new batch is pending.
  const previous = useRef<{ file?: File; catalog: Catalog } | undefined>(undefined);
  const schema = useMemo(() => csvRows(report?.rows).slice(1), [report?.rows]);
  if (file !== previous.current?.file) previous.current = undefined;
  if (report?.details && previous.current?.catalog.objects !== schema) {
    const { truncated, version, encoding } = report.details;
    previous.current = {
      file,
      catalog: {
        objects: schema,
        columns: new Map(schema.filter((o) => o[0] === 'table').map((o) => [o[1], o[4]])),
        sizes: previous.current?.catalog.sizes ?? new Map(),
        info: report.summary.split('\n').slice(0, truncated ? 3 : 2),
        version,
        encoding,
        truncated,
      },
    };
  }
  const catalog = previous.current?.catalog;
  const batch = report?.details?.batch;
  if (catalog && batch) {
    const size = catalog.sizes.get(batch.table);
    if (!batch.limited || size == null || (size.startsWith('≥') && Number(size.slice(1)) <= batch.scanned)) {
      catalog.sizes.set(batch.table, batch.limited ? '≥' + (batch.scanned + 1) : String(batch.scanned));
    }
  }
  return catalog;
}

function Definition({ kind, objects, empty }: { kind: Kind; objects: string[][]; empty?: string }) {
  const [query, setQuery] = useState('');
  const visible = objects.filter((o) => o[0] === kind);
  const results = visible.filter((o) => o[1].toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return (
    <div className="sqlv-definition">
      {visible.length > 5 && (
        <TextInput
          type="search"
          aria-label="查找对象名"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="查找对象名"
        />
      )}
      {results.map((o) => (
        <details key={o[1]} open={results.length === 1 || undefined}>
          <summary>
            {o[1]} {o[2] !== o[1] && <span> · {o[2]}</span>}
          </summary>
          <pre>{o[5] || '由 SQLite 自动维护，没有独立定义。'}</pre>
        </details>
      ))}
      {!results.length && <p>{query ? '没有符合条件的对象' : (empty ?? '没有' + labels[kind])}</p>}
    </div>
  );
}

function Objects({
  catalog,
  tables,
  current,
  busy,
  select,
}: {
  catalog: Catalog;
  tables: string[];
  current: string;
  busy: boolean;
  select: (name: string) => void;
}) {
  const [part, show] = useState<Part>();
  const [query, search] = useState('');
  const kinds: Kind[] = ['index', 'view', 'trigger'];
  const list = tables.filter((name) => name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return (
    <aside className="report-card sqlv-objects" aria-label="数据库对象">
      <div className="sqlv-tables">
        <h2>
          数据表 <span className="fr-pill">{tables.length} 张</span>
        </h2>
        {tables.length > 7 && (
          <TextInput
            type="search"
            aria-label="查找数据表"
            value={query}
            onChange={(e) => search(e.target.value)}
            placeholder="查找数据表"
          />
        )}
        <div>
          {list.map((table) => (
            <button
              key={table}
              type="button"
              className="text-button"
              aria-pressed={table === current}
              disabled={busy}
              onClick={() => select(table)}
            >
              <b>{table}</b>
              <span>
                {[
                  catalog.sizes.has(table) && catalog.sizes.get(table) + ' 行',
                  catalog.columns.get(table) && catalog.columns.get(table) + ' 列',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </button>
          ))}
          {!list.length && <p>{tables.length ? '无匹配表名' : '没有普通数据表'}</p>}
        </div>
      </div>
      {!!tables.length && (
        <select
          className="sqlv-select"
          aria-label="查看数据表"
          value={current}
          disabled={busy}
          onChange={(e) => select(e.target.value)}
        >
          {tables.map((table) => (
            <option key={table}>{table}</option>
          ))}
        </select>
      )}
      {kinds.map((k) => {
        const count = catalog.objects.filter((o) => o[0] === k).length;
        return (
          (count > 0 || k !== 'trigger') && (
            <button key={k} type="button" className="text-button" onClick={() => show(k)}>
              {labels[k]}
              <span>{count}</span>
            </button>
          )
        );
      })}
      <button type="button" className="text-button" onClick={() => show('info')}>
        数据库信息
      </button>
      {catalog.truncated && <small>结构及对象统计仅含前 5000 项，表名列表仍含全部普通表。</small>}
      {part && (
        <Detail title={part === 'info' ? '数据库信息' : labels[part]} close={() => show(undefined)}>
          {part === 'info' ? (
            <div className="sqlv-definition">
              {catalog.info.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
              <p>
                只读查看。扫描以首 5 万行、结构以前 5000 个对象为限。CSV 仅含当前批，NULL 导出为空，BLOB
                显示及导出前 24 字节预览。
              </p>
            </div>
          ) : (
            <Definition kind={part} objects={catalog.objects} />
          )}
        </Detail>
      )}
    </aside>
  );
}

function BatchControls({ desk, batch, go }: { desk: Panel; batch?: SqliteBatch; go: (offset: number) => void }) {
  if (!batch) return null;
  const { offset, limit, matched, kinds, limited, cap, scanned } = batch;
  const filtered = !!desk.options.query?.trim();
  const more = offset + limit < cap && (offset + limit < matched || (!filtered && limited));
  const partial = limited && scanned >= cap;
  const last = offset + kinds.length;
  return (
    <div className="sqlv-batch" role="status">
      {filtered && (
        <span>
          已查 {scanned} 行 · 命中 {matched} 行
        </span>
      )}
      {(offset > 0 || more) && (
        <>
          <button
            type="button"
            className="text-button"
            disabled={!offset}
            onClick={() => go(Math.max(0, offset - limit))}
          >
            上一批
          </button>
          <span>
            第 {Math.floor(offset / limit) + 1} 批
            {kinds.length ? ' · 第 ' + (offset + 1) + '–' + last + ' 行' : ''}
          </span>
          <button type="button" className="text-button" disabled={!more} onClick={() => go(offset + limit)}>
            下一批
          </button>
        </>
      )}
      {partial && <span>仅扫描前 5 万行，后续记录未检查{filtered && !matched ? '，无法断定全表无匹配' : ''}。</span>}
    </div>
  );
}

function Cell({ kind, value, name }: { kind: string; value: string;name:string }) {
  if (kind === 'n') return <span className="fr-pill">NULL</span>;
  if (kind === 'b')
    return (
      <span className="fr-pill" title="二进制预览，最多 24 字节">
        {value}
      </span>
    );
  if (!value) return <span className="fr-pill">空字符串</span>;
  if (/^(状态|status|state)$/i.test(name)&&['待确认', '处理中', '已完成', '已归档', '已到账', '已取消', '已关闭'].includes(value))
    return (
      <span
        className="fr-pill"
        data-kind={value === '待确认' ? 'warn' : value === '已完成' || value === '已到账' ? 'good' : ''}
      >
        {value}
      </span>
    );
  return value;
}

export function Database(desk: Panel) {
  const { busy, report, file, choices, options: o, option, run, cancel } = desk;
  const catalog = useCatalog(desk);
  const [part, setPart] = useState<'记录' | '结构' | '索引'>('记录');
  const [queued, queue] = useState(false);
  const current = o.sheet || choices[0];
  const batch = report?.details?.batch;
  const rows = useMemo(() => {
    const data = csvRows(report?.data);
    // Preserve a final one-column blank record omitted by CSV terminators.
    if (batch && data.length === batch.kinds.length) data.push(['']);
    return data;
  }, [report?.data, batch]);
  useEffect(() => {
    setPart('记录');
    queue(false);
  }, [file]);
  useEffect(() => {
    if (!queued) return;
    queue(false);
    if (file && !busy) run();
  }, [queued, busy, run, file]);
  function start(k: string, value: string) {
    if (k !== 'offset') option('offset', '0');
    option(k, value);
    setPart('记录');
    queue(true);
  }
  const related = catalog?.objects.filter((o) => o[2] === current) ?? [];
  const open = !!catalog && !!choices.length;
  const empty = part === '结构' && catalog?.truncated ? '该表未包含在前 5000 个对象中' : undefined;
  return (
    <FileFrame
      structured
      desk={desk}
      accept=".sqlite,.sqlite3,.db,.db3"
      source="数据库"
      action={open ? undefined : '读取数据库'}
      hint={catalog ? undefined : '本地只读查看，最多扫描一张表的前 5 万行。'}
      beforeRun={
        catalog && (
          <span className="sqlv-meta">
            SQLite {catalog.version} · {catalog.encoding}
          </span>
        )
      }
      commands={!open && report && <Export desk={desk} label="导出结构 CSV" />}
    >
      {catalog && (
        <div className="fr-split sqlv-desk">
          <Objects
            catalog={catalog}
            tables={choices}
            current={current}
            busy={busy}
            select={(name) => {
              if (name !== current) start('sheet', name);
            }}
          />
          {open ? (
            <section className="report-card sqlv-view" aria-label="当前数据表">
              <header className="fr-controls">
                <h2 title={current}>{current}</h2>
                <nav aria-label="查看内容">
                  {(['记录', '结构', '索引'] as const).map((tab) => (
                    <button
                      type="button"
                      key={tab}
                      className="text-button"
                      aria-pressed={part === tab}
                      onClick={() => setPart(tab)}
                    >
                      {tab}
                    </button>
                  ))}
                </nav>
                {part === '记录' && (
                  <TextInput
                    type="search"
                    className="fr-query"
                    aria-label="行内容筛选"
                    title="按整行查找，最多扫描前 5 万行"
                    placeholder="搜索前 5 万行"
                    value={o.query ?? ''}
                    onChange={(e) => {
                      option('query', e.target.value);
                      option('offset', '0');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) run();
                    }}
                    disabled={busy}
                  />
                )}
              </header>
              {part === '记录' ? (
                <>
                  <div className="fr-controls">
                    <div className="fr-range">
                      <label>
                        偏移{' '}
                        <TextInput
                          aria-label="起始行偏移"
                          inputMode="numeric"
                          value={o.offset ?? '0'}
                          disabled={busy}
                          onChange={(e) => option('offset', e.target.value)}
                        />
                      </label>
                      <label>
                        每批行数{' '}
                        <TextInput
                          aria-label="每批行数"
                          inputMode="numeric"
                          title="每批最多 5000 行"
                          value={o.limit ?? ''}
                          placeholder="500"
                          disabled={busy}
                          onChange={(e) => {
                            option('limit', e.target.value);
                            option('offset', '0');
                          }}
                        />
                      </label>
                    </div>
                    <div className="file-run-actions">
                      <button
                        type="button"
                        className={
                          busy ? 'secondary-button' : batch ? 'secondary-button run-button' : 'run-button'
                        }
                        onClick={busy ? cancel : run}
                      >
                        {busy ? '取消处理' : '读取数据表'}
                      </button>
                    </div>
                    <BatchControls desk={desk} batch={batch} go={(offset) => start('offset', String(offset))} />
                    {batch && (
                      <Export desk={desk} label={`当前批 CSV · ${batch.kinds.length} 行`} copy="复制当前批 CSV" />
                    )}
                  </div>
                  {batch ? (
                    <RecordTable
                      title={null}
                      scope={batch.table}
                      header={rows[0] ?? []}
                      rows={rows.slice(1)}
                      numbered
                      rowOffset={batch.offset}
                      render={(value, col, row) => <Cell name={rows[0]?.[col]} value={value} kind={batch.kinds[row]?.[col]} />}
                      empty={
                        batch.offset
                          ? '当前偏移没有记录，请返回上一批或调整偏移。'
                          : o.query?.trim()
                            ? '在扫描范围内没有匹配记录。'
                            : '数据表没有记录。'
                      }
                      filterLabel={false}
                    />
                  ) : (
                    !busy && !desk.error && <p className="fr-empty">读取数据表以应用当前条件。</p>
                  )}
                </>
              ) : (
                <Definition kind={part === '结构' ? 'table' : 'index'} objects={related} empty={empty} />
              )}
            </section>
          ) : (
            <p className="fr-empty">数据库没有可供只读查看的普通表，可检查数据库信息或导出结构。</p>
          )}
        </div>
      )}
    </FileFrame>
  );
}
