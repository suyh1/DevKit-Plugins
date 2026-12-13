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
  const releaseFile = path.join(folder, 'releases.json');
  const opsAuditFile = path.join(folder, 'ops-audit.jsonl');
  const sharingAuditFile = path.join(directory, 'sharing', 'sharing-audit.jsonl');

  async function loadJson(filepath, fallback) {
    try { return JSON.parse(await readFile(filepath, 'utf8')); }
    catch (err) { if (err.code === 'ENOENT') return fallback; throw err; }
  }

  let releases;
  const modules = new Map([
    ['audit-release', workspaceLoader('审计和发布', releaseFile, async () => {
      releases = (await loadJson(releaseFile, { items: [] })).items || [];
    })],
  ]);

  const localAudit = createAuditLog(opsAuditFile);

  async function readCombinedAudit(query = '') {
    await localAudit.flush();
    const files = [sharingAuditFile + '.previous', sharingAuditFile, opsAuditFile + '.previous', opsAuditFile];
    const chunks = await Promise.all(files.map((f) => readFile(f, 'utf8').catch(() => '')));
    const entries = [];
    for (const chunk of chunks) {
      for (const line of chunk.split('\n')) {
        if (!line.trim()) continue;
        try { entries.push(JSON.parse(line)); } catch { /* skip */ }
      }
    }
    entries.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
    const q = String(query || '').trim().toLowerCase();
    const filtered = q ? entries.filter((e) => `${e.visitor || ''} ${e.action || ''} ${e.detail || ''} ${e.outcome || ''}`.toLowerCase().includes(q)) : entries;
    return filtered.slice(0, 250);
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

      if (module === 'audit-release') {
        if (action === 'get') {
          const audit = await readCombinedAudit(payload.query || '');
          return { releases, audit };
        }
        if (action === 'upsert') {
          if (!access.edit) throw fail('未授予发布单编辑权限。', 403);
          const title = String(payload.title || '').trim().slice(0, 120);
          if (!title) throw fail('请填写发布单标题。');
          const existing = payload.id ? releases.find((r) => r.id === payload.id) : null;
          const checklist = (Array.isArray(payload.checklist) ? payload.checklist : []).map((c) => ({
            id: c.id || randomUUID(),
            label: String(c.label || '').trim(),
            module: String(c.module || ''),
            done: c.done === true,
          })).filter((c) => c.label);
          const item = {
            id: existing?.id || randomUUID(),
            title,
            version: String(payload.version || '').trim().slice(0, 40),
            project: String(payload.project || '').trim().slice(0, 80),
            gitRef: String(payload.gitRef || '').trim().slice(0, 80),
            status: ['draft', 'ready', 'released', 'rolled-back'].includes(payload.status) ? payload.status : 'draft',
            rollbackPlan: String(payload.rollbackPlan || '').trim().slice(0, 2000),
            notes: String(payload.notes || '').trim().slice(0, 4000),
            checklist,
            updatedAt: new Date().toISOString(),
            updatedBy: actor,
          };
          if (existing) Object.assign(existing, item);
          else releases.unshift(item);
          await atomicFile(releaseFile, JSON.stringify({ items: releases }, null, 2));
          await recordAudit(actor, 'audit-release', 'upsert', `${title} [${item.status}]`);
          return { releases, audit: await readCombinedAudit() };
        }
        if (action === 'remove') {
          if (!access.edit) throw fail('未授予发布单删除权限。', 403);
          const removed = releases.find(r => r.id === payload.id);
          if (!removed) throw fail('未找到发布单。', 404);
          releases = releases.filter(r => r !== removed);
          await atomicFile(releaseFile, JSON.stringify({ items: releases }, null, 2));
          await recordAudit(actor, 'audit-release', 'remove', removed.title);
          return { releases, audit: await readCombinedAudit() };
        }
        throw fail('未知的发布审计操作。', 404);
      }

      throw fail('未知的工作台模块。', 404);
    },
    async close() {
    },
  };
}
