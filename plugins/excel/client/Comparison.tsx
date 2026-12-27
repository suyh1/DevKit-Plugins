import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'devkit:react';
import { TextInput } from 'devkit:TextControl';
import { Detail, FileFrame, Export } from '../../../tool-ui/FileReports';
import { RecordScroll, csvRows, useRecords } from '../../../tool-ui/RecordGrid';
import type { FileDesk } from '../../../tool-ui/tool-types';
import { delta, fixed, kinds, type ComparisonInfo } from '../display';

function value(raw: string) {
  return /^'-\d/.test(raw) ? raw.slice(1) : raw;
}
function pair(record: string[], places: number) {
  const [sheet, address, kind, rawBefore, rawAfter, source, target, cache] = record;
  const before =
    kind === '常量' || kind === '缓存' || kind === '公式' || kind === '缓存未知' ? value(rawBefore) : rawBefore;
  const after =
    kind === '常量' || kind === '缓存' || kind === '公式' || kind === '缓存未知' ? value(rawAfter) : rawAfter;
  const diff = cache !== '未知' ? delta(before, after, places) : undefined;
  return {
    sheet,
    address,
    kind,
    before: fixed(before, places) || '—',
    after: fixed(after, places) || '—',
    source,
    target,
    cache,
    diff,
  };
}

function Readout({
  record,
  places,
  inspect,
  close,
  side,
}: {
  record: string[];
  places: number;
  inspect: () => void;
  close: () => void;
  side: boolean;
}) {
  const { sheet, address, kind, before, after, diff, cache, source, target } = pair(record, places);
  const major = diff ? Math.max(Number(before), Number(after)) : 0;
  return (
    <div className="xlsx-readout" data-side={side}>
      <header>
        <b>
          {sheet} · {address}
        </b>
        <span>{kind}</span>
        <button type="button" className="text-button" onClick={close}>
          收起详情
        </button>
      </header>
      <dl>
        <div>
          <dt>基准值</dt>
          <dd>{before}</dd>
        </div>
        <div>
          <dt>待查值</dt>
          <dd>{after}</dd>
        </div>
        <div>
          <dt>差额</dt>
          <dd data-diff={diff?.sign}>{diff?.result ?? (cache === '未知' ? '待核' : '—')}</dd>
        </div>
      </dl>
      {side && major > 0 && Math.min(Number(before), Number(after)) >= 0 && (
        <div className="xlsx-scale">
          <label>
            基准 <meter min={0} max={major} value={Number(before)} />
            {before}
          </label>
          <label>
            待查 <meter min={0} max={major} value={Number(after)} />
            {after}
          </label>
        </div>
      )}
      {(source || target || cache) && (
        <dl>
          <div>
            <dt>基准公式</dt>
            <dd>{source || '无'}</dd>
          </div>
          <div>
            <dt>待查公式</dt>
            <dd>{target || '无'}</dd>
          </div>
          <div>
            <dt>缓存</dt>
            <dd>{cache === '未知' ? '未知 · 需重算后核对' : cache || '—'}</dd>
          </div>
        </dl>
      )}
      <button type="button" className="text-button" onClick={inspect}>
        查看全部八列
      </button>
    </div>
  );
}

