import { useState, useMemo, useRef, type ReactNode } from 'react';
import { useGitRead, type GitMutation } from './git-api';

type Props = {
  portal: boolean;
  id: string;
  generation: number;
  path: string;
  token: string;
  staged: boolean;
  busy: boolean;
  text: string;
  label: string;
  groups: number[][];
  editable: boolean;
  mutate: GitMutation;
  onChanged: (path: string, staged: boolean) => void;
  children: (beforeLine: (index: number) => ReactNode) => ReactNode;
};
export function LineSelection({
  groups,
  text,
  label,
  portal,
  id,
  generation,
  path,
  token,
  staged,
  busy,
  editable,
  mutate,
  onChanged,
  children,
}: Props) {
  const [chosen, set] = useState(new Set<number>()),
    [preview, show] = useState(false),
    [split, toggle] = useState(false);
  const anchor = useRef<number | null>(null);
  const refs = useMemo(() => {
    const map = new Map<number, number>();
    for (const group of groups) for (const n of group) map.set(n, group[0]);
    return map;
  }, [groups]);
  const payload = { id, path, staged, token, lines: [...chosen] };
  const plan = useGitRead<string>(portal, 'line-preview', payload, editable && preview && chosen.size > 0, generation);
  function mark(i: number) {
    const key = refs.get(i);
    if (key === undefined || !editable) return null;
    return (
      <input
        type="checkbox"
        aria-label={'选择差异行 ' + (i + 1)}
        title="按住 Shift 连续选择，替换行成组选择"
        checked={chosen.has(key)}
        disabled={busy}
        onChange={(e) => {
          const selected = e.target.checked;
          const next = new Set(chosen);
          const from = (e.nativeEvent as MouseEvent).shiftKey && anchor.current != null ? anchor.current : key;
          for (const [index] of groups)
            if (index >= Math.min(from, key) && index <= Math.max(from, key)) {
              if (selected) next.add(index);
              else next.delete(index);
            }
          anchor.current = key;
          set(next);
          show(false);
        }}
      />
    );
  }
  return (
    <section className="git-lines">
      <div className="git-review-tools git-line-actions">
        <div className="git-split-toggle" role="group" aria-label="差异排列">
          <button className="text-button" aria-pressed={!split} onClick={() => toggle(false)}>
            统一
          </button>
          <button className="text-button" aria-pressed={split} onClick={() => toggle(true)}>
            并排
          </button>
        </div>
        {editable && (
          <>
            <button
              className="text-button"
              disabled={busy}
              onClick={() => {
                set(chosen.size ? new Set() : new Set(groups.map((g) => g[0])));
                show(false);
                anchor.current = null;
              }}
            >
              {chosen.size ? '清除所选' : '选择全部可操作行'}
            </button>
            <button className="secondary-button" disabled={busy || !chosen.size} onClick={() => show(!preview)}>
              {preview ? '关闭预览' : '预览' + label} · {chosen.size} 组
            </button>
          </>
        )}
      </div>
      {editable && preview && (
        <>
          {plan.error ? (
            <p role="alert">{plan.error}</p>
          ) : plan.loading ? (
            <p>正在验证所选补丁…</p>
          ) : (
            <>
              <div className="git-review-tools">
                <small>{staged ? '将反向应用以下改动到暂存区。' : '仅更新暂存区，磁盘文件保持不变。'}</small>
                <button
                  className="run-button"
                  disabled={busy || !plan.data}
                  onClick={async () => {
                    if (await mutate(staged ? 'unstage' : 'stage', { path, token, lines: payload.lines }, '已更新所选行')) {
                      set(new Set());
                      show(false);
                      onChanged(path, staged);
                    }
                  }}
                >
                  {label}所选
                </button>
              </div>
              <pre className="git-diff git-line-plan">{plan.data}</pre>
            </>
          )}
        </>
      )}
      {split && <SideBySide text={text} mark={mark} />}
      <div className={split ? 'git-lines-unified' : ''}>{children(mark)}</div>
    </section>
  );
}

export function SideBySide({ text, mark }: { text: string; mark?: (i: number) => ReactNode }) {
  const [limit, more] = useState(400);
  const lines = text.split('\n');
  const pairs = useMemo(() => {
    const rows: { left?: number; right?: number; meta?: number }[] = [];
    let inHunk = false;
    for (let i = 0; i < lines.length; ) {
      const s = lines[i];
      if (s.startsWith('@@ ')) inHunk = true;
      if (!inHunk || s.startsWith('@@ ') || s.startsWith('\\')) {
        rows.push({ meta: i++ });
        continue;
      }
      if (s.startsWith('-') || s.startsWith('+')) {
        const left: number[] = [],
          right: number[] = [];
        while (lines[i]?.startsWith('-')) left.push(i++);
        while (lines[i]?.startsWith('+')) right.push(i++);
        for (let k = 0; k < Math.max(left.length, right.length); k++) rows.push({ left: left[k], right: right[k] });
      } else {
        rows.push({ left: i, right: i++ });
      }
    }
    return rows;
  }, [text]);
  function cell(index: number | undefined) {
    if (index === undefined) return <code />;
    return (
      <code className={lines[index][0] === '+' ? 'added' : lines[index][0] === '-' ? 'removed' : ''}>
        {mark?.(index)}
        {lines[index]}
      </code>
    );
  }
  return (
    <div className="git-pairs" tabIndex={0} role="region" aria-label="并排差异">
      {pairs.slice(0, limit).map(({ left, right, meta }, i) =>
        meta === undefined ? (
          <div key={i}>
            {cell(left)}
            {cell(right)}
          </div>
        ) : (
          <pre key={i}>{lines[meta]}</pre>
        ),
      )}
      {pairs.length > limit && (
        <button className="text-button" onClick={() => more(limit + 400)}>
          继续显示
        </button>
      )}
    </div>
  );
}
