import { ConflictBlocks, splitConflicts, type ConflictSide } from './GitConflictBlocks';
import { LineSelection } from './GitLineSelection';
import { TextArea } from 'devkit:v1/TextControl';
import { diffRows } from './git-diff';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, GitMerge, Layers, Minus, Plus } from 'lucide-react';
import { useGitRead, type Change, type GitMutation } from './git-api';
import Skeleton from 'devkit:v1/Skeleton';
import FileMeta from 'devkit:v1/FileMeta';
import { useConfirmation } from 'devkit:v1/Confirmation';

export function DiffText({
  text,
  onHunk,
  beforeLine,
  compact = false,
  actionLabel,
  onDiscardHunk,
  initialHunk,
  busy = false,
}: {
  text: string;
  compact?: boolean;
  beforeLine?: (index: number) => React.ReactNode;
  onHunk?: (index: number) => void;
  actionLabel?: string;
  onDiscardHunk?: (index: number) => void;
  initialHunk?: number;
  busy?: boolean;
}) {
  const { rows: lines, first } = useMemo(() => diffRows(text), [text]);
  const [limit, setLimit] = useState(() => {
    if (initialHunk === undefined) return 400;
    // A refreshed patch is mounted from scratch, including its pagination.
    let index = -1;
    const start = lines.findIndex((row) => row.tone === 'hunk' && ++index === initialHunk);
    return Math.max(400, 400 * Math.ceil((start + 1) / 400));
  });
  let hunk = -1;
  return (
    <>
      {compact && first > 0 && (
        <details className="git-diff-meta">
          <summary>补丁头</summary>
          <pre>
            {lines
              .slice(0, first)
              .map((row) => row.line)
              .join('\n')}
          </pre>
        </details>
      )}
      <pre className="git-diff" tabIndex={0} aria-label="代码差异">
        {lines.slice(0, limit).map(({ line, tone, number }, i) => {
          if (compact && first > 0 && i < first) return null;
          const isHunk = tone === 'hunk';
          if (isHunk) hunk++;
          const index = hunk;
          return (
            <span key={i} className={tone} data-number={number || undefined} tabIndex={isHunk && onDiscardHunk ? -1 : undefined}>
              {isHunk && onHunk && (
                <button type="button" className="git-hunk-button" disabled={busy} onClick={() => onHunk(index)}>
                  {actionLabel}此块
                </button>
              )}
              {isHunk && onDiscardHunk && (
                <button type="button" className="git-hunk-button" disabled={busy} onClick={() => onDiscardHunk(index)}>
                  放弃此块
                </button>
              )}
              {beforeLine?.(i)}
              {line || ' '}
              {'\n'}
            </span>
          );
        })}
      </pre>
      {lines.length > limit && (
        <button className="text-button" onClick={() => setLimit(limit + 400)}>
          继续显示（余 {lines.length - limit} 行）
        </button>
      )}
    </>
  );
}

