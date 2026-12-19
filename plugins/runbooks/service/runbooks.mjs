import { workspaceLoader } from 'devkit:service';
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { atomicJsonUpdates } from 'devkit:service';
import { buildShellCommand, decodeShellOutput } from 'devkit:service';
import { outputWindow } from './output-window.mjs';
import { createAuditLog } from 'devkit:service';

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

function killProcessTree(child) {
  if (!child?.pid) return;
  if (process.platform === 'win32') {
    try {
      const killer = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      killer.once('error', () => { try { child.kill(); } catch { /* Process already exited. */ } });
      killer.unref?.();
    } catch { /* fallback below */ }
    try { child.kill(); } catch { /* ignore */ }
    return;
  }
  try { process.kill(-child.pid, 'SIGKILL'); } catch {
    try { child.kill('SIGTERM'); } catch { /* ignore */ }
  }
}

function runbookCommand(template, params, platform = process.platform) {
  const windows = platform === 'win32';
  const environment = {};
  const names = new Map();
  const prefix = 'DEVKIT_RUNBOOK_' + randomUUID().replaceAll('-', '') + '_';
  const placeholder = /\{\{\s*([\w.-]+)\s*\}\}/g;
  const reference = (_, key) => {
    if (!names.has(key)) {
      const value = String(Object.hasOwn(params, key) ? params[key] ?? '' : '');
      if (value.includes('\0')) throw fail('脚本参数不能包含空字符。');
      const name = prefix + names.size;
      environment[name] = value;
      names.set(key, name);
    }
    return (windows ? '${env:' : '${') + names.get(key) + '}';
  };
  // The shell parses the saved template. Parameter values travel separately.
  const tokens = windows
    ? /`[\s\S]|'(?:[^']|'')*'|"(?:[^"`]|`[\s\S])*"|\{\{\s*([\w.-]+)\s*\}\}/g
    : /\\[\s\S]|'[^']*'|"(?:[^"\\]|\\[\s\S])*"|\{\{\s*([\w.-]+)\s*\}\}/g;
  const command = template.replace(tokens, (token, key) => {
    if (key !== undefined) return '"' + reference(token, key) + '"';
    if (token.startsWith('"')) return token.replace(placeholder, reference);
    if (!token.startsWith("'") || !token.includes('{{')) return token;
    if (!windows) return token.replace(placeholder, (match, name) => '\'"' + reference(match, name) + '"\'');
    const content = token.slice(1, -1).replaceAll("''", "'").replace(/[`"$]/g, char => '`' + char);
    return '"' + content.replace(placeholder, reference) + '"';
  });
  return { ...buildShellCommand(command, platform), env: { ...process.env, ...environment } };
}

