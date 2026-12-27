import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'devkit:react';
import { TextInput } from 'devkit:TextControl';
import { parseCsv } from 'devkit:practical';
import type { ReactNode } from 'react';
import { Detail } from './FileReports';

const collator = new Intl.Collator('zh-CN', { numeric: true });
export function csvRows(text?: string): string[][] {
  return text ? parseCsv(text, ',', true, Number.MAX_SAFE_INTEGER) : [];
}

export type Row = { values: string[]; index: number };
type Order = { column: number; descending: boolean };
type Group = { page: number; search: string; order?: Order; column: number };
const initial: Group = { page: 0, search: '', column: 0 };

export function useRecords(data: string[][], scope: string, saved?: Map<string, Group>, size = 50) {
  const [local, setLocal] = useState<{ scope: string; group: Group }>();
  const group = local?.scope === scope ? local.group : (saved?.get(scope) ?? initial);
  const { search, order, column } = group;
  const update = (patch: Partial<Group>) => {
    const next = { ...group, ...patch };
    saved?.set(scope, next);
    setLocal({ scope, group: next });
  };
  const rows = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    const next: Row[] = [];
    data.forEach((values, index) => {
      if (!needle || values.some((value) => value.toLocaleLowerCase().includes(needle)))
        next.push({ values, index });
    });
    if (order)
      next.sort(
        (a, b) =>
          collator.compare(a.values[order.column] || '', b.values[order.column] || '') *
          (order.descending ? -1 : 1),
      );
    return next;
  }, [data, search, order]);
  const pages = Math.ceil(rows.length / size);
  const page = Math.min(group.page, Math.max(0, pages - 1));
  const start = page * size;
  const visible = rows.slice(start, start + size);
  function sort(index: number) {
    const same = order?.column === index;
    update({ page: 0, order: same && order.descending ? undefined : { column: index, descending: same } });
  }
  function th(label: string, index: number, numeric = false, note?: ReactNode) {
    const active = order?.column === index;
    return (
      <th
        scope="col"
        key={index}
        data-numeric={numeric || undefined}
        aria-sort={active ? (order.descending ? 'descending' : 'ascending') : 'none'}
      >
        <button type="button" title={label + ' · 排序'} onClick={() => sort(index)}>
          {label}
          {active ? (order.descending ? ' ↓' : ' ↑') : ''}
          {note && <small>{note}</small>}
        </button>
      </th>
    );
  }
  function filter(label = '筛选记录') {
    return (
      <TextInput
        type="search"
        aria-label={label}
        placeholder={label}
        className="fr-query"
        value={search}
        onChange={(e) => update({ search: e.target.value, page: 0 })}
      />
    );
  }
  function footer(tail?: ReactNode, rowOffset = 0, showNumbers = false) {
    return (
      <footer className="fr-footer">
        <span role="status">
          {(pages > 1 || showNumbers) && !search && !!rows.length
            ? `第 ${start + rowOffset + 1}–${start + rowOffset + visible.length} 条 · `
            : ''}
          {search ? `匹配 ${rows.length} / ${data.length} 条` : `共 ${rows.length} 条`}
          {pages <= 1 && !!rows.length && !search && ' · 已全部显示'}
        </span>
        {tail}
        {pages > 1 && (
          <nav aria-label="记录翻页">
            <button
              type="button"
              className="text-button"
              disabled={!page}
              onClick={() => update({ page: page - 1 })}
            >
              上一页
            </button>
            <select aria-label="记录页码" value={page} onChange={(e) => update({ page: Number(e.target.value) })}>
              {Array.from({ length: pages }, (_, i) => (
                <option value={i} key={i}>
                  第 {i + 1} 页
                </option>
              ))}
            </select>
            <span>/ {pages}</span>
            <button
              type="button"
              className="text-button"
              disabled={page + 1 >= pages}
              onClick={() => update({ page: page + 1 })}
            >
              下一页
            </button>
          </nav>
        )}
      </footer>
    );
  }
  return { visible, filter, th, footer, page, order, search, column, update, total: rows.length };
}

// Fit one table between the file controls and the navigation buttons.
// Small tables keep their natural height. Scrolling never changes the page size.
export function RecordScroll({ label, reset, children }: { label: string; reset: unknown; children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const pane = el.closest<HTMLElement>('.task-pane');
    const table = el.closest<HTMLElement>('.fr-desk');
    function measure() {
      if (!el?.isConnected || !el.clientWidth) return;
      const top = el.getBoundingClientRect().top + (pane?.scrollTop ?? 0);
      const bottom = pane?.getBoundingClientRect().bottom ?? window.innerHeight;
      const nav = table?.querySelector('.fr-footer')?.getBoundingClientRect().height ?? 49;
      const height = Math.max(255, Math.floor(Math.min(window.innerHeight, bottom) - top - nav - 12));
      el.style.setProperty('--fr-grid-height', height + 'px');
    }
    measure();
    let pending = 0;
    // Never synchronously resize an observed ancestor from its own notification.
    const obs = new ResizeObserver(() => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(measure);
    });
    if (table) obs.observe(table);
    if (pane) obs.observe(pane);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(pending);
      obs.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  useEffect(() => {
    if (area.current) area.current.scrollTop = 0;
  }, [reset]);
  return (
    <div className="fr-scroll" role="region" aria-label={label} tabIndex={0} ref={area}>
      {children}
    </div>
  );
}