type Props = {
  portal: boolean;
  id: string;
  file: Change;
  staged: boolean;
  generation: number;
  edit: boolean;
  busy: boolean;
  mutate: GitMutation;
};
type Review = {
  text: string;
  token: string;
  lineGroups?: number[][];
  hunks: { index: number; header: string }[];
  truncated: boolean;
};
export function FileReview({
  portal,
  id,
  file,
  staged,
  generation,
  edit,
  busy,
  mutate,
  discardable,
  onReviewed,
  onChanged,
}: Props & {
  onChanged: (path: string, staged: boolean) => void;
  discardable: boolean;
  onReviewed: (path: string, staged: boolean, token: string) => void;
}) {
  const { data, error, loading } = useGitRead<Review>(portal, 'review', { id, path: file.path, staged }, true, generation);
  const confirm = useConfirmation();
  const stats = useMemo(() => (data?.text ? diffRows(data.text) : undefined), [data?.text]);
  const label = staged ? '取消暂存' : '暂存';
  const inspector = useRef<HTMLElement>(null);
  const [discarded, setDiscarded] = useState<{ generation: number; index: number }>();
  const nextHunk =
    discarded && discarded.generation !== generation && data?.hunks.length
      ? Math.min(discarded.index, data.hunks.length - 1)
      : undefined;
  useEffect(() => {
    if (!discarded || discarded.generation === generation || loading || busy) return;
    setDiscarded(undefined);
    if (nextHunk !== undefined) inspector.current?.querySelectorAll<HTMLElement>('.git-diff .hunk')[nextHunk]?.focus();
  }, [discarded, generation, loading, busy, nextHunk]);
  useEffect(() => {
    if (data && !loading) onReviewed(file.path, staged, data.token);
  }, [data, loading, file.path, staged, onReviewed]);
  const apply = async (hunk?: number) => {
    if (
      await mutate(
        staged ? 'unstage' : 'stage',
        { path: file.path, token: data?.token, hunk },
        hunk === undefined ? '已更新文件暂存状态' : '已更新所选差异块',
      )
    )
      onChanged(file.path, hunk === undefined ? !staged : staged);
  };
  const discard = async (hunk?: number) => {
    if (
      !data ||
      !(await confirm({
        title: hunk !== undefined ? '放弃这个差异块？' : file.work === '?' ? '删除未跟踪文件？' : '放弃整个文件的未暂存更改？',
        context: file.path,
        detail:
          file.work === '?'
            ? '文件将从工作目录删除，Git 中没有可恢复的版本。'
            : hunk !== undefined
              ? '仅移除此差异块。\n其他差异和已暂存内容都会保留。'
              : '移除此文件的全部未暂存改动。\n保留暂存区已有内容。',
        confirm: file.work === '?' ? '删除文件' : '放弃更改',
        cancel: '保留更改',
      }))
    )
      return;
    if (await mutate('discard', { path: file.path, token: data.token, hunk }, '已放弃所选改动')) {
      if (hunk !== undefined) setDiscarded({ generation, index: hunk });
      onChanged(file.path, false);
    }
  };
  return (
    <article className="git-inspector" ref={inspector}>
      <header tabIndex={-1} aria-label={file.path}>
        <Layers size={17} />
        <FileMeta name={file.path} encoding={staged ? '暂存区' : '工作区'} />
        {stats && stats.first >= 0 && (
          <span className="git-stat-lines" title={data?.truncated ? '仅统计显示部分' : '新增与删除行数'}>
            <b>+{stats.added}</b>
            <b>−{stats.removed}</b>
          </span>
        )}
      </header>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <Skeleton kind="editor" label="正在读取差异" />
      ) : (
        <>
          {data.truncated && <p className="git-quiet">预览已截断，整文件操作包含未显示的内容。</p>}
          <LineSelection
            key={data.token}
            portal={portal}
            id={id}
            generation={generation}
            path={file.path}
            token={data.token}
            staged={staged}
            busy={busy || loading}
            text={data.text}
            label={label}
            groups={data.lineGroups ?? []}
            editable={edit && !!data.lineGroups?.length}
            mutate={mutate}
            onChanged={onChanged}
          >
            {(mark) => (
              <DiffText
                compact
                beforeLine={mark}
                initialHunk={nextHunk}
                key={data.token}
                text={data.text || '无文本差异。'}
                onHunk={edit && data.hunks.length ? apply : undefined}
                onDiscardHunk={edit && discardable && !staged && data.hunks.length ? discard : undefined}
                actionLabel={label}
                busy={busy || loading}
              />
            )}
          </LineSelection>
          {edit && (
            <div className="git-review-tools git-file-actions">
              <button
                className="secondary-button"
                disabled={busy || loading || !data.text}
                aria-label={label + ' ' + file.path}
                onClick={() => apply()}
              >
                {staged ? <Minus size={14} /> : <Plus size={14} />} {label}整个文件
              </button>
              {discardable && !staged && (
                <button
                  type="button"
                  className="text-button"
                  disabled={busy || loading || !data.text}
                  onClick={() => void discard()}
                >
                  {file.work === '?' ? '删除未跟踪文件…' : '放弃文件更改…'}
                </button>
              )}
              {data.hunks.length > 0 && <small>{data.hunks.length} 个差异块</small>}
            </div>
          )}
        </>
      )}
    </article>
  );
}

