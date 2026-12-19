import { atomicFile, createAuditLog } from 'devkit:service';
import { mkdir, open, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { authenticate, change, fail, manageMember, publicMembers } from './review.mjs';

const permissions = new Map([
  ['upsert', 'edit'], ['remove', 'edit'], ['submit', 'edit'], ['release', 'edit'], ['rollback', 'edit'],
  ['approve', 'review-release'], ['reject', 'review-release'], ['manage-member', 'edit'],
]);

export async function createOpsHub(directory) {
  const folder = path.join(directory, 'ops-hub');
  await mkdir(folder, { recursive: true });
  // Older versions know only releases.json and cannot overwrite a reviewed revision.
  const legacyFile = path.join(folder, 'releases.json');
  const releaseFile = path.join(folder, 'release-reviews.json');
  const memberFile = path.join(folder, 'release-members.json');
  const lockFile = path.join(folder, '.release-review.lock');
  const opsAuditFile = path.join(folder, 'ops-audit.jsonl');
  const sharingAuditFile = path.join(directory, 'sharing', 'sharing-audit.jsonl');
  const localAudit = createAuditLog(opsAuditFile);
  const attempts = new Map();
  let tail = Promise.resolve();

  async function load(file, fallback) {
    try { return JSON.parse(await readFile(file, 'utf8')); }
    catch (err) {
      if (err.code === 'ENOENT') return fallback;
      throw fail('无法读取发布记录或成员档案，请保留原文件并检查备份。', 500);
    }
  }

  async function readCombinedAudit(query = '') {
    await localAudit.flush();
    const files = [sharingAuditFile + '.previous', sharingAuditFile, opsAuditFile + '.previous', opsAuditFile];
    const chunks = await Promise.all(files.map((f) => readFile(f, 'utf8').catch(() => '')));
    const entries = [];
    const q = String(query || '').trim().toLowerCase();
    for (const chunk of chunks) {
      for (const line of chunk.split('\n')) {
        if (!line.trim()) continue;
        try {
          const row = JSON.parse(line);
          if (!q || [row.visitor,row.action,row.detail,row.outcome].join(' ').toLowerCase().includes(q)) entries.push(row);
        } catch { /* ignore incomplete audit lines */ }
      }
    }
    entries.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
    return entries.slice(0, 250);
  }

  async function perform(action, payload, context) {
    const { actor = '本机', access = {}, desktop = false, named = false, audit = localAudit } = context;
    access.authorize?.();
    const permission = permissions.get(action);
    if (action !== 'get') {
      if (!permission) throw fail('未知的发布审计操作。', 404);
      if (access[permission] !== true || (action === 'manage-member' && !desktop))
        throw fail(permission === 'review-release' ? '未授予发布单复核权限。' : '未授予此项操作权限。', 403);
    }
    if (action === 'get' && payload.view === 'audit') {
      const rows = await readCombinedAudit(payload.query);
      access.authorize?.();
      return { audit: rows };
    }
    const [legacy, reviews, accounts] = await Promise.all([
      load(legacyFile, { items: [] }), load(releaseFile, { format: 1, items: [] }), load(memberFile, { format: 1, members: [] }),
    ]);
    if (!Array.isArray(legacy?.items) || !Array.isArray(reviews?.items) || !Array.isArray(accounts?.members))
      throw fail('发布记录格式异常，已停止写入。请使用兼容版本查看。', 409);
    const readOnly = reviews.format !== 1 || accounts.format !== 1;
    const members = accounts.members;
    const verifiedSession = desktop || named;
    const response = async () => {
      const result = {
        releases: [...reviews.items, ...legacy.items.map(ticket => ({ ...ticket, legacy: true }))],
        audit: await readCombinedAudit(payload.query),
        reviewAccess: { desktop, readOnly, named: verifiedSession,
          submit: verifiedSession && access.edit === true && !readOnly,
          review: verifiedSession && access['review-release'] === true && !readOnly },
      };
      if (desktop) result.members = publicMembers(members);
      access.authorize?.();
      return result;
    };
    if (action === 'get') return response();
    if (readOnly) throw fail('当前版本仅支持查看和导出这些发布记录，不能覆盖写入。', 409);
    const save = async (file, state) => {
      access.authorize?.();
      await atomicFile(file, JSON.stringify(state, null, 2), 0o600, { beforeReplace: () => access.authorize?.() });
    };

    if (action === 'manage-member') {
      const result = await manageMember(members, payload);
      await save(memberFile, accounts);
      const { member } = result;
      await audit.record(actor, 'audit-release.manage-member', 'ok', `${payload.operation} · ${member.name} · ${member.id}`);
      return { members: publicMembers(members), ...result };
    }
    let identity;
    if (!['upsert', 'remove'].includes(action)) {
      if (!verifiedSession) throw fail('请使用具名访客登录并验证个人口令，共用身份不能处理复核。', 403);
      identity = await authenticate(members, payload, permission === 'review-release' ? 'review' : 'submit', attempts);
      access.authorize?.();
    }
    if (payload.id && legacy.items.some(row => row.id === payload.id)) throw fail('旧版发布单仅供查阅，不能改写。', 409);
    const ticket = change(reviews.items, action, payload, actor, identity, members);
    await save(releaseFile, reviews);
    await audit.record(identity?.name ?? actor, 'audit-release.' + action, 'ok',
      `${ticket.title} · 修订 ${ticket.revision} · ${ticket.status}${identity ? ' · ' + identity.id : ''}`);
    return response();
  }

  async function request(module, action, payload = {}, context = {}) {
    if (module !== 'audit-release') throw fail('未知的工作台模块。', 404);
    if (action === 'get') return perform(action, payload, context);
    // Serialize desktop and portal writes. An independent service using the same directory
    // must acquire the same exclusive file before reading the version it will replace.
    const write = tail.then(async () => {
      context.access?.authorize?.();
      const lock = await open(lockFile, 'wx', 0o600).catch(error => {
        if (error.code !== 'EEXIST') throw error;
        throw fail('另一个服务正在更新发布单，请刷新后重试。', 409);
      });
      try { return await perform(action, payload, context); }
      finally { await lock.close(); await unlink(lockFile); }
    });
    tail = write.catch(() => {});
    return write;
  }

  return {
    recordAudit: (actor, module, action, detail, outcome = 'ok') =>
      localAudit.record(actor, `${module}.${action}`, outcome, String(detail || '').slice(0, 200)),
    request: (module, action, payload, context = { access: { edit: true } }) => request(module, action, payload, context),
    async close() { await tail; await localAudit.flush(); },
  };
}
