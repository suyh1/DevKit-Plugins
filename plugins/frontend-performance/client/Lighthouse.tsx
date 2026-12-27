import { useMemo, useState, useRef } from 'devkit:react';
import { TextInput } from 'devkit:TextControl';
import { FileFrame, Export, Detail } from '../../../tool-ui/FileReports';
import { csvRows } from '../../../tool-ui/RecordGrid';
import type { FileDesk } from '../../../tool-ui/tool-types';
import type { LighthouseView } from '../lighthouse';

const fields = [
  ['lcp', 'LCP', '最大内容绘制', 'ms'],
  ['cls', 'CLS', '布局偏移', ''],
  ['tbt', 'TBT', '总阻塞时间', 'ms'],
  ['size', '传输体积', '字节', 'B'],
] as const;
const number = (s: string) => s !== '' && Number.isFinite(Number(s));
const fmt = (s: string, unit: string) => s + (unit && number(s) ? ' ' + unit : '');
const sign = (s: string) => (Number(s) > 0 ? '+' + s : s);
function judge(row: string[], pending: boolean) {
  const [, unit, base, value, , , absolute, , decision, issues] = row;
  if (!number(base) || !number(value)) return ['无法判断', ''];
  if (issues) return ['环境不同 · 仅读数', ''];
  if (pending) return ['待重新对比', ''];
  if (absolute && Number(value) > Number(absolute))
    return [
      '超预算 ' +
        fmt(
          String(Number((Number(value) - Number(absolute)).toFixed(6))),
          unit === '无量纲' ? '' : unit === '字节' ? 'B' : unit,
        ),
      'bad',
    ];
  if (decision.includes('退化超限')) return ['退化超限', 'bad'];
  return [decision, decision === '未超限' ? 'good' : ''];
}
type Panel = FileDesk<LighthouseView>;
type CardProps = {
  row: string[];
  index: number;
  selected: boolean;
  choose: () => void;
  details: () => void;
  pending: boolean;
};
function Metric({ row, index, selected, choose, details, pending }: CardProps) {
  const [, name, label, unit] = fields[index];
  const [, , base, value, delta, ratio, max, increase, , , audit] = row;
  const [status, tone] = judge(row, pending);
  const missing = !number(base) || !number(value);
  const scale = Math.max(1e-9, Number(base), Number(value));
  return (
    <section className="report-card lh-card" data-selected={selected} data-metric={fields[index][0]}>
      <header>
        <button
          type="button"
          className="text-button"
          aria-pressed={selected}
          onClick={choose}
          aria-label={'设置 ' + name + ' 预算'}
        >
          <strong>{name}</strong> <span>{label}</span>
        </button>
        <b className="fr-pill" data-kind={tone}>
          {status}
        </b>
      </header>
      {missing ? (
        <div className="lh-missing">
          <b>{!number(value) ? '本次未采集' : fmt(value, unit)}</b>
          <span>
            {!number(base) ? '基准' + base + ' ' : ''}
            {!number(value) ? '待查' + value + ' ' : ''} · {audit}
          </span>
          <button type="button" className="text-button" onClick={details}>
            查看详情
          </button>
        </div>
      ) : (
        <>
          <div className="lh-value">
            <strong>{fmt(value, unit)}</strong>
            {delta && (
              <b data-sign={Math.sign(Number(delta))}>
                {fmt(sign(delta), unit)}
                {ratio && ' · ' + sign(String(Number(Number.parseFloat(ratio).toFixed(1)))) + '%'}
              </b>
            )}
          </div>
          {[base, value].map((amount, i) => (
            <div className="lh-comparison" key={i}>
              <span>{i ? '待查' : '基准'}</span>
              <div>
                <i data-kind={i ? tone : 'base'} style={{ width: (100 * Number(amount)) / scale + '%' }} />
              </div>
              <span>{fmt(amount, unit)}</span>
            </div>
          ))}
          <footer>
            <span>
              {!pending && max ? '预算 ' + fmt(max, unit) : audit}
              {!pending && increase && ' · 允许增加 ' + fmt(increase, unit)}
            </span>
            <button type="button" className="text-button" onClick={details}>
              查看详情
            </button>
          </footer>
        </>
      )}
    </section>
  );
}