export async function createOpsHub(directory) {
  const folder = path.join(directory, 'ops-hub');
  await mkdir(folder, { recursive: true });
  const runbookFile = path.join(folder, 'runbooks.json');
  const opsAuditFile = path.join(folder, 'ops-audit.jsonl');

  async function loadJson(filepath, fallback) {
    try { return JSON.parse(await readFile(filepath, 'utf8')); }
    catch (err) { if (err.code === 'ENOENT') return fallback; throw err; }
  }

  const state = { items: [] };
  const writes = atomicJsonUpdates(runbookFile, state);
  const version = row => row.revision || row.updatedAt || row.id;
  function checkRevision(row, supplied) {
    if (!row || supplied !== version(row)) throw fail('手册已变更，请刷新后重新核对模板和参数。', 409);
  }
  const view = (payload, id = payload.selected) => {
    if (payload.view === 'detail') {
      const row = state.items.find(r => r.id === id);
      if (!row) throw fail('手册已移除，请刷新列表。', 404);
      return { item: { ...row, revision: version(row) } };
    }
    const selected = state.items.some(r => r.id === id) ? id : state.items[0]?.id;
    return {
      items: state.items.map(row => {
        if (payload.view !== 'list' || row.id === selected) return { ...row, revision: version(row) };
        const { template, params, ...summary } = row;
        return { ...summary, revision: version(row), paramCount: params.length };
      }),
      activeRuns: runningScripts.size, limit: 8,
    };
  };
  const modules = new Map([
    ['runbooks', workspaceLoader('脚本库', runbookFile, async () => {
      state.items = (await loadJson(runbookFile, { items: [] })).items || [];
    })],
  ]);

  const localAudit = createAuditLog(opsAuditFile);

  const runningScripts = new Map();
  const scriptResults = new Set();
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

      if (module === 'runbooks') {
        if (action === 'get') return view(payload);
        if (action === 'upsert') {
          if (!access.edit) throw fail('未授予运维脚本编辑权限。', 403);
          const name = String(payload.name || '').trim().slice(0, 80);
          const template = String(payload.template || '').trim();
          if (!name || !template) throw fail('请填写手册名称和脚本/命令模板。');
          const params = (Array.isArray(payload.params) ? payload.params : []).map((p) => ({
            name: String(p.name || '').trim(),
            label: String(p.label || p.name || '').trim().slice(0, 60),
            defaultValue: String(p.defaultValue ?? ''),
            required: p.required !== false,
          })).filter((p) => p.name);
          const item = {
            id: payload.id || randomUUID(), revision: randomUUID(),
            name,
            category: String(payload.category || '常用排障').trim().slice(0, 40),
            risk: ['low', 'medium', 'high'].includes(payload.risk) ? payload.risk : 'low',
            description: String(payload.description || '').trim().slice(0, 300),
            template,
            params,
            updatedAt: new Date().toISOString(),
            updatedBy: actor,
          };
          await writes.update(draft => {
            access.authorize?.();
            if (!payload.id) draft.items.unshift(item);
            else {
              const index = draft.items.findIndex(row => row.id === payload.id);
              checkRevision(draft.items[index], payload.revision ?? payload.updatedAt);
              draft.items[index] = item;
            }
          });
          await recordAudit(actor, 'runbooks', 'upsert', name);
          return view(payload, item.id);
        }
        if (action === 'remove') {
          if (!access.edit) throw fail('未授予运维脚本删除权限。', 403);
          const removed = await writes.update(draft => {
            access.authorize?.();
            const index = draft.items.findIndex(row => row.id === payload.id);
            checkRevision(draft.items[index], payload.revision);
            return draft.items.splice(index, 1)[0];
          });
          await recordAudit(actor, 'runbooks', 'remove', removed.name);
          return view(payload);
        }
        const owner = context.session || 'local';
        if (action === 'cancel-run') {
          if (!access.run) throw fail('未授予执行运维脚本权限。', 403);
          const entry = runningScripts.get(payload.runId);
          if (!entry || entry.owner !== owner) throw fail('找不到当前会话正在执行的脚本。', 404);
          entry.stop('cancelled');
          return { cancelled: true };
        }
        if (action === 'run') {
          if (!access.run) throw fail('未授予执行运维脚本权限。', 403);
          const item = state.items.find((r) => r.id === payload.id);
          if (!item) throw fail('未找到运维脚本。', 404);
          checkRevision(item, payload.revision);
          const values = payload.values && typeof payload.values === 'object' ? payload.values : {};
          const missing = (item.params || []).filter((p) => p.required !== false && !String(Object.hasOwn(values, p.name) ? values[p.name] ?? '' : '').trim());
          if (missing.length) throw fail(`缺少必填参数：${missing.map((p) => p.label || p.name).join('、')}`);
          const runId = /^[a-f0-9-]{36}$/.test(String(payload.runId || '')) ? payload.runId : randomUUID();
          if (runningScripts.has(runId)) throw fail('本次脚本正在执行，请勿重复提交。', 409);
          if (runningScripts.size >= 8) throw fail('已达到 8 项并发上限，请等待正在运行的手册完成。', 409);
          const shell = runbookCommand(item.template, values);
          const started = Date.now();
          const execution = new Promise((resolve) => {
            const child = spawn(shell.bin, shell.args, { env: shell.env, windowsHide: true, detached: process.platform !== 'win32' });
            const output = outputWindow(decodeShellOutput);
            let settled = false;
            const formatOutput = (suffix = '') => {
              const text = output.text();
              return (text + suffix).trim();
            };
            let termination = '', forced;
            const done = (val) => {
              if (settled) return;
              settled = true; clearTimeout(timer); clearTimeout(forced);
              runningScripts.delete(runId);
              resolve({ ...val, cancelled: termination === 'cancelled', termination });
            };
            const stop = (reason) => {
              if (settled || termination) return;
              termination = reason;
              killProcessTree(child);
              forced = setTimeout(() => done({ exitCode: -1, output: formatOutput('\n[终止返回超时]'), durationMs: Date.now() - started }), 5000);
            };
            child.stdout?.on('data', output.add);
            child.stderr?.on('data', output.add);
            const timer = setTimeout(() => stop('timeout'), 30_000);
            runningScripts.set(runId, { owner, stop });
            child.once('error', (err) => done({ exitCode: -1, output: err.message, durationMs: Date.now() - started }));
            child.once('close', (code) => done({
              exitCode: termination ? -1 : code ?? -1,
              output: formatOutput(termination === 'cancelled' ? '\n[已停止]' : termination === 'timeout' ? '\n[运行超时，已终止]' : ''),
              durationMs: Date.now() - started,
            }));
          });
          scriptResults.add(execution);
          const result = await execution.finally(() => scriptResults.delete(execution));
          await recordAudit(actor, 'runbooks', 'run', `${item.name} (exit ${result.exitCode})`, result.exitCode === 0 ? 'ok' : 'failed');
          return result;
        }
        throw fail('未知的运维脚本操作。', 404);
      }

      throw fail('未知的工作台模块。', 404);
    },
    async close() {
      await writes.flush();
      for (const run of runningScripts.values()) run.stop('cancelled');
      await Promise.allSettled(scriptResults);
    },
  };
}
