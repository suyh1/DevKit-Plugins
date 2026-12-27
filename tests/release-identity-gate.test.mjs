import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildService } from '../scripts/build-service.mjs';
import { act, createElement as h } from 'react';
import { mountWorkspace } from './workspace-render.mjs';
import * as atomic from './host-fixture/atomic-file.mjs';

const { source } = await buildService('audit-release');
const { register } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const section = 'audit-release';
const draft = { title: '生产发版', version: 'v1', project: 'Atlas', gitRef: 'main',
  rollbackPlan: '回滚至 v0', checklist: [{ label: '核对版本', done: true }] };
const stamp = ticket => ({ id: ticket.id, revision: ticket.revision, sequence: ticket.sequence, digest: ticket.history?.at(-1)?.digest });
const credentials = result => ({ name: result.member.name, password: result.issued });
const edit = { edit: true }, review = { 'review-release': true };
const first = result => result.releases[0];
const denies = promise => assert.rejects(promise, { status: 403 });
const conflicts = promise => assert.rejects(promise, { status: 409 });

async function fixture(t) {
  const audit = [];
  let beforeCommit;
  const api = register({
    ...atomic,
    atomicFile: (file, bytes, mode, opts) => atomic.atomicFile(file, bytes, mode, {
      beforeReplace: async () => { beforeCommit?.(); await opts.beforeReplace(); },
    }),
    createAuditLog: () => ({ record(...entry) { audit.push(entry); }, flush() {} }),
  });
  const directory = await mkdtemp(join(tmpdir(), 'release-gate-'));
  const file = name => join(directory, 'ops-hub', name + '.json');
  const manager = await api.createOpsHub(directory);
  t.after(async () => { await manager.close(); await rm(directory, { recursive: true, force: true }); });
  const desktop = async (action, payload) => (await api.desktop(manager, action, payload, {section})).data;
  const shared = (action, payload, access, visitor = '共享成员', token = 'session-a') =>
    api.shared(manager, action, payload, { section, session: { visitor }, token, access });
  const member = (name, submit, review) => desktop('manage-member', { operation: 'create', name, submit, review });
  return { desktop, shared, member, file, audit, before: fn => { beforeCommit = fn; },
    dependency: (action, payload) => api.dependency(manager, action, payload) };
}

test('a verified person stays the same across sessions and password rotation, and cannot self-review', async t => {
  const { desktop, shared, member, file, audit, dependency } = await fixture(t);
  for (const status of ['ready', 'pending', 'approved', 'released', 'rolled-back'])
    await assert.rejects(desktop('upsert', { ...draft, status }), { status: 400 });
  const ticket = first(await desktop('upsert', { ...draft, actor: 'forged', reviewer: 'forged', approval: true }));
  assert.equal(ticket.status, 'draft');
  assert.equal(ticket.updatedBy, '本机');
  assert.equal(ticket.reviewer, undefined);
  assert.equal(ticket.approval, undefined);
  await conflicts(desktop('upsert', { ...draft, id: ticket.id }));
  const alice = await member('张敏', true, true);
  await conflicts(member('张敏', false, true));
  await denies(shared('manage-member', { operation: 'create', name: '访客', review: true, desktop: true }, edit));
  await denies(dependency('approve', { ...stamp(ticket), ...credentials(alice) }));
  await denies(shared('submit', { ...stamp(ticket), ...credentials(alice), named: true }, edit, ''));
  await denies(shared('submit', { ...stamp(ticket), ...credentials(alice) }, review));
  await denies(desktop('submit', { ...stamp(ticket), name: '张敏', idForReview: alice.member.id }));
  const pending = first(await shared('submit', { ...stamp(ticket), ...credentials(alice), actor: '伪造' }, edit));
  assert.deepEqual(pending.history[0].submitter, alice.member);
  const rotated = await desktop('manage-member', { ...alice.members[0], operation: 'reset' });
  assert.equal(rotated.member.id, alice.member.id);
  assert.notEqual(rotated.issued, alice.issued);
  await denies(shared('approve', { ...stamp(pending), ...credentials(alice) }, review));
  await assert.rejects(shared('approve', { ...stamp(pending), ...credentials(rotated) }, review, '其他姓名', 'session-b'), /不能复核自己的/);
  await assert.rejects(desktop('reject', { ...stamp(pending), ...credentials(rotated), comment: '回退' }), /不能复核自己的/);
  await conflicts(desktop('manage-member', { ...alice.members[0], operation: 'disable' }));
  const publicView = await shared('get', {}, review);
  assert.equal(publicView.members, undefined);
  assert.equal(publicView.reviewAccess.review, true);
  assert.equal(publicView.reviewAccess.submit, false);
  const internal = JSON.parse(await readFile(file('release-members'), 'utf8'));
  const output = JSON.stringify([audit, publicView, await desktop('get'), await dependency('get', {}), await readFile(file('release-reviews'), 'utf8')]);
  for (const secret of [alice.issued, rotated.issued, internal.members[0].hash, internal.members[0].salt]) assert.ok(!output.includes(secret));
  assert.ok(!JSON.stringify(internal).includes(rotated.issued));
});

