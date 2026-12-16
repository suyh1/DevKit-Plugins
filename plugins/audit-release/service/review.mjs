import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const key = (password, salt) => derive(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
const normalize = name => String(name ?? '').normalize('NFKC').trim();
const login = name => normalize(name).toLowerCase();
export const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const forbidden = () => fail('请核对个人姓名、口令和授权，或联系桌面管理员。', 403);
const stale = () => fail('发布单已变更，请刷新并重新核对内容。', 409);
const person = ({ id, name }) => ({ id, name });
export const publicMembers = members => members.map(({ id, name, submit, review, active, generation }) =>
  ({ id, name, submit, review, active, generation }));

// The desktop issues a different secret for each person. No name or session token is proof.
// Disabled names remain reserved. Neither password rotation nor re-enabling changes the ID.
export async function manageMember(members, input) {
  const creating = input.operation === 'create';
  let member = members.find(item => item.id === input.id);
  if (creating) {
    const name = normalize(input.name);
    if (!name || name.length > 48 || /[\p{C}]/u.test(name) || ['本机', '共享访客', '匿名', '访客'].includes(name))
      throw fail('请填写真实姓名或可区分同名人员的姓名及工号，最多 48 个字符。');
    if (members.some(item => login(item.name) === login(name))) throw fail('该姓名已登记，请更新原成员的授权或重置口令。', 409);
    member = { id: randomUUID(), name, generation: 0, active: true };
    members.push(member);
  } else {
    if (!member || input.generation !== member.generation) throw fail('成员信息已变更，请刷新后重试。', 409);
    if (!['reset', 'permissions', 'disable', 'enable'].includes(input.operation)) throw fail('未知的成员操作。');
  }
  if (creating || input.operation === 'permissions') {
    member.submit = input.submit === true;
    member.review = input.review === true;
    if (!member.submit && !member.review) throw fail('请至少选择一项权限，或停用该成员。');
  }
  member.generation++;
  if (input.operation === 'disable') member.active = false;
  if (input.operation === 'enable') member.active = true;
  const result = { member: person(member) };
  if (creating || ['reset', 'enable'].includes(input.operation)) {
    if (!member.active) throw fail('请先重新启用该成员。');
    result.issued = randomBytes(24).toString('base64url');
    member.salt = randomBytes(16).toString('hex');
    member.hash = (await key(result.issued, member.salt)).toString('hex');
  }
  return result;
}

export async function authenticate(members, input, role, attempts) {
  const account = members.find(item => login(item.name) === login(input.name));
  if (!account?.active || account[role] !== true || typeof input.password !== 'string' || input.password.length > 128)
    throw forbidden();
  const recent = (attempts.get(account.id) ?? []).filter(at => at > Date.now() - 60_000);
  if (recent.length >= 5) throw fail('口令尝试过多，请一分钟后再试。', 429);
  if (!timingSafeEqual(await key(input.password, account.salt), Buffer.from(account.hash, 'hex'))) {
    attempts.set(account.id, [...recent, Date.now()]);
    throw forbidden();
  }
  attempts.delete(account.id);
  return person(account);
}

function content(value) {
  function field(text, limit) {
    const result = String(text ?? '').trim();
    if (result.length > limit) throw fail('请将字段长度控制在 ' + limit + ' 个字符以内。');
    return result;
  }
  const title = field(value.title, 120);
  if (!title) throw fail('请填写发布单标题。');
  const ids = new Set();
  const checklist = (Array.isArray(value.checklist) ? value.checklist : []).map(c => {
    const id = field(c.id, 100) || randomUUID();
    if (ids.has(id)) throw fail('核查项标识重复，请重新添加。');
    ids.add(id);
    return { id, label: field(c.label, 500), module: field(c.module, 120), done: c.done === true };
  }).filter(c => c.label);
  return {
    title, version: field(value.version, 40), project: field(value.project, 80), gitRef: field(value.gitRef, 80),
    rollbackPlan: field(value.rollbackPlan, 2000), notes: field(value.notes, 4000), checklist,
  };
}
const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const state = { submit: 'pending', approve: 'approved', reject: 'returned', release: 'released', rollback: 'rolled-back' };
const required = { approve: 'pending', reject: 'pending', release: 'approved', rollback: 'released' };

export function change(items, action, payload, actor, identity, members) {
  const ticket = items.find(item => item.id === payload.id);
  if (!ticket && (payload.id || action !== 'upsert')) throw fail('发布单不存在或属于只读历史记录。', 404);
  if (ticket && (ticket.sequence !== payload.sequence || ticket.revision !== payload.revision)) throw stale();
  const now = new Date().toISOString();
  if (action === 'remove') {
    if (ticket.history.length || ticket.status !== 'draft') throw fail('已提交的发布单须保留复核记录，不能删除。', 409);
    items.splice(items.indexOf(ticket), 1);
    return ticket;
  }
  if (action === 'upsert') {
    if (payload.status !== undefined && payload.status !== 'draft') throw fail('保存只能写入草稿，请通过复核流程变更状态。');
    const fields = content(payload);
    if (!ticket) {
      const item = { id: randomUUID(), ...fields, status: 'draft', revision: 1, sequence: 1, history: [], updatedAt: now, updatedBy: actor };
      items.unshift(item);
      return item;
    }
    if (['released', 'rolled-back'].includes(ticket.status)) throw fail('发布后的记录只读，请新建发布单。', 409);
    if (digest(content(ticket)) === digest(fields)) return ticket;
    Object.assign(ticket, fields, { status: 'draft', revision: ticket.revision + 1 });
  } else {
    const fields = content(ticket);
    const hash = digest(fields);
    const last = ticket.history.at(-1);
    if (action === 'submit') {
      if (!['draft', 'returned'].includes(ticket.status)) throw stale();
      if (!fields.version || !fields.project || !fields.rollbackPlan) throw fail('请先填写版本号、关联项目和回滚预案。');
      ticket.history.push({ revision: ticket.revision, digest: hash, snapshot: fields, submitter: identity, submittedAt: now });
    } else {
      if (ticket.status !== required[action] || !last || last.revision !== ticket.revision ||
          last.digest !== hash || digest(last.snapshot) !== hash || payload.digest !== hash) throw stale();
      const comment = String(payload.comment ?? '').trim();
      if (comment.length > 1000) throw fail('意见最多 1000 个字符。');
      if (action === 'approve' || action === 'reject') {
        if (last.submitter.id === identity.id) throw fail('提交人不能复核自己的发布单，请由其他成员处理。', 403);
        if (last.decision) throw stale();
        if (action === 'reject' && !comment) throw fail('请填写退回原因。');
        last.decision = { reviewer: identity, at: now, result: action, comment };
      } else {
        if (last.submitter.id !== identity.id) throw fail('仅本轮提交人可以登记发布或回退。', 403);
        if (last.decision?.result !== 'approve' || last.decision.reviewer.id === identity.id) throw stale();
        if (action === 'release' && !members.some(m => m.active && m.review && m.id === last.decision.reviewer.id))
          throw fail('复核人授权已撤销，不能登记发布。请重新核对授权或修订后重新提交。', 403);
        last[action] = { actor: identity, at: now, comment };
      }
    }
    ticket.status = state[action];
  }
  ticket.sequence++;
  ticket.updatedBy = identity?.name ?? actor;
  ticket.updatedAt = now;
  return ticket;
}
