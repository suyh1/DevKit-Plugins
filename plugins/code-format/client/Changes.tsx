import { useMemo, useState } from 'devkit:react';
import { alignment, type Part, type Change } from '../alignment';

function Line({ line, side }: { line?: Part; side: string }) {
  const [full, show] = useState(false);
  const text = line?.text ?? '';
  return (
    <div className="fmt-line">
      <span>
        {side} · {line?.n ?? '—'}
      </span>
      {text.length > 2000 && (
        <button type="button" className="text-button" aria-expanded={full} onClick={() => show(!full)}>
          {full ? '收起长行' : '展开整行 · ' + text.length + ' 字符'}
        </button>
      )}
      <pre>
        {!line
          ? '（无此行）'
          : !text
            ? '（空行）'
            : text.length > 2000 && !full
              ? text.slice(0, 1000) + '…' + text.slice(-1000)
              : text}
      </pre>
    </div>
  );
}

type Props = {
  source: string;
  text: string;
  compared?: ReturnType<typeof alignment>;
  selected?: number;
  choose?: (index: number) => void;
};
function number(change: Change) {
  return change.before?.n ?? change.after?.n;
}
export default function Changes({ source, text, compared, selected, choose }: Props) {
  const { before, after, changes } = useMemo(() => compared ?? alignment(source, text), [compared, source, text]);
  const [row, select] = useState(0);
  if (!changes.length)
    return (
      <p className="tr-pad report-card" role="status">
        整理前后内容一致。
      </p>
    );
  const n = Math.min(changes.length - 1, selected ?? row);
  const start = Math.floor(n / 50) * 50;
  const pick = choose ?? select;
  return (
    <section className="report-card fmt-changes" aria-label="变化说明">
      <header className="tr-head">
        <div className="rp-line">
          <h2>变化说明</h2>
          <b>
            {before} 行 → {after} 行
          </b>
          <small>第 {number(changes[0])} 行起 · 按原行号对照</small>
        </div>
        {changes.length > 50 && (
          <nav className="rp-line" aria-label="翻阅变化">
            <button className="text-button" disabled={!start} onClick={() => pick(start - 50)}>
              上 50 行
            </button>
            <span>
              {start + 1}–{Math.min(changes.length, start + 50)} / {changes.length} 处
            </span>
            <button
              className="text-button"
              disabled={start + 50 >= changes.length}
              onClick={() => pick(start + 50)}
            >
              下 50 行
            </button>
          </nav>
        )}
      </header>
      <div className="fmt-fields" aria-hidden="true">
        <span>定位</span>
        <span>整理前</span>
        <span>整理后</span>
        <span>调整原因</span>
      </div>
      {changes.slice(start, start + 50).map((change, i) => (
        <div className="fmt-fields" key={start + i} data-selected={n === start + i}>
          <button
            type="button"
            className="text-button"
            aria-pressed={n === start + i}
            aria-label={'定位' + (change.before ? '原文' : '结果') + '第 ' + number(change) + ' 行'}
            onClick={() => pick(start + i)}
          >
            {String(number(change)).padStart(2, '0')}
          </button>
          <Line line={change.before} side="整理前" />
          <Line line={change.after} side="整理后" />
          <span className="fmt-reason">{change.reason}</span>
        </div>
      ))}
    </section>
  );
}