test('revision snapshots, independent grants, optimistic decisions and publication transitions are enforced', async t => {
  const { desktop, shared, member } = await fixture(t);
  const author = credentials(await member('程安', true, false));
  const reviewer = credentials(await member('胡杨', false, true));
  const execute = async (action, ticket, identity, access, extra) =>
    first(await shared(action, { ...stamp(ticket), ...identity, ...extra }, access));
  const initial = first(await desktop('upsert', draft));
  const pending = await execute('submit', initial, author, edit);
  await denies(execute('approve', pending, reviewer, edit));
  await denies(execute('approve', pending, author, review));
  await conflicts(execute('approve', pending, reviewer, review, { digest: 'wrong' }));
  await conflicts(execute('release', pending, author, edit));
  await assert.rejects(execute('reject', pending, reviewer, review, { comment: ' ' }), /退回原因/);
  const returned = await execute('reject', pending, reviewer, review, { comment: '补充回退方案' });
  assert.equal(returned.status, 'returned');
  assert.equal(returned.history[0].decision.comment, '补充回退方案');
  const revised = first(await desktop('upsert', { ...returned, status: 'draft', rollbackPlan: '恢复备份', history: [] }));
  assert.equal(revised.revision, 2);
  assert.equal(revised.history[0].snapshot.rollbackPlan, draft.rollbackPlan);
  const second = await execute('submit', revised, author, edit);
  const decisions = await Promise.allSettled([
    execute('approve', second, reviewer, review),
    execute('reject', second, reviewer, review, { comment: '冲突请求' }),
  ]);
  assert.equal(decisions[0].status, 'fulfilled');
  assert.equal(decisions[1].reason.status, 409);
  let approved = decisions[0].value;
  assert.equal(approved.status, 'approved');
  assert.equal(approved.history[1].decision.reviewer.name, reviewer.name);
  assert.notEqual(approved.history[0].digest, approved.history[1].digest);
  await conflicts(desktop('remove', stamp(approved)));
  for (const patch of [{ version: 'v2' }, { project: '新项目' }, { gitRef: 'v2' }, { rollbackPlan: '再次修订' }, { checklist: [{ label: '复查', done: false }] }]) {
    const changed = first(await desktop('upsert', { ...approved, ...patch, status: 'draft' }));
    assert.equal(changed.status, 'draft');
    assert.equal(changed.revision, approved.revision + 1);
    assert.deepEqual(changed.history, approved.history);
    await conflicts(execute('release', approved, author, edit));
    await conflicts(execute('release', changed, author, edit));
    const next = await execute('submit', changed, author, edit);
    approved = await execute('approve', next, reviewer, review);
  }
  const released = await execute('release', approved, author, edit);
  assert.equal(released.status, 'released');
  await conflicts(desktop('upsert', { ...released, title: '改写', status: 'draft' }));
  const rolled = await execute('rollback', released, author, edit, { comment: '恢复完成' });
  assert.equal(rolled.status, 'rolled-back');
  assert.equal(rolled.history.at(-1).rollback.comment, '恢复完成');
  await conflicts(execute('rollback', rolled, author, edit));
});