type Side = { exists: boolean; text: string | null };
type Conflict = { token: string; base: Side; ours: Side; theirs: Side; merged: string | null };
export type ConflictDraft = { token: string; text: string };
type ConflictProps = Props & {
  saved?: ConflictDraft;
  setSaved: (draft?: ConflictDraft) => void;
};
export function ConflictReview(props: ConflictProps) {
  const { portal, id, file, generation } = props;
  const { data, error, loading } = useGitRead<Conflict>(portal, 'conflict', { id, path: file.path }, true, generation);
  return (
    <article className="git-inspector">
      <header>
        <GitMerge size={18} />
        <FileMeta name={file.path} encoding="待解决冲突" />
      </header>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <Skeleton kind="editor" label="正在读取冲突版本" />
      ) : (
        <ConflictEditor key={data.token} {...props} busy={props.busy || loading} data={data} />
      )}
    </article>
  );
}
function ConflictEditor({ data, file, busy, edit, mutate, saved, setSaved }: ConflictProps & { data: Conflict }) {
  const draft = edit && saved?.token === data.token ? saved.text : (data.merged ?? '');
  const [active, show] = useState<ConflictSide>('ours');
  const blocks = splitConflicts(draft);
  const unchanged = data.merged === draft;
  const crlf = data.merged?.includes('\r\n') && !/(^|[^\r])\n/.test(data.merged);
  const confirm = useConfirmation();
  function updateDraft(value: string) {
    if (edit) setSaved(value === data.merged ? undefined : { token: data.token, text: value });
  }
  const resolve = async (side: 'ours' | 'theirs' | 'manual') => {
    const label =
      side === 'manual' ? (unchanged ? '暂存磁盘上的结果' : '保存编辑结果') : side === 'ours' ? '采用当前版本' : '采用合入版本';
    if (
      !(await confirm({
        title: label + '？',
        context: file.path,
        detail:
          '来源　' +
          (side === 'manual' ? (unchanged ? '磁盘上的工作文件' : '当前编辑内容') : side === 'ours' ? '当前版本' : '合入版本') +
          '\n此文件将标为已解决，并同步更新暂存区。',
        confirm: label,
      }))
    )
      return;
    const succeeded = await mutate(
      'resolve',
      { path: file.path, token: data.token, side, ...(side === 'manual' ? { text: draft } : {}) },
      '已解决文件冲突',
    );
    if (succeeded) setSaved();
  };
  return (
    <div className="git-conflict-editor" data-view={blocks.length ? active : 'result'}>
      {edit && data.merged !== null && (
        <ConflictBlocks blocks={blocks} busy={busy} value={draft} update={updateDraft} active={active} show={show} />
      )}
      <details>
        <summary>查看完整版本与共同祖先</summary>
        <div className="git-sides">
          {(['ours', 'theirs', 'base'] as const).map((side) => (
            <section key={side}>
              <h4>{side === 'ours' ? '当前版本' : side === 'base' ? '共同祖先' : '合入版本'}</h4>
              <pre>{data[side].exists ? (data[side].text ?? '二进制或大型文件') : '此侧已删除文件'}</pre>
              {edit && side !== 'base' && (
                <button className="secondary-button" disabled={busy} onClick={() => void resolve(side)}>
                  采用{side === 'ours' ? '当前' : '合入'}版本
                </button>
              )}
            </section>
          ))}
        </div>
      </details>
      {edit && data.merged !== null && (
        <label>
          编辑合并结果
          <TextArea
            value={draft}
            onChange={(e) => updateDraft(crlf ? e.target.value.replace(/\r?\n/g, '\r\n') : e.target.value)}
            spellCheck={false}
          />
          {saved?.token === data.token && <small>本次会话已保留草稿。撤销编辑权限后会清除。</small>}
          <button
            className="run-button"
            disabled={busy || /^(?:<{7,}|>{7,}|\|{7,})(?:[ \t]|\r?$)/m.test(draft)}
            onClick={() => void resolve('manual')}
          >
            <Check size={15} />
            {unchanged ? '暂存磁盘上的结果' : '保存并暂存这个文件'}
          </button>
        </label>
      )}
    </div>
  );
}
