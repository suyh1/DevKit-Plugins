import type { ReleaseTicket, ReviewAccess } from './ReleaseReview';

export type Queue = 'board' | 'pending' | 'history';
export type Lane = 'draft' | 'pending' | 'approved';

const states: Record<ReleaseTicket['status'], { label: string; tone?: string }> = {
  draft: { label: '草稿' },
  pending: { label: '待审', tone: 'warn' },
  approved: { label: '已核准', tone: 'ok' },
  returned: { label: '已退回', tone: 'warn' },
  ready: { label: '待发布', tone: 'accent' },
  released: { label: '已发布', tone: 'ok' },
  'rolled-back': { label: '已回退', tone: 'danger' },
};

export const statusOf = (ticket: ReleaseTicket) => states[ticket.status] ?? { label: '历史状态', tone: 'warn' };

export function laneOf(item: ReleaseTicket): Lane | 'history' {
  if (item.legacy) return 'history';
  switch (item.status) {
    case 'draft':
    case 'returned':
      return 'draft';
    case 'approved':
      return 'approved';
    case 'pending':
      return 'pending';
    default:
      return 'history';
  }
}

const normalized = (value: string) => value.normalize('NFKC').trim().toLowerCase();

export function releaseBoard(tickets: ReleaseTicket[], filter: string, reviewer = '') {
  const groups: Record<Lane | 'history', ReleaseTicket[]> = { draft: [], pending: [], approved: [], history: [] };
  const query = normalized(filter),
    identity = normalized(reviewer);
  let pending = 0,
    total = 0,
    history = 0;
  for (const ticket of tickets) {
    const lane = laneOf(ticket);
    const prior = lane === 'history' || !!ticket.history?.length;
    if (prior) history++;
    if (lane === 'pending') pending++;
    if (lane !== 'history') total++;
    if (query && !normalized([ticket.title, ticket.project, ticket.version, ticket.gitRef].join(' ')).includes(query)) continue;
    if (prior) groups.history.push(ticket);
    if (lane === 'history') continue;
    if (lane === 'pending' && identity && normalized(ticket.history?.at(-1)?.submitter.name ?? '') === identity) continue;
    groups[lane].push(ticket);
  }
  return { groups, pending, total, history };
}

export const actionNames = { submit: '提交复核', approve: '核准', reject: '退回', release: '登记发布', rollback: '登记回退' };
export type ReviewAction = keyof typeof actionNames;
export function reviewActions(ticket: ReleaseTicket, access?: ReviewAccess): ReviewAction[] {
  if (ticket.legacy || !access?.named || access.readOnly) return [];
  if (ticket.status === 'pending') return access.review ? ['approve', 'reject'] : [];
  if (!access.submit) return [];
  if (ticket.status === 'draft' || ticket.status === 'returned') return ['submit'];
  if (ticket.status === 'approved') return ['release'];
  if (ticket.status === 'released') return ['rollback'];
  return [];
}
export function releaseReady({ project, version, rollbackPlan }: ReleaseTicket) {
  return Boolean(project?.trim() && version?.trim() && rollbackPlan?.trim());
}
