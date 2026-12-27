import { expect, it } from 'vitest';
import type { ReleaseTicket, ReviewAccess } from './ReleaseReview';
import { laneOf, releaseBoard, releaseReady, reviewActions } from './release-board';

const sample = (status: ReleaseTicket['status'], id: string, author = '') =>
  ({
    status,
    id,
    project: '支付台',
    title: '版本核对 ' + id,
    gitRef: 'feat/snapshot',
    version: 'v3.2',
    rollbackPlan: '恢复备份',
    notes: '',
    checklist: [],
    updatedAt: '',
    history: author ? [{ submitter: { id: author, name: author } }] : [],
  }) as ReleaseTicket;
const access: ReviewAccess = { desktop: true, readOnly: false, named: true, submit: true, review: true };
it('保留实际待审总数，仅排除本人提交，历史不重复计数', () => {
  const tickets = [
    sample('draft', '1'),
    sample('returned', '2', '乙'),
    sample('pending', '3', '甲'),
    sample('pending', '4', 'Alice'),
    sample('approved', '5', '甲'),
    sample('released', '6', '甲'),
    sample('rolled-back', '7', '乙'),
    { ...sample('ready', '8'), legacy: true },
  ];
  const { groups, pending, total, history } = releaseBoard(tickets, '', ' ＡＬＩＣＥ  ');
  expect([total, pending, history]).toEqual([5, 2, 7]);
  expect(groups.pending.map((r) => r.id)).toEqual(['3']);
  expect(groups.draft).toHaveLength(2);
  expect(groups.approved).toHaveLength(1);
  expect(groups.history).toHaveLength(7);
  const filtered = releaseBoard(tickets, '版本核对 4');
  expect(filtered.groups.pending[0].id).toBe('4');
  expect(filtered.pending).toBe(2);
  expect(laneOf({ ...tickets[2], legacy: true })).toBe('history');
});
it('修改或转移队列后重新统计，在 100 项中定位首尾', () => {
  const items = Array.from({ length: 100 }, (_, i) => sample('pending', String(i), '甲'));
  expect(releaseBoard(items, 'SNAPSHOT').pending).toBe(100);
  items[0].status = 'approved';
  const next = releaseBoard(items, '支付台');
  expect(next.groups.pending[0].id).toBe('1');
  expect(next.groups.pending.at(-1)?.id).toBe('99');
  expect(next.groups.approved[0].id).toBe('0');
  expect(next.pending).toBe(99);
});
it('发布登记限提交权限，匿名、旧版和只读不提供流程操作', () => {
  const ticket = sample('pending', '1', '甲');
  expect(reviewActions(ticket, access)).toEqual(['approve', 'reject']);
  for (const rights of [{ named: false }, { readOnly: true }, { review: false }])
    expect(reviewActions(ticket, { ...access, ...rights })).toHaveLength(0);
  expect(reviewActions({ ...ticket, legacy: true }, access)).toHaveLength(0);
  expect(reviewActions({ ...ticket, status: 'released' }, access)).toEqual(['rollback']);
  expect(reviewActions({ ...ticket, status: 'approved' }, { ...access, submit: false })).toHaveLength(0);
  expect(reviewActions({ ...ticket, status: 'rolled-back' }, access)).toHaveLength(0);
  expect(reviewActions({ ...ticket, status: 'returned' }, access)).toEqual(['submit']);
  expect(releaseReady({ ...ticket, project: '  ' })).toBe(false);
  expect(releaseReady(ticket)).toBe(true);
});
