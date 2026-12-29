import { useEffect, useMemo, useRef, useState } from 'devkit:react';
import { TextInput } from 'devkit:TextControl';
import { FileFrame, Export } from '../../../tool-ui/FileReports';
import { RecordTable, csvRows } from '../../../tool-ui/RecordGrid';
import type { FileDesk } from '../../../tool-ui/tool-types';
import { fixed, type SheetInfo, type WorkbookInfo } from '../display';

function Summary({ sheet }: { sheet: SheetInfo }) {
  return (
    <>
      <strong>{sheet.name}</strong>
      <span>
        {sheet.rows} 行 × {sheet.columns} 列
      </span>
      {sheet.state !== 'visible' && (
        <b className="fr-pill" data-kind="warn">
          {sheet.state === 'veryHidden' ? '深度隐藏' : '隐藏'}
        </b>
      )}
      <small>
        {sheet.formulas ? '公式 ' + sheet.formulas : '无公式'} ·{' '}
        {sheet.merges ? '合并 ' + sheet.merges : '无合并区域'}
      </small>
    </>
  );
}
function Sheets({
  sheets,
  current,
  busy,
  select,
}: {
  sheets: SheetInfo[];
  current: string;
  busy: boolean;
  select: (name: string) => void;
}) {
  const [search, find] = useState('');
  if (sheets.length < 2) return null;
  const selected = sheets.find((s) => s.name === current);
  const visible = sheets.slice(0, 4);
  if (selected && !visible.includes(selected)) visible[visible.length - 1] = selected;
  const choices = sheets.filter((s) => s.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  return (
    <div className="xlsx-sheets">
      <div role="group" aria-label="工作表标签" className="xlsx-tabs">
        {visible.map((sheet) => (
          <button
            key={sheet.name}
            type="button"
            className="report-card"
            aria-pressed={sheet.name === current}
            title={sheet.name}
            disabled={busy}
            onClick={() => {
              if (sheet.name !== current) select(sheet.name);
            }}
          >
            <Summary sheet={sheet} />
          </button>
        ))}
      </div>
      <div className="xlsx-choices">
        {sheets.length > 4 && (
          <TextInput
            type="search"
            aria-label="查找工作表"
            value={search}
            onChange={(e) => find(e.target.value)}
            placeholder={'查找 ' + sheets.length + ' 张表'}
          />
        )}
        <select
          aria-label="工作表"
          value={choices.includes(selected!) ? current : ''}
          disabled={busy || !choices.length}
          title={current}
          onChange={(e) => {
            select(e.target.value);
            find('');
          }}
        >
          {!choices.includes(selected!) && (
            <option disabled value="">
              {choices.length ? '选择工作表' : '没有匹配的表'}
            </option>
          )}
          {choices.map((sheet) => (
            <option key={sheet.name} value={sheet.name}>
              {sheet.name}
              {sheet.state === 'visible' ? '' : ' · 隐藏'}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function tableData(text: string | undefined, width: number, height: number, header: boolean) {
  const data = csvRows(text);
  const labels = header ? (data.shift() ?? []) : Array.from({ length: width }, (_, i) => '第 ' + (i + 1) + ' 列');
  // CSVs with a final blank row do not have a trailing record in all parsers.
  if (width === 1 && height > data.length) data.push(['']);
  return { data, labels };
}

export default function Workbook(desk: FileDesk<WorkbookInfo>) {
  const { report, file, options, onOpen, busy } = desk;
  const details = report?.details;
  const cache = useRef<{ file?: File; sheets: SheetInfo[] } | undefined>(undefined);
  useEffect(() => {
    if (details) cache.current = { file, sheets: details.sheets };
  }, [file, details]);
  const sheets = details?.sheets ?? (file && file === cache.current?.file ? cache.current.sheets : []);
  const current = details?.selected || options.sheet || sheets[0]?.name || '';
  const sheet = sheets.find((item) => item.name === current);
  const pages = useMemo(() => new Map(), [file]);
  const [tab, choose] = useState('记录');
  const active = (tab === '公式' && !sheet?.formulas) || (tab === '合并' && !sheet?.merges) ? '记录' : tab;
  const decimals = useMemo(() => new Map(details?.decimalPlaces), [details]);
  const { data, labels } = useMemo(() => {
    if (!sheet || !report || !details) return { data: [], labels: [] };
    if (active === '公式') {
      const [labels, ...data] = csvRows(report.rows);
      return { labels, data };
    }
    if (active === '合并') return { labels: ['合并范围'], data: details.ranges.map((r) => [r]) };
    return tableData(report.data, sheet.columns, sheet.rows, sheet.firstIsHeader);
  }, [report, active, sheet, details]);
  function cell(value: string, column: number) {
    if (active === '公式' && column === 2 && value === '未保存结果')
      return (
        <span className="fr-pill" data-kind="warn">
          缓存未知 · 未保存结果
        </span>
      );
    if (active !== '记录') return value;
    if (/^(状态|处理状态|订单状态)$/.test(labels[column]) && value)
      return (
        <span
          className="fr-pill"
          data-kind={
            /^(成功|已完成|已到账|已签收|已收款|已付款|已支付)$/.test(value)
              ? 'good'
              : value.startsWith('待')
                ? 'warn'
                : undefined
          }
        >
          {value}
        </span>
      );
    return fixed(value, decimals.get(column));
  }
  const changes = onOpen && (
    <button type="button" className="text-button" onClick={() => onOpen('excel-compare')}>
      双簿对比
    </button>
  );
  return (
    <FileFrame
      structured
      desk={desk}
      source="工作簿"
      accept=".xlsx"
      action="检查工作簿"
      commands={changes}
      hint={
        sheets.length
          ? busy
            ? ''
            : '待检查 · ' + current + '，重新检查后可查看和导出'
          : '仅读取已保存的公式缓存，不重算公式。'
      }
    >
      <Sheets
        sheets={sheets}
        current={current}
        busy={busy}
        select={(name) => {
          choose('记录');
          desk.option('sheet', name);
        }}
      />
      {sheet && details && (
        <RecordTable
          key={current + ':' + active}
          scope={current + ':' + active}
          saved={pages}
          header={labels}
          rows={data}
          render={cell}
          title={
            <>
              <h2>
                {sheet.name}
                {sheets.length === 1 && ' · ' + sheet.rows + ' 行 × ' + sheet.columns + ' 列'}
              </h2>
              <div className="xlsx-modes" role="group" aria-label="工作簿内容">
                {['记录', '公式', '合并'].map((name, index) => (
                  <button
                    key={name}
                    className="text-button"
                    type="button"
                    aria-pressed={active === name}
                    disabled={(index === 1 && !sheet.formulas) || (index === 2 && !sheet.merges)}
                    onClick={() => choose(name)}
                  >
                    {name}
                    {index === 1 ? ' ' + sheet.formulas : index === 2 ? ' ' + sheet.merges : ''}
                  </button>
                ))}
              </div>
            </>
          }
          tools={<Export desk={desk} label={'导出工作表数据 CSV · ' + sheet.rows + ' 行（公式取缓存值）'} copy="复制当前工作表数据"  />}
          empty="此工作表为空"
          caption={active === '记录' ? '行数据' : active + '明细'}
        />
      )}
    </FileFrame>
  );
}
