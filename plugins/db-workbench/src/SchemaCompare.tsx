import { useActionFocus } from '../../../tool-ui/useActionFocus';
import { useState, useRef, useEffect, useMemo } from 'react';
import { isOpsDesktop, opsRequest } from 'devkit:v1/operations';
import { saveText } from 'devkit:v1/files';
import { Modal } from 'devkit:v1/forms';
import { snapshot, schemaDiff, renderDiff, dictionary, needsMapping, tableLabel, type TableInfo, type Snapshot } from './schema-diff';

type Connection = { id: string; database: string; engine: string; name: string };
type Entry = { name: string; schema?: string; table?: string };
type Details = Pick<TableInfo, 'columns' | 'indexes'>;
const snapshotName = (doc: Snapshot, role: string) =>
  [doc.database.trim() || doc.engine, role].map((value) => value.replace(/[\\/?%*:|"<>]/g, '_').slice(0, 44)).join('-');
const databaseLabel = (s: Snapshot) => (s.database.trim() ? s.database : s.engine === 'sqlite' ? '未记录文件路径' : '库名未知');
function Capture({
  label,
  connections,
  value,
  apply,
  canExport,
}: {
  label: string;
  connections: Connection[];
  value?: Snapshot;
  apply: (x?: Snapshot, source?: string) => void;
  canExport: boolean;
}) {
  const [id, pick] = useState(''),
    [tables, setTables] = useState<Entry[]>([]),
    [selected, select] = useState<number[]>([]);
  const [busy, working] = useState(false),
    [message, note] = useState('');
  const returnToExport = useActionFocus(busy);
  const [batchSize, setBatchSize] = useState(1);
  const current = connections.find((c) => c.id === id);
  const [name, nameSource] = useState('');
  const seq = useRef(0);
  useEffect(
    () => () => {
      ++seq.current;
    },
    [],
  );
  async function run(fn: (token: number) => Promise<void>) {
    const token = ++seq.current;
    working(true);
    note('');
    try {
      await fn(token);
    } catch (error) {
      if (seq.current === token) note('操作未完成，无法核实结果。' + (error as Error).message);
    } finally {
      if (seq.current === token) working(false);
    }
  }
  return (
    <section className="db-capture" aria-label={label}>
      <h3>
        {label}
        {(current || value) && <span>{current?.name || name}</span>}
      </h3>
      <label className="ops-field">
        从文件导入{label} JSON
        <input
          type="file"
          accept=".json"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file)
              void run(async (token) => {
                if (file.size > 4_000_000) throw Error('快照文件不能超过 4 MB。');
                const doc = snapshot(JSON.parse(await file.text()));
                if (token === seq.current) {
                  pick('');
                  nameSource(file.name);
                  setTables([]);
                  select([]);
                  apply(doc, file.name);
                  note('已导入' + label + '快照。');
                }
              });
          }}
        />
      </label>
      <label className="ops-field">
        或从连接采集
        <select
          value={id}
          disabled={busy}
          onChange={(e) => {
            pick(e.target.value);
            nameSource('');
            select([]);
            setTables([]);
            apply(undefined);
            note('');
          }}
        >
          <option value="">选择关系数据库</option>
          {connections
            .filter((c) => c.engine !== 'redis')
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.engine}
              </option>
            ))}
        </select>
      </label>
      {current && (
        <button
          disabled={busy}
          className="secondary-button"
          onClick={() =>
            void run(async (token) => {
              setTables([]);
              select([]);
              apply(undefined);
              const r = await opsRequest<{ tables: Entry[]; detailBatch?: number }>('db-workbench', 'schema', { id, summary: true });
              if (token !== seq.current) return;
              setBatchSize(r.detailBatch === 8 ? 8 : 1);
              setTables(r.tables);
              note(r.tables.length ? '仅比较所选表，最多 64 张。' : '没有可见表。');
            })
          }
        >
          列出可见表
        </button>
      )}
      {!!tables.length && current && (
        <>
          <div style={{ overflow: 'auto', maxHeight: '22vh', overflowWrap: 'anywhere' }}>
            {tables.map((t, i) => (
              <label key={i} style={{ display: 'block' }}>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={selected.includes(i)}
                  onChange={(e) => {
                    apply(undefined);
                    select(e.target.checked ? [...selected, i] : selected.filter((x) => x !== i));
                  }}
                />{' '}
                {tableLabel(t.schema || '', t.table || t.name)}
              </label>
            ))}
          </div>
          <button
            className="run-button"
            disabled={busy || !selected.length || selected.length > 64}
            onClick={() =>
              void run(async (token) => {
                apply(undefined);
                const captured: TableInfo[] = [];
                let bytes = 0;
                for (let start = 0; start < selected.length; start += batchSize) {
                  const batch = selected
                    .slice(start, start + batchSize)
                    .map((i) => ({ table: tables[i].table || tables[i].name, schema: tables[i].schema }));
                  note('正在读取 ' + (start + 1) + (batch.length > 1 ? '–' + (start + batch.length) : '') + ' / ' + selected.length);
                  const details =
                    batch.length === 1
                      ? [await opsRequest<Details>('db-workbench', 'table-details', { id, ...batch[0] })]
                      : (await opsRequest<{ details: Details[] }>('db-workbench', 'table-details', { id, tables: batch })).details;
                  if (token !== seq.current) return;
                  if (details?.length !== batch.length) throw Error('主机未返回全部表结构，请重新列出可见表。');
                  batch.forEach(({ table, schema }, i) => {
                    const data = details[i];
                    captured.push({ name: table, schema: schema || '', columns: data.columns, indexes: data.indexes });
                    bytes += new Blob([JSON.stringify(captured.at(-1))]).size;
                  });
                  if (bytes > 4_000_000) throw Error('结构超过 4 MB，已停止读取后续表。请减少表数。');
                }
                const doc = snapshot({
                  version: 1,
                  state: 'complete',
                  captured: new Date().toISOString(),
                  tables: captured,
                  database: current.engine === 'sqlite' ? '' : current.database,
                  engine: current.engine,
                });
                if (new Blob([JSON.stringify(doc)]).size > 4_000_000) throw Error('结构超过 4 MB，请减少表数。');
                apply(doc, current.name);
                note('采集完成');
              })
            }
          >
            采集已选 {selected.length} 张表
          </button>
        </>
      )}
      {busy && (
        <button
          onClick={() => {
            ++seq.current;
            working(false);
            note('已停止后续采集，当前请求结果将丢弃。');
          }}
        >
          取消
        </button>
      )}
      {value && (
        <>
          <p>
            {value.engine} · {databaseLabel(value)} · {value.tables.length} 张表 · {new Date(value.captured).toLocaleString()}
          </p>
          {canExport && (
            <div className="ops-toolbar" onClickCapture={() => returnToExport()}>
              <button
                disabled={busy}
                className="text-button"
                onClick={() =>
                  void run(async () =>
                    note(
                      await saveText(
                        JSON.stringify(value),
                        snapshotName(value, current?.name || name) + '-' + label + '-结构快照.json',
                      ),
                    ),
                  )
                }
              >
                另存 JSON 快照
              </button>
              <button
                disabled={busy}
                className="text-button"
                onClick={() =>
                  void run(async () =>
                    note(await saveText(dictionary(value), snapshotName(value, current?.name || name) + '-' + label + '-数据字典.md')),
                  )
                }
              >
                另存 Markdown 字典
              </button>
            </div>
          )}
        </>
      )}
      {message && <p role={message.startsWith('操作未完成') ? 'alert' : 'status'}>{message}</p>}
    </section>
  );
}
export function SchemaCompare({ connections, close, canExport }: { connections: Connection[]; close: () => void; canExport: boolean }) {
  const [a, setA] = useState<Snapshot>(),
    [b, setB] = useState<Snapshot>(),
    [mapped, confirmMap] = useState(false),
    [message, note] = useState(''),
    [filter, search] = useState(''),
    [limit, more] = useState(50);
  const [left, leftName] = useState(''),
    [right, rightName] = useState('');
  const [only, setOnly] = useState(true),
    [inspect, details] = useState(false);
  const result = useMemo(() => {
    if (!a || !b || (a.engine === b.engine && !mapped && needsMapping(a, b))) return;
    try {
      return { rows: schemaDiff(a, b, mapped, !only) };
    } catch (error) {
      return { error: (error as Error).message };
    }
  }, [a, b, mapped, only]);
  const [target, chooseTable] = useState(''),
    [kind, chooseKind] = useState('');
  const byTable = useMemo(() => {
    const counts = new Map<string, Map<string, number>>();
    for (const { table, item, field } of result?.rows ?? []) {
      if (!(table + ' ' + item + ' ' + field).includes(filter)) continue;
      const types = counts.get(table) ?? new Map<string, number>();
      const type = item.split(' ')[0];
      types.set(type, (types.get(type) ?? 0) + 1);
      counts.set(table, types);
    }
    return Array.from(counts);
  }, [result, filter]);
  function selectObject(table: string, type: string) {
    chooseTable(table);
    chooseKind(type);
    more(50);
    note('');
  }
  const rows = useMemo(
    () =>
      result?.rows?.filter(
        (x) =>
          (!target || target === x.table) &&
          (!kind || x.item.split(' ')[0] === kind) &&
          (x.table + ' ' + x.item + ' ' + x.field).includes(filter),
      ),
    [result, target, kind, filter],
  );
  const exportable = isOpsDesktop() || canExport;
  const reset = () => {
    details(false);
    setOnly(true);
    note('');
    confirmMap(false);
    chooseTable('');
    chooseKind('');
    search('');
    more(50);
  };
  return (
    <Modal title="结构快照对比" closeLabel="关闭对比" wide className="db-compare" close={close}>
      <div className="db-compare-layout" data-inspect={inspect}>
        <div className="db-sources">
          <p>仅查元数据，按相同引擎、模式、表名和字段名比较。单侧可见不表示已删除。默认值和索引定义可能含业务常量，请核对后再导出。</p>
          <div className="db-sides">
            <Capture
              label="基准"
              connections={connections}
              value={a}
              apply={(x, name) => {
                reset();
                setA(x);
                leftName(name ?? '');
              }}
              canExport={exportable}
            />
            <Capture
              label="对照"
              connections={connections}
              value={b}
              apply={(x, name) => {
                reset();
                setB(x);
                rightName(name ?? '');
              }}
              canExport={exportable}
            />
          </div>
          {a && b && a.engine === b.engine && needsMapping(a, b) && (
            <label className="ops-check-row db-map">
              <input
                type="checkbox"
                checked={mapped}
                onChange={(e) => {
                  reset();
                  confirmMap(e.target.checked);
                }}
              />
              <span>
                确认将基准（{left} · {databaseLabel(a)}）与对照（{right} · {databaseLabel(b)}）的同模式同名表配对
              </span>
            </label>
          )}
          {result?.error && <p role="alert">{result.error}</p>}
          {rows && (
            <button type="button" className="run-button db-narrow" onClick={() => details(true)}>
              查看对比结果（{rows.length}）
            </button>
          )}
        </div>
        {a && b && rows && result?.rows && (
          <section className="db-differences">
            <header>
              <button className="secondary-button db-narrow" onClick={() => details(false)}>
                返回选择两端
              </button>
              <div className="db-source-names">
                <strong>
                  基准 · {left} / {databaseLabel(a)} · {a.tables.length} 表
                </strong>
                <strong>
                  对照 · {right} / {databaseLabel(b)} · {b.tables.length} 表
                </strong>
              </div>
              <label>
                <input
                  type="checkbox"
                  checked={only}
                  onChange={(e) => {
                    setOnly(e.target.checked);
                    selectObject('', '');
                  }}
                />
                仅看差异
              </label>
            </header>
            <div className="ops-toolbar">
              <label className="ops-field">
                差异类别
                <select value={kind} onChange={(e) => selectObject(target, e.target.value)}>
                  <option value="">全部类别</option>
                  <option value="表">采集范围</option>
                  <option>字段</option>
                  <option>索引</option>
                </select>
              </label>
              <input
                aria-label="筛选表、字段、索引"
                placeholder="筛选表、字段、索引"
                value={filter}
                onChange={(e) => {
                  search(e.target.value);
                  selectObject('', kind);
                }}
              />
              <span>
                筛选出 {rows.length} / {result.rows.length} 项{only ? '差异' : '记录'}
              </span>
              {exportable && (
                <button
                  className="secondary-button"
                  disabled={!rows.length}
                  onClick={() =>
                    void saveText(renderDiff(rows), snapshotName(a, b.database || b.engine) + '-筛选结果-' + rows.length + '.md')
                      .then(note)
                      .catch((e) => note(e.message))
                  }
                >
                  另存筛选结果 Markdown
                </button>
              )}
            </div>
            {message && <p role={message.startsWith('操作未完成') ? 'alert' : 'status'}>{message}</p>}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, overflowWrap: 'anywhere' }}>
              <nav aria-label="有差异的表和对象" style={{ flex: '1 1 185px', minWidth: 0, maxHeight: '30vh', overflow: 'auto' }}>
                <button className="text-button" aria-pressed={!target} onClick={() => selectObject('', '')}>
                  全部表（{byTable.length}）
                </button>
                {byTable.map(([table, types]) => (
                  <details key={table}>
                    <summary>
                      {table}（{Array.from(types.values()).reduce((a, b) => a + b, 0)}）
                    </summary>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginInlineStart: 12 }}>
                      <button className="text-button" aria-pressed={target === table && !kind} onClick={() => selectObject(table, '')}>
                        整张表
                      </button>
                      {Array.from(types, ([type, count]) => (
                        <button
                          key={type}
                          className="text-button"
                          aria-pressed={target === table && kind === type}
                          onClick={() => selectObject(table, type)}
                        >
                          {type === '表' ? '采集范围' : type}（{count}）
                        </button>
                      ))}
                    </div>
                  </details>
                ))}
              </nav>
              <div
                key={JSON.stringify([target, kind, filter])}
                style={{ flex: '3 1 300px', minWidth: 0, maxHeight: '35vh', overflow: 'auto' }}
              >
                {target && (
                  <strong>
                    {target} · {kind || '全部类别'}
                  </strong>
                )}
                {!rows.length && <p>{only ? '当前范围没有匹配的差异。' : '未找到匹配的记录。'}</p>}
                {rows.slice(0, limit).map((x) => (
                  <details key={JSON.stringify([x.table, x.item, x.field])}>
                    <summary>
                      {x.table} · {x.item} · {x.field}
                      {x.before === x.after ? ' · 一致' : ''}
                    </summary>
                    <p>基准　{x.before || '空'}</p>
                    <p>对照　{x.after || '空'}</p>
                  </details>
                ))}
                {rows.length > limit && <button onClick={() => more(limit + 50)}>再显示 50 条</button>}
              </div>
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
}