export function RecordTable({
  title,
  rows,
  header,
  scope,
  saved,
  tools,
  info,
  empty = '没有记录',
  render,
  caption = '行数据',
  numeric,
  rowOffset = 0,
  filterLabel,
  headerNote,
  tail,
  numbered,
}: {
  title: ReactNode;
  rows: string[][];
  header: string[];
  scope: string;
  saved?: Map<string, Group>;
  tools?: ReactNode;
  info?: ReactNode;
  empty?: string;
  render?: (value: string, col: number, index: number) => ReactNode;
  caption?: string;
  numeric?: Set<number>;
  rowOffset?: number;
  filterLabel?: string | false;
  headerNote?: (column: number) => ReactNode;
  tail?: ReactNode;
  numbered?: boolean;
}) {
  const grid = useRecords(rows, scope, saved);
  const [selected, setSelected] = useState<Row>();
  const numberCols = useMemo(() => {
    if (numeric) return numeric;
    const numbers = new Set<number>();
    header.forEach((name, index) => {
      if (/^(id|编号|序号)$/i.test(name)) return;
      let found = false;
      for (const row of rows.slice(0, 80)) {
        const value = row[index];
        if (!value) continue;
        if (!/^-?\d+(\.\d+)?(%| ms| MB)?$/.test(value)) return;
        found = true;
      }
      if (found) numbers.add(index);
    });
    return numbers;
  }, [header, rows, numeric]);
  const width = 20;
  const first = grid.column;
  const columns = header.slice(first, first + width);
  return (
    <section aria-label={caption} className="report-card fr-records">
      {(title || tools || header.length > width || filterLabel !== false) && (
        <header className="fr-controls">
          {title}
          {header.length > width && (
            <nav aria-label="浏览字段">
              <button
                type="button"
                className="text-button"
                disabled={!first}
                onClick={() => grid.update({ column: first - width })}
              >
                前 {width} 列
              </button>
              <span>
                {first + 1}–{first + columns.length} / {header.length} 列
              </span>
              <button
                type="button"
                className="text-button"
                disabled={first + width >= header.length}
                onClick={() => grid.update({ column: first + width })}
              >
                后 {width} 列
              </button>
            </nav>
          )}
          {rows.length > 0 && filterLabel !== false && grid.filter(filterLabel)}
          {tools}
        </header>
      )}
      {info}
      {grid.visible.length > 0 ? (
        <RecordScroll label={caption + '表格'} reset={grid.visible[0]?.values}>
          <table>
            <thead>
              <tr>
                {columns.map((label, i) =>
                  grid.th(
                    label || '第 ' + (first + i + 1) + ' 列',
                    first + i,
                    numberCols.has(first + i),
                    headerNote?.(first + i),
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {grid.visible.map((row) => (
                <tr key={row.index}>
                  {columns.map((_, i) => {
                    const col = first + i,
                      value = row.values[col] ?? '';
                    const content = render?.(value, col, row.index) ?? value;
                    return (
                      <td key={col} data-numeric={numberCols.has(col) || undefined} title={value}>
                        {i === 0 ? (
                          <button
                            type="button"
                            className="fr-open"
                            aria-label={'查看第 ' + (row.index + rowOffset + 1) + ' 条完整记录'}
                            onClick={() => setSelected(row)}
                          >
                            {content || '—'}
                          </button>
                        ) : (
                          content
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </RecordScroll>
      ) : (
        <p className="fr-empty">{rows.length ? '未找到匹配记录' : empty}</p>
      )}
      {grid.footer(tail, numbered ? rowOffset : 0, numbered)}
      {selected && (
        <Detail
          title={'第 ' + (selected.index + rowOffset + 1) + ' 条 · 完整记录'}
          close={() => setSelected(undefined)}
        >
          <dl className="fr-values">
            {header.map((label, i) => (
              <div key={i}>
                <dt>{label || '第 ' + (i + 1) + ' 列'}</dt>
                <dd>{render?.(selected.values[i] ?? '', i, selected.index) ?? selected.values[i] ?? ''}</dd>
              </div>
            ))}
          </dl>
        </Detail>
      )}
    </section>
  );
}
