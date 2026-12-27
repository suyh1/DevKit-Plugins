import { CheckCircle2, ChevronRight, ClipboardList, Clock3, GitBranch, History, ListChecks, Undo2 } from 'lucide-react';
import { type ReactNode } from 'react';
import { type Lane, type Queue, laneOf, statusOf, releaseBoard } from './release-board';
import type { ReleaseTicket } from './ReleaseReview';

const lanes = {
  draft: { title: '草稿与退回', Icon: ClipboardList },
  pending: { title: '待审', Icon: Clock3 },
  approved: { title: '已核准', Icon: CheckCircle2 },
};
const shortTime = (value?: string) =>
  value &&
  new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

function ReleaseCard({
  ticket,
  history,
  current,
  open,
}: {
  ticket: ReleaseTicket;
  history: boolean;
  current: boolean;
  open: (ticket: ReleaseTicket) => void;
}) {
  const meta = statusOf(ticket),
    lane = laneOf(ticket);
  const count = ticket.checklist.filter((step) => step.done).length,
    total = ticket.checklist.length;
  const next = ticket.checklist.find((step) => !step.done);
  const last = ticket.history?.at(-1);
  const recorded = last?.rollback ?? last?.release;
  const caption = [ticket.project, ticket.version].filter(Boolean).join(' · ');
  return (
    <button
      className="ar-ticket ops-list-item"
      data-ticket={ticket.id}
      aria-current={current || undefined}
      onClick={() => open(ticket)}
    >
      <span className="ar-summary">
        <span>{caption || '未填写项目与版本'}</span>
        <span className="ops-badge" data-tone={meta.tone}>
          {ticket.legacy ? '旧版 · ' : ''}
          {meta.label}
        </span>
      </span>
      <strong>{ticket.title}</strong>
      <span className="ar-meta">
        <ListChecks size={15} />
        {total ? '核查 ' + count + '/' + total : '无核查项'}
        <span>{ticket.legacy ? '旧版未复核' : '修订 ' + (ticket.revision ?? 1)}</span>
      </span>
      {history ? (
        <span className="ar-next">
          {recorded
            ? recorded.actor.name + ' · ' + shortTime(recorded.at)
            : ticket.legacy
              ? '只读记录'
              : '复核历史 · ' + (ticket.history?.length ?? 0) + ' 次提交'}
        </span>
      ) : lane === 'draft' ? (
        <>
          {total > 0 && <progress aria-label="核查进度" value={count} max={total} />}
          <span className="ar-next" data-returned={ticket.status === 'returned'}>
            {ticket.status === 'returned' ? (
              <>
                <Undo2 size={14} />
                {last?.decision?.comment || '查看退回原因'}
              </>
            ) : next ? (
              '下一项　' + next.label
            ) : total ? (
              '核查已完成'
            ) : (
              '补充核查内容'
            )}
          </span>
        </>
      ) : lane === 'approved' && last?.decision?.at ? (
        <span className="ar-next">
          <CheckCircle2 size={14} />
          核准于 {shortTime(last.decision.at)}
        </span>
      ) : null}
      <span className="ar-branch">
        <GitBranch size={14} />
        <code>{ticket.gitRef || '未指定引用'}</code>
        {lane === 'pending' && !history ? (
          <b>{(ticket.history?.length ?? 0) > 1 ? '查看修订差异' : '查看修订'}</b>
        ) : (
          <ChevronRight size={15} />
        )}
      </span>
    </button>
  );
}

type BoardProps = {
  board: ReturnType<typeof releaseBoard>;
  mode: Queue;
  selected: string;
  query: string;
  mineMissing: boolean;
  open: (ticket: ReleaseTicket) => void;
  history: () => void;
  reset: () => void;
  children?: ReactNode;
};
export default function ReleaseBoard({ board, mode, selected, query, mineMissing, open, history, reset, children }: BoardProps) {
  const { groups } = board;
  const keys = Object.keys(lanes) as Lane[];
  const count = mode === 'board' ? keys.reduce((sum, k) => sum + groups[k].length, 0) : groups[mode].length;
  function cards(tickets: ReleaseTicket[]) {
    return tickets.map((ticket) => (
      <ReleaseCard key={ticket.id} ticket={ticket} history={mode === 'history'} current={selected === ticket.id} open={open} />
    ));
  }
  return (
    <>
      {mineMissing ? (
        <p className="ops-empty">请先指定复核成员，排除本人提交的发布单。</p>
      ) : count === 0 ? (
        <div className="ops-empty ar-empty">
          {query.trim()
            ? '没有符合条件的发布单。'
            : mode === 'pending'
              ? '当前没有待审发布单。'
              : mode === 'history'
                ? '还没有提交、发布或回退记录。'
                : '当前没有进行中的发布单。'}
          {(query.trim() || mode !== 'board') && (
            <button className="text-button" onClick={reset}>
              清除筛选
            </button>
          )}
        </div>
      ) : mode === 'board' ? (
        <div className="ar-board">
          {keys.map((lane) => {
            const { title, Icon } = lanes[lane];
            return (
              <section key={lane} data-lane={lane} aria-label={title}>
                <h2>
                  <Icon size={16} />
                  {title}
                  <span>{groups[lane].length}</span>
                </h2>
                {groups[lane].length ? (
                  <div className="ar-lane-list">{cards(groups[lane])}</div>
                ) : (
                  <small>暂无{lane === 'draft' ? '草稿或退回单' : title + '单'}</small>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="ar-board ar-filtered" data-lane={mode}>
          {cards(groups[mode])}
        </div>
      )}
      <footer className="ar-board-foot">
        <span>{mineMissing ? '' : (query.trim() ? '匹配 ' : '共 ') + count + ' 张发布单'}</span>
        <button type="button" className="text-button ar-history" aria-pressed={mode === 'history'} onClick={history}>
          <History size={14} />
          {mode === 'history' ? '返回发布看板' : '发布与回退记录 (' + board.history + ')'}
        </button>
        <span className="ar-end">{children}</span>
      </footer>
    </>
  );
}
