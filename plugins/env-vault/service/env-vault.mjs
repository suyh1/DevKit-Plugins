import { workspaceLoader } from 'devkit:service';
import { mkdir, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { atomicFile } from 'devkit:service';
import { createAuditLog } from 'devkit:service';

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

export async function createOpsHub(directory) {
  const folder = path.join(directory, 'ops-hub');
  await mkdir(folder, { recursive: true });
  const envFile = path.join(folder, 'env-vault.json');
  const opsAuditFile = path.join(folder, 'ops-audit.jsonl');

  async function loadJson(filepath, fallback) {
    try { return JSON.parse(await readFile(filepath, 'utf8')); }
    catch (err) { if (err.code === 'ENOENT') return fallback; throw err; }
  }

  // Legacy records get opaque identities without deriving anything from secrets.
  // These migrate on the next successful write, never just by opening the vault.
  const identify = (entries) => entries.map(e => ({ ...e, id: e.id || randomUUID() }));
  let envSets;
  let envWrite = Promise.resolve();
  const modules = new Map([
    ['env-vault', workspaceLoader('团队环境配置', envFile, async () => {
      envSets = ((await loadJson(envFile, { sets: [] })).sets || []).map(set => ({
        ...set, version: set.version || randomUUID(), entries: identify(set.entries || []),
        revisions: (set.revisions || []).map(rev => ({ ...rev, id: rev.id || randomUUID() })),
      }));
    })],
  ]);

  const localAudit = createAuditLog(opsAuditFile);

  function sanitizeEnvSet(set, reveal, key, entryId) {
    return {
      ...set,
      revisions: set.revisions.map(({ id, at, by, count }) => ({ id, at, by, count })),
      entries: set.entries.map(e => {
        const masked = e.secret && (!reveal || (key !== undefined && key !== e.key) || (entryId !== undefined && entryId !== e.id));
        return { ...e, value: masked ? '••••••••' : e.value, masked };
      }),
    };
  }
  function sensitiveHistory(set) {
    return new Set([set.entries, ...(set.revisions || []).map(revision => revision.entries || [])]
      .flat().filter(entry => entry.secret).map(entry => entry.key));
  }

  function uniqueEnvKeys(entries) {
    const first = new Map();
    for (const [i, entry] of entries.entries()) {
      const key = String(entry.key || '').trim();
      if (!key) continue;
      if (first.has(key)) throw fail(`第 ${first.get(key)} 行与第 ${i + 1} 行的变量名重复，请更名或删除重复行。`);
      first.set(key, i + 1);
    }
  }

  function envConflict() {
    return fail('配置集或历史版本已变更，请刷新后重新选择。', 409);
  }

  function updateEnv(action, payload, access, actor, recordAudit) {
    const result = envWrite.then(async () => {
      access.authorize?.();
      if (!access.edit) throw fail('未授予环境配置编辑权限。', 403);
      if (action === 'restore-revision' && !payload.revisionId && Object.hasOwn(payload, 'index'))
        throw fail('旧版历史列表无法确认所选版本。请更新环境密钥插件，刷新后重新选择。', 409);
      const existing = envSets.find(s => s.id === payload.id);
      if (!existing && (action !== 'upsert' || payload.id)) throw envConflict();
      if (existing && (action === 'restore-revision' || payload.version !== undefined) && existing.version !== payload.version)
        throw envConflict();

      const snapshot = existing && {
        id: existing.version, at: existing.updatedAt, by: existing.updatedBy || '本机',
        count: existing.entries.length, entries: existing.entries,
      };
      const revisions = existing ? [snapshot, ...existing.revisions].slice(0, 15) : [];
      const stamp = { revisions, version: randomUUID(), updatedAt: new Date().toISOString(), updatedBy: actor };
      let next;
      let detail;
      if (action === 'upsert') {
        const name = String(payload.name || '').trim().slice(0, 80);
        const env = String(payload.env || 'dev').trim().slice(0, 32);
        if (!name) throw fail('请填写配置集名称。');
        const input = Array.isArray(payload.entries) ? payload.entries : [];
        uniqueEnvKeys(input);
        const byKey = new Map();
        for (const entry of existing?.entries || []) {
          if (!byKey.has(entry.key)) byKey.set(entry.key, []);
          byKey.get(entry.key).push(entry);
        }
        const entries = input.map(item => {
          const key = String(item.key || '').trim();
          const matches = byKey.get(key) || [];
          const prev = item.id ? matches.find(e => e.id === item.id) : matches.length === 1 ? matches[0] : undefined;
          if (item.masked && !prev?.secret) throw fail('无法匹配原变量，请刷新，或在更名时填写新的敏感值。');
          const secret = item.secret === true;
          if (!secret && !access.reveal && matches.some(e => e.secret)) throw fail('取消密钥标记需要查看敏感值权限。', 403);
          const value = item.masked ? prev.value : String(item.value ?? '');
          return { id: prev?.id || randomUUID(), key, value, secret, note: String(item.note || '').slice(0, 120) };
        }).filter(e => e.key);
        next = { id: existing?.id || randomUUID(), name, project: String(payload.project || '').trim().slice(0, 80), env, entries, ...stamp };
        detail = `${name} (${env}) · ${next.version}`;
      } else if (action === 'restore-revision') {
        const rev = existing.revisions.find(r => r.id === payload.revisionId);
        if (!rev || !Array.isArray(rev.entries)) throw envConflict();
        uniqueEnvKeys(rev.entries);
        const sensitive = sensitiveHistory(existing);
        if (!access.reveal && [...existing.entries, ...rev.entries].some(entry => sensitive.has(entry.key)))
          throw fail('恢复涉及敏感变量的版本需要查看敏感值权限。', 403);
        const entries = identify(rev.entries).map(e => ({ ...e, secret: sensitive.has(e.key) }));
        next = { ...existing, ...stamp, entries };
        detail = `${rev.id} → ${next.version} · ${existing.name} (${existing.env})`;
      } else {
        detail = existing.name;
      }

      const sets = !next ? envSets.filter(s => s !== existing)
        : existing ? envSets.map(s => s === existing ? next : s) : [next, ...envSets];
      await atomicFile(envFile, JSON.stringify({ sets }));
      envSets = sets;
      await recordAudit(actor, 'env-vault', action, detail);
      return { sets: sets.map(s => sanitizeEnvSet(s, false)) };
    });
    envWrite = result.catch(() => {});
    return result;
  }

  return {
    recordAudit: (actor, module, action, detail, outcome = 'ok') => localAudit.record(actor, `${module}.${action}`, outcome, String(detail || '').slice(0, 200)),
    async request(module, action, payload = {}, context = {}) {
      await modules.get(module)?.load();
      const actor = context.actor || '本机';
      const access = context.access || { edit: true, reveal: true, run: true, control: true };
      access.authorize?.();
      const audit = context.audit || localAudit;
      const recordAudit = (visitor, section, method, detail, outcome = 'ok') =>
        audit.record(visitor, `${section}.${method}`, outcome, String(detail || '').slice(0, 200));

      if (module === 'env-vault') {
        if (action === 'get') {
          const reveal = payload.reveal === true && access.reveal === true;
          if (reveal) {
            await recordAudit(actor, 'env-vault', 'reveal', payload.setId || 'all');
            access.authorize?.();
          }
          return { sets: (payload.setId && payload.view === 'single' ? envSets.filter(set => set.id === payload.setId) : envSets).map((s) => sanitizeEnvSet(s, reveal && (!payload.setId || payload.setId === s.id), payload.key, payload.entryId)), canReveal: access.reveal === true };
        }
        if (['upsert', 'remove', 'restore-revision'].includes(action))
          return updateEnv(action, payload, access, actor, recordAudit);
        if (action === 'export') {
          const set = envSets.find((s) => s.id === payload.id);
          if (!set) throw fail('未找到配置集。', 404);
          if (payload.version !== undefined && set.version !== payload.version) throw envConflict();
          uniqueEnvKeys(set.entries);
          const includeSecrets = payload.includeSecrets === true;
          if (includeSecrets && !access.reveal) throw fail('导出明文密钥需要查看敏感值权限。', 403);
          if (includeSecrets) await recordAudit(actor, 'env-vault', 'export-secrets', `${set.name} (${set.env})`);
          access.authorize?.();
          const rows = set.entries.map((e) => [e.key, e.secret && !includeSecrets ? '***' : e.value]);
          if (payload.format === 'json') return { text: JSON.stringify(Object.fromEntries(rows), null, 2) };
          return { text: rows.map(([k, v]) => `${k}=${/[\s#"'$]/.test(v) ? JSON.stringify(v) : v}`).join('\n') };
        }
        if (action === 'revisions') {
          const set = envSets.find((s) => s.id === payload.id);
          if (!set) throw fail('未找到配置集。', 404);
          const sensitive = sensitiveHistory(set);
          return {
            version: set.version,
            revisions: set.revisions.map(rev => ({
              id: rev.id,
              at: rev.at,
              by: rev.by || '本机',
              count: rev.count ?? (rev.entries?.length || 0),
              entries: (rev.entries || []).map((e) => ({
                key: e.key,
                secret: sensitive.has(e.key),
                note: e.note || '',
                masked: sensitive.has(e.key),
                value: sensitive.has(e.key) ? '••••••••' : e.value,
              })),
            })),
          };
        }
        throw fail('未知的环境配置操作。', 404);
      }

      throw fail('未知的工作台模块。', 404);
    },
    async close() {
      await envWrite;
    },
  };
}