function ComparisonRows({
  desk,
  meta,
  data,
  header,
  filters,
}: {
  desk: FileDesk;
  meta: ComparisonInfo;
  data: string[][];
  header: string[];
  filters: React.ReactNode;
}) {
  const grid = useRecords(data, 'changes');
  const table = useRef<HTMLElement>(null);
  const [wide, setWide] = useState(false);
  const [choice, select] = useState<number | null>();
  const [expanded, expand] = useState(false);
  const [modal, show] = useState(false);
  const narrow = !wide;
  const side = grid.visible.length > 5 && wide;
  useEffect(() => {
    const area = table.current;
    if (!area) return;
    const obs = new ResizeObserver(() => setWide(area.clientWidth >= 980));
    obs.observe(area);
    return () => obs.disconnect();
  }, []);
  useEffect(() => {
    select(undefined);
    expand(false);
    show(false);
  }, [grid.page, grid.search, grid.order]);
  const picked =
    choice === null
      ? undefined
      : (grid.visible.find((row) => row.index === choice) ?? (wide ? grid.visible[0] : undefined));
  function toggle(index: number) {
    const open = picked?.index !== index;
    select(open ? index : null);
    expand(open);
    if (open && narrow)
      requestAnimationFrame(() =>
        table.current?.querySelector('.xlsx-inline')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
      );
  }
  function close() {
    const trigger = table.current?.querySelector<HTMLButtonElement>('button[aria-expanded=true]');
    select(null);
    expand(false);
    if (trigger) {
      trigger.focus({ preventScroll: true });
      trigger.scrollIntoView({ block: 'nearest' });
    }
  }
  const readout = picked && (
    <Readout
      record={picked.values}
      places={meta.decimals[picked.index] ?? 0}
      inspect={() => show(true)}
      close={close}
      side={side}
    />
  );
  return (
    <section ref={table} className="report-card fr-records xlsx-diff" aria-label="差异表">
      <header className="fr-controls">
        {filters}
        {data.length > 0 && grid.filter('查找坐标或值')}
        <Export desk={desk} label={'下载差异 CSV · ' + meta.rows + ' 项'} copy="复制前 500 项摘要" />
      </header>
      {data.length > 0 && grid.visible.length > 0 ? (
        <div className="xlsx-diff-main" data-side={side && !!picked}>
          <RecordScroll label="双簿差异记录" reset={grid.visible[0]?.values}>
            <table>
              <thead>
                <tr>
                  {grid.th('工作表 / 坐标', 0)}
                  {grid.th('变化类型', 2)}
                  {grid.th('基准', 3, true)}
                  {grid.th('待查', 4, true)}
                  <th scope="col" data-numeric>
                    差额
                  </th>
                </tr>
              </thead>
              <tbody>
                {grid.visible.map((row) => {
                  const current = picked?.index === row.index;
                  const { sheet, address, kind, before, after, diff, cache } = pair(
                    row.values,
                    meta.decimals[row.index] ?? 0,
                  );
                  return (
                    <Fragment key={row.index}>
                      <tr data-current={current}>
                        <td>
                          <button
                            className="fr-open"
                            type="button"
                            aria-expanded={current}
                            onClick={() => toggle(row.index)}
                            title={sheet + ' · ' + address}
                          >
                            <span>{sheet}</span> <b>{address}</b>
                          </button>
                        </td>
                        <td>
                          {kind}
                          {cache === '未知' && (
                            <span className="fr-pill" data-kind="warn">
                              待核
                            </span>
                          )}
                        </td>
                        <td data-numeric title={before}>
                          {before}
                        </td>
                        <td data-numeric title={after}>
                          {after}
                        </td>
                        <td data-numeric data-diff={diff?.sign}>
                          {diff?.result ?? (cache === '未知' ? '待核' : '—')}
                        </td>
                      </tr>
                      {current && narrow && expanded && (
                        <tr className="xlsx-inline">
                          <td colSpan={5}>{readout}</td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </RecordScroll>
          {side && picked && (
            <aside aria-label="所选单元格">
              {readout}
              {meta.hidden.length > 0 && (
                <details className="xlsx-hidden">
                  <summary>隐藏表 · {meta.hidden.length} 张</summary>
                  {meta.hidden.map((name) => (
                    <p key={name}>{name}</p>
                  ))}
                </details>
              )}
              <p>按坐标比较，不重算公式。下载包含当前比较范围内全部八列。</p>
            </aside>
          )}
        </div>
      ) : (
        <p className="fr-empty">{data.length ? '未找到匹配的单元格' : '范围内未发现差异'}</p>
      )}
      {!side && wide && readout}
      {grid.footer(
        <>
          {!side && meta.hidden.length > 0 && (
            <details className="xlsx-hidden">
              <summary>隐藏表 · {meta.hidden.length} 张</summary>
              {meta.hidden.map((name) => (
                <p key={name}>{name}</p>
              ))}
            </details>
          )}
          <small>按坐标比较 · 不重算公式</small>
        </>,
      )}
      {modal && picked && (
        <Detail title="完整差异 · 八列" close={() => show(false)}>
          <dl className="fr-values">
            {header.map((label, index) => (
              <div key={index}>
                <dt>{label}</dt>
                <dd>{picked.values[index] || '—'}</dd>
              </div>
            ))}
          </dl>
        </Detail>
      )}
    </section>
  );
}

export default function Comparison(desk: FileDesk<ComparisonInfo>) {
  const { report, options, option, busy, choices, file, right } = desk;
  const meta = report?.details;
  const id = useId();
  const sheetInput = useRef<HTMLInputElement>(null);
  const saved = useRef<{ file?: File; right?: File; sheet: string; meta: ComparisonInfo } | undefined>(undefined);
  const sheet = options.sheet ?? '';
  const [loaded, setLoaded] = useState<{ blob: Blob; header: string[]; rows: string[][] }>();
  const [problem, fail] = useState(false);
  useEffect(() => {
    const blob = report?.blob;
    if (!blob || !meta) {
      setLoaded(undefined);
      fail(false);
      return;
    }
    saved.current = { file, right, sheet, meta };
    let current = true;
    blob
      .text()
      .then((text) => {
        if (!current) return;
        const [header, ...rows] = csvRows(text);
        setLoaded({ blob, header, rows });
      })
      .catch(() => {
        if (current) fail(true);
      });
    return () => {
      current = false;
    };
  }, [report, meta, file, right, sheet]);
  const cache = saved.current;
  const counts =
    meta?.counts ??
    (cache?.file === file && cache?.right === right && cache?.sheet === sheet ? cache?.meta.counts : undefined);
  const totals = useMemo(() => (counts ? Object.values(counts).reduce((n, m) => n + m, 0) : 0), [counts]);
  const filters = (
    <>
      <TextInput
        ref={sheetInput}
        className="xlsx-sheet"
        list={id}
        aria-label="指定工作表"
        value={sheet}
        disabled={busy}
        placeholder="全部工作表"
        onChange={(e) => {
          const point = e.target.selectionStart;
          option('sheet', e.target.value);
          if (report)
            requestAnimationFrame(() => {
              const next = sheetInput.current;
              if (next && document.activeElement === document.body) {
                next.focus({ preventScroll: true });
                next.setSelectionRange(point, point);
              }
            });
        }}
      />
      <datalist id={id}>
        {choices.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <select
        aria-label="显示并导出"
        value={options.kind || '全部变化'}
        disabled={busy}
        onChange={(e) => option('kind', e.target.value)}
      >
        {kinds.map((k) => (
          <option key={k} value={k}>
            {k}
            {counts ? ' · ' + (k === '全部变化' ? totals : (counts[k] ?? 0)) : ''}
          </option>
        ))}
      </select>
      {counts && (
        <span className="xlsx-counts">
          {Object.entries(counts).map(([label, count]) => (
            <span key={label}>
              {label} {count}
            </span>
          ))}
        </span>
      )}
    </>
  );
  return (
    <FileFrame structured desk={desk} accept=".xlsx" source="基准" second="待查" action="比较工作簿">
      {meta && loaded && loaded.blob === report?.blob ? (
        <ComparisonRows desk={desk} meta={meta} filters={filters} header={loaded.header} data={loaded.rows} />
      ) : (
        <section className="report-card fr-controls">
          {filters}
          <span role={problem ? 'alert' : 'status'} className="fr-hint">
            {problem
              ? '读取差异失败，请重新比较。'
              : meta
                ? '正在整理差异…'
                : busy
                  ? ''
                  : file && right
                    ? '待比较 · 按当前条件重新比较'
                    : '可留空表名。按坐标比较，不重算公式。'}
          </span>
        </section>
      )}
    </FileFrame>
  );
}
