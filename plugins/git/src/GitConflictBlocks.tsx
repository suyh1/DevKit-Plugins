import { useState } from 'react';
export function splitConflicts(text: string) {
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) || [];
  const blocks: { start: number; end: number; ours: string; theirs: string; base?: string }[] = [];
  let start = -1,
    part: 'ours' | 'theirs' | 'base' = 'ours',
    ours = '',
    theirs = '',
    base = '',
    seenBase = false,
    offset = 0;
  for (const line of lines) {
    if (/^<<<<<<<(?: |\r?\n)/.test(line)) {
      if (start !== -1) return [];
      start = offset;
      part = 'ours';
      ours = '';
      theirs = '';
      base = '';
      seenBase = false;
    } else if (start !== -1) {
      if (/^\|{7}(?: |\r?\n)/.test(line)) {
        if (part !== 'ours') return [];
        part = 'base';
        seenBase = true;
      } else if (/^=======(?:\r?\n|$)/.test(line)) {
        if (part === 'theirs') return [];
        part = 'theirs';
      } else if (/^>>>>>>>(?: |\r?\n)/.test(line)) {
        if (part !== 'theirs') return [];
        blocks.push({ start, end: offset + line.length, ours, theirs, base: seenBase ? base : undefined });
        start = -1;
      } else if (part === 'ours') ours += line;
      else if (part === 'base') base += line;
      else theirs += line;
    }
    offset += line.length;
  }
  return start !== -1 ? [] : blocks;
}
export type ConflictSide = 'ours' | 'theirs' | 'base' | 'result';
export function ConflictBlocks({
  value,
  update,
  busy,
  active,
  show,
  blocks,
}: {
  value: string;
  update: (value: string) => void;
  busy: boolean;
  blocks: ReturnType<typeof splitConflicts>;
  active: ConflictSide;
  show: (side: ConflictSide) => void;
}) {
  const [step, go] = useState(0),
    [undo, record] = useState<{ before: string; result: string; index: number }>();
  const index = Math.min(step, Math.max(0, blocks.length - 1));
  const current = blocks[index];
  const apply = (choice: string) => {
    const result = value.slice(0, current.start) + choice + value.slice(current.end);
    record({ before: value, result, index });
    go(Math.max(0, Math.min(index, blocks.length - 2)));
    update(result);
  };
  if (!current && undo?.result !== value) return null;
  return (
    <section className="git-blocks">
      <div className="git-review-tools">
        <strong>
          剩余 {blocks.length} 处{current ? ' · 第 ' + (index + 1) + ' 处' : ''}
        </strong>
        <button className="text-button" disabled={!index} onClick={() => go(index - 1)}>
          上一处
        </button>
        <button className="text-button" disabled={index + 1 >= blocks.length} onClick={() => go(index + 1)}>
          下一处
        </button>
        <button
          className="text-button"
          disabled={busy || undo?.result !== value}
          onClick={() => {
            if (undo) {
              update(undo.before);
              go(undo.index);
              record(undefined);
            }
          }}
        >
          撤销上次选择
        </button>
      </div>
      {current && (
        <>
          <div className="git-actions git-block-tabs">
            {(['ours', 'theirs', 'base', 'result'] as const).map((k) => (
              <button key={k} className="text-button" aria-pressed={active === k} onClick={() => show(k)}>
                {{ ours: '当前', theirs: '传入', base: '祖先', result: '结果' }[k]}
              </button>
            ))}
          </div>
          <div className="git-sides">
            {(['ours', 'theirs'] as const).map((k) => (
              <section key={k} data-active={active === k}>
                <h4>{k === 'ours' ? '当前分支' : '传入分支'}</h4>
                <pre>{current[k] || '此侧为空'}</pre>
                <button className="secondary-button" disabled={busy} onClick={() => apply(current[k])}>
                  {k === 'ours' ? '采用当前块' : '采用传入块'}
                </button>
              </section>
            ))}
            <section className="git-ancestor-block" data-active={active === 'base'}>
              <h4>共同祖先</h4>
              <pre>{current.base ?? '当前标记未包含祖先。请在完整版本中查看。'}</pre>
            </section>
          </div>
          <div className="git-review-tools git-combine">
            <button className="text-button" disabled={busy} onClick={() => apply(current.ours + current.theirs)}>
              先当前后传入
            </button>
            <button className="text-button" disabled={busy} onClick={() => apply(current.theirs + current.ours)}>
              先传入后当前
            </button>
          </div>
        </>
      )}
    </section>
  );
}
