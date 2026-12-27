import { useRef } from 'devkit:react';
import { goTo } from '../../../tool-ui/TaskSurface';

export const tone = (change) =>
  ['新增', '增加'].includes(change) ? 'dk-caution' : ['消失', '减少'].includes(change) ? 'dk-good' : '';
export const delta = (row) => (row[3] > 0 ? '+' : '') + row[3];

export function Pattern({ row, locate, expanded = false }) {
  const button = useRef(null);
  const lines = [5, 7].filter((index) => row[index]);
  const title = row[4].split('\n')[0];
  function close() {
    const el = button.current;
    el.parentElement.open = false;
    goTo(el);
  }
  return (
    <article className="dk-card lp-pattern">
      <header className="dk-head dk-bar">
        <span className={'dk-tag ' + tone(row[0])}>{row[0]}</span>
        <h2 className="dk-grow dk-mono">{title}</h2>
      </header>
      <div className="dk-line dk-bar">
        <span>
          发布前 <strong>{row[1]}</strong> 次
        </span>
        <span>
          发布后 <strong>{row[2]}</strong> 次
        </span>
        <span className={'dk-tag dk-end ' + tone(row[0])}>{delta(row)} 次</span>
      </div>
      <div className="dk-line dk-stack lp-samples">
        {lines.map((index) => (
          <section className="lp-sample" key={index}>
            <button type="button" className="dk-button" onClick={() => locate(row[index], index === 7)}>
              发布{index === 5 ? '前' : '后'} · 第 {row[index]} 行
            </button>
            <code>{row[index + 1]}</code>
          </section>
        ))}
      </div>
      <details className="dk-foot" open={expanded}>
        <summary
          ref={button}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              close();
            }
          }}
        >
          脱敏样例与完整模式
        </summary>
        <pre>{row[4]}</pre>
        {lines.map((index) => (
          <div className="dk-bar" key={index}>
            <button type="button" className="dk-button" onClick={() => locate(row[index], index === 7)}>
              定位发布{index === 5 ? '前' : '后'}原文第 {row[index]} 行
            </button>
            {row[index + 1].length === 256 && <small>样例可能已截断</small>}
          </div>
        ))}
        <button type="button" className="dk-button" onClick={close}>
          收起样例
        </button>
      </details>
    </article>
  );
}
