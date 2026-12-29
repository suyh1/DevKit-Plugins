import { useMemo, useRef, useState } from 'devkit:react';
import { TextInput } from 'devkit:TextControl';
import { FileFrame, Export } from '../../../tool-ui/FileReports';
import { RecordTable } from '../../../tool-ui/RecordGrid';
import type { FileDesk } from '../../../tool-ui/tool-types';
import { encodeColumns, parseColumns } from '../columns';
import type { ParquetView } from '../tool';

type Panel = FileDesk<ParquetView>;
type Fields = ParquetView['fields'];
function Columns({ desk, fields, selected }: { desk: Panel; fields: Fields; selected: Set<string> }) {
  const [open, toggle] = useState(false);
  const [search, find] = useState('');
  const needle = search.trim().toLocaleLowerCase();
  const filtered = fields.filter(({ name }) => name.toLocaleLowerCase().includes(needle));
  const { busy, option, report } = desk;
  const data = report?.details;
  const missing = data?.fields.filter((f) => !!f.missing) ?? [];
  function change(name: string, include: boolean) {
    const next = fields.filter((f) => (f.name === name ? include : selected.has(f.name))).map((f) => f.name);
    if (next.length > 0) option('columns', next.length === fields.length ? '' : encodeColumns(next));
  }
  const count = selected.size + ' / ' + fields.length + ' 列';
  return (
    <aside aria-label="读取字段" className="report-card pq-fields" data-open={open}>
      <button type="button" className="text-button pq-toggle" aria-expanded={open} onClick={() => toggle(!open)}>
        {open ? '收起' : '选择'}读取字段 · {count}
      </button>
      <div className="pq-choices">
        <h2>
          读取字段 <span className="fr-pill">{count}</span>
        </h2>
        <TextInput
          type="search"
          aria-label="查找列名"
          placeholder="查找列名"
          value={search}
          onChange={(e) => find(e.target.value)}
        />
        <div className="pq-list">
          {filtered.map(({ name, type, missing }) => (
            <label key={name}>
              <input
                type="checkbox"
                aria-label={name}
                checked={selected.has(name)}
                disabled={busy || (selected.size === 1 && selected.has(name))}
                onChange={(e) => change(name, e.target.checked)}
              />
              <span title={name}>
                {name}
                {data && missing === 0 && <small className="pq-zero">空值 0</small>}
              </span>
              <code>{type}</code>
            </label>
          ))}
          {!filtered.length && <p role="status">没有匹配的字段</p>}
        </div>
        {data && missing.length > 0 && (
          <div className="pq-null">
            {missing.map((field) => {
              const n = field.missing!;
              return (
                <div key={field.name}>
                  <div>
                    <b>{field.name}</b>
                    <span>
                      空值 <strong>{n}</strong>
                    </span>
                  </div>
                  <progress aria-label={field.name + ' 空值占比'} max={data.read} value={n} />
                  <div>
                    <span>已读 {data.read} 行</span>
                    <strong>{((100 * n) / data.read).toFixed(2)}%</strong>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <button
          type="button"
          className="text-button"
          disabled={busy || selected.size === fields.length}
          onClick={() => {
            option('columns', '');
            find('');
          }}
        >
          恢复全部列
        </button>
        {data && data.read > data.preview.length && <p>空值按本次实读的 {data.read} 行统计，含未预览的记录。</p>}
      </div>
    </aside>
  );
}

function range(offset: number, limit: number, total?: number) {
  if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1) return '';
  const end = Math.min(offset + limit, total ?? Infinity);
  if (total === undefined) return `从第 ${offset + 1} 行起`;
  return end > offset ? `第 ${offset + 1}–${end} 行` : offset === total ? '已到文件末尾' : '偏移超出总行数';
}

export function Parquet(desk: Panel) {
  const { report, options: o, option, file, busy } = desk;
  const data = report?.details;
  // Retain only the schema as controls invalidate the worker result.
  const cache = useRef<{ file?: File; fields: Fields; total: number } | undefined>(undefined);
  if (file !== cache.current?.file) cache.current = undefined;
  if (data) cache.current = { file, fields: data.fields, total: data.total };
  const schema = cache.current;
  const selected = new Set(parseColumns(o.columns, desk.columnNames));
  const count = selected.size;
  const rows = Number(o.limit || Math.max(1, Math.floor(1_000_000 / Math.max(count, 1))));
  const types = useMemo(() => new Map(data?.fields.map((f) => [f.name, f.type])), [data]);
  return (
    <FileFrame
      structured
      desk={desk}
      source="Parquet 文件"
      accept=".parquet,.pq"
      action={count ? '读取 ' + count + ' 列' : '读取所选列'}
      hint={schema ? undefined : '偏移从 0 开始，行数留空时按 100 万个单元格的上限读取。首次读取后可以勾选字段。'}
      beforeRun={
        <div className="fr-range">
          <label>
            偏移{' '}
            <TextInput
              aria-label="起始行偏移"
              inputMode="numeric"
              disabled={busy}
              value={o.offset ?? '0'}
              onChange={(e) => option('offset', e.target.value)}
            />
          </label>
          <label>
            读取行数{' '}
            <TextInput
              aria-label="读取行数"
              inputMode="numeric"
              disabled={busy}
              value={o.limit ?? ''}
              placeholder="自动"
              onChange={(e) => option('limit', e.target.value)}
            />
          </label>
          <span>{range(Number(o.offset || 0), rows, schema?.total)}</span>
        </div>
      }
    >
      {schema && (
        <div className="fr-split pq-desk">
          <Columns desk={desk} fields={schema.fields} selected={selected} />
          {data ? (
            <RecordTable
              title={
                <>
                  <h2>已读 {data.read} 行</h2>
                  <span className="fr-pill">共 {data.total} 行</span>
                  {data.preview.length > 0 && <span>原文件第 {data.offset + 1}–{data.offset + data.preview.length} 行，预览 {data.preview.length} 行</span>}
                </>
              }
              filterLabel="仅筛选预览"
              tools={<Export desk={desk} label={`导出 CSV · ${data.read} 行`} copy="复制本次读取的 CSV" />}
              header={data.columns}
              headerNote={(i) => types.get(data.columns[i])}
              scope="preview"
              rowOffset={data.offset}
              numbered
              rows={data.preview}
              empty="这次没有读到记录，请调整偏移"
              tail={
                data.read > data.preview.length && (
                  <span>
                    已读 {data.read} 行 · 预览止于原文件第 {data.offset + data.preview.length} 行
                  </span>
                )
              }
              render={(value, col, row) =>
                data.nulls[row]?.[col] === '1' ? (
                  <span className="fr-pill">NULL</span>
                ) : (
                  value || <span className="fr-pill">空字符串</span>
                )
              }
            />
          ) : (
            !busy &&
            !desk.error && (
              <p className="fr-empty" role="status">
                共 {schema.total} 行 · 重新读取以更新统计和预览。
              </p>
            )
          )}
        </div>
      )}
    </FileFrame>
  );
}