test('revocation before replace leaves no approval and old files are read-only across upgrades', async t => {
  const { desktop, shared, member, before, file } = await fixture(t);
  const old = JSON.stringify({ items: [{ ...draft, id: 'old', status: 'released' }] });
  await writeFile(file('releases'), old);
  const historical = first(await desktop('get'));
  assert.equal(historical.status, 'released');
  assert.equal(historical.legacy, true);
  assert.equal(historical.history, undefined);
  await conflicts(desktop('upsert', { ...historical, status: 'draft' }));
  await conflicts(desktop('remove', { id: historical.id }));
  const author = credentials(await member('李明', true, false));
  const result = await member('王云', false, true);
  const ticket = first(await desktop('upsert', draft));
  const pending = first(await desktop('submit', { ...stamp(ticket), ...author }));
  const request = { ...stamp(pending), ...credentials(result) };
  const prior = await readFile(file('release-reviews'), 'utf8');
  let active = true;
  before(() => { active = false; });
  await assert.rejects(shared('approve', request, { 'review-release': true, authorize() { if (!active) throw Error('撤权'); } }), /撤权/);
  before(undefined);
  assert.equal(await readFile(file('release-reviews'), 'utf8'), prior);
  await desktop('manage-member', { ...result.members[1], operation: 'disable' });
  await denies(shared('approve', request, review));
  assert.equal(first(await desktop('get')).status, 'pending');
  await writeFile(file('release-reviews'), JSON.stringify({ ...JSON.parse(prior), format: 2 }));
  assert.equal((await desktop('get')).reviewAccess.readOnly, true);
  await conflicts(desktop('upsert', draft));
  assert.equal(await readFile(file('releases'), 'utf8'), old);
});

test('the signed workspace presents the reviewed revision, diff and report without granting edit access', async t => {
  const { desktop, shared, member } = await fixture(t);
  const author = credentials(await member('张明', true, false));
  const reviewer = credentials(await member('钱欣', false, true));
  const ticket = first(await desktop('upsert', draft));
  const previous = first(await desktop('submit', { ...stamp(ticket), ...author }));
  const revised = first(await desktop('upsert', { ...draft, ...stamp(previous), version: 'v2' }));
  await desktop('submit', { ...stamp(revised), ...author });
  let exported, operation;
  const { container, render, window } = await mountWorkspace(t, section, { portal: true, canEdit: false, access: review }, {
    'devkit:v1/operations': { opsRequest: (_section, action, payload) => operation = shared(action, payload, review) },
    'devkit:v1/forms': { Modal: ({ children, footer, feedback }) => h('article', {}, children, footer, feedback) },
    'devkit:v1/clipboard': { copyText(text) { exported = JSON.parse(text); } },
  });
  const button = label => [...container.querySelectorAll('button')].find(b => b.textContent.trim() === label);
  const click = async label => {
    assert.ok(button(label), 'Expected button ' + label);
    await act(async () => { button(label).click(); await operation; });
  };
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)); await operation; });
  assert.equal(button('复核成员'), undefined);
  assert.equal(button('编辑发布单'), undefined);
  assert.equal(button('新建发布单'), undefined);
  await click('待审 (1)');
  const queue = container.querySelectorAll('[data-ticket]');
  assert.equal(queue.length, 1);
  assert.match(queue[0].textContent, /生产发版/);
  await act(async () => queue[0].click());
  assert.equal(window.document.activeElement, container.querySelector('.ar-detail .ops-directory-back'));
  assert.equal(button('编辑发布单'), undefined);
  assert.equal(button('删除'), undefined);
  assert.match(container.querySelector('.ar-review details[open] .ar-comparison').textContent, /上次提交v1本次提交v2/);
  await render({ access: { 'review-release': false } });
  assert.equal(button('核准'), undefined);
  await render({ access: review });
  await click('核准');
  const fields = container.querySelectorAll('.ar-review input');
  assert.equal(fields.length, 2);
  assert.equal(fields[1].type, 'password');
  await act(async () => {
    [reviewer.name, reviewer.password].forEach((value, index) => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(fields[index], value);
      fields[index].dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  });
  await click('确认核准');
  assert.equal(fields[1].value, '');
  assert.equal(button('核准'), undefined);
  assert.match(container.textContent, /钱欣 核准/);
  await click('导出 JSON 到剪贴板');
  assert.equal(exported.status, 'approved');
  assert.equal(exported.history.length, 2);
  assert.equal(exported.history[1].snapshot.version, 'v2');
  assert.ok(!JSON.stringify(exported).includes(reviewer.password));
});