function Budget({ desk, index, select }: { desk: Panel; index: number; select: (value: number) => void }) {
  const [key, name, , unit] = fields[index];
  return (
    <div className="fr-range lh-budget">
      <select aria-label="预算指标" value={index} onChange={(e) => select(Number(e.target.value))}>
        {fields.map(([, label, , symbol], n) => (
          <option key={n} value={n}>
            {label}
            {symbol ? ' · ' + symbol : ' · 无量纲'}
          </option>
        ))}
      </select>
      {['', 'Delta'].map((suffix) => {
        const title = suffix ? '允许增加' : '绝对预算';
        const k = key + suffix;
        return (
          <label key={k}>
            {title}
            <TextInput
              type="number"
              min={0}
              step="any"
              aria-label={name + ' ' + title}
              disabled={desk.busy}
              value={desk.options[k] ?? ''}
              placeholder="未设"
              onChange={(e) => desk.option(k, e.target.value)}
            />
            {unit}
          </label>
        );
      })}
    </div>
  );
}
export function Lighthouse(desk: Panel) {
  const { report, file, right } = desk;
  const [selected, choose] = useState(0);
  const [details, show] = useState<number>();
  const [all, toggle] = useState(false);
  const prior = useRef<{ file?: File; right?: File; report: NonNullable<Panel['report']> } | undefined>(undefined);
  if (prior.current?.file !== file || prior.current?.right !== right) prior.current = undefined;
  if (report) prior.current = report.details ? { file, right, report } : undefined;
  const recent = prior.current?.report,
    meta = recent?.details;
  const rows = useMemo(() => csvRows(recent?.rows).slice(1), [recent]);
  const pending = !report;
  const issue = meta?.issues.join('、');
  const detail = details !== undefined ? rows[details] : undefined;
  return (
    <FileFrame
      structured
      desk={desk}
      accept=".json"
      source="基准报告"
      second="待查报告"
      action="对比报告"
      sourceMeta={(other) => {
        const source = other ? meta?.candidate : meta?.baseline;
        return (
          source && (
            <>
              {source.url} · <span className="lh-device">{source.device}</span>
            </>
          )
        );
      }}
      hint={!recent ? '只读取本地 Lighthouse JSON，无法直接比较时保留原始读数。' : undefined}
    >
      {recent && (
        <>
          <section className="report-card fr-controls lh-heading">
            <h2>性能对比</h2>
            <span className="fr-pill" data-kind={issue ? 'warn' : 'good'}>
              {issue ? '仅查看读数' : '可比较'}
            </span>
            <span>
              Lighthouse {meta?.baseline.version}
              {meta?.baseline.version !== meta?.candidate.version ? ' → ' + meta?.candidate.version : ''}
            </span>
            {issue && <span>环境差异或缺失 · {issue}</span>}
            {report && <Export desk={desk} label="下载对比 CSV" copy="复制对比 CSV" />}
          </section>
          <div className="lh-grid">
            {[
              [0, 2],
              [1, 3],
            ].map((columns, c) => (
              <div key={c}>
                {columns.map((i) => (
                  <Metric
                    key={i}
                    index={i}
                    row={rows[i]}
                    selected={selected === i}
                    pending={pending}
                    choose={() => choose(i)}
                    details={() => show(i)}
                  />
                ))}
              </div>
            ))}
          </div>
        </>
      )}
      <section className="report-card">
        <header className="fr-controls lh-config">
          <Budget desk={desk} index={selected} select={choose} />
          <button type="button" className="text-button" aria-expanded={all} onClick={() => toggle(!all)}>
            {all ? '收起预算' : '查看全部预算'}
          </button>
        </header>
        {pending && recent && (
          <p role="status" className="lh-notice">
            预算已更改，重新对比报告后更新判定和 CSV。
          </p>
        )}
        {all && (
          <div className="lh-matrix">
            <table>
              <thead>
                <tr>
                  <th>指标</th>
                  <th>单位</th>
                  <th>绝对预算</th>
                  <th>允许增加</th>
                  <th>判定</th>
                </tr>
              </thead>
              <tbody>
                {fields.map(([key, name, , unit], i) => (
                  <tr key={key}>
                    <th scope="row">
                      <button type="button" className="text-button" onClick={() => choose(i)}>
                        {name}
                      </button>
                    </th>
                    <td>{unit || '无量纲'}</td>
                    <td>{desk.options[key] || '未设'}</td>
                    <td>{desk.options[key + 'Delta'] || '未设'}</td>
                    <td>{rows[i] ? judge(rows[i], pending)[0] : '尚未对比'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {detail && (
        <Detail title={detail[0] + ' · 审计详情'} close={() => show(undefined)}>
          <dl className="fr-values">
            {[
              '指标',
              '单位',
              '基准',
              '待查',
              '差值',
              '变化率',
              '绝对预算',
              '允许增加',
              '判定',
              '环境差异或缺失',
              '审计项',
              '基准网址',
              '待查网址',
            ].map((label, i) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  {pending && i >= 6 && i <= 8 ? '待重新对比' : detail[i] || ([6, 7].includes(i) ? '未设' : '—')}
                </dd>
              </div>
            ))}
          </dl>
          <p className="lh-notice">一次采样不代表长期趋势。环境不一致或缺少必要字段时不判定退化。</p>
        </Detail>
      )}
    </FileFrame>
  );
}
