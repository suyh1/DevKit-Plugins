import path from 'node:path';
import { mkdir, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { atomicFile, fail } from 'devkit:service';

export async function openCollection(directory, name, create, concurrent = []) {
  const folder = path.join(directory, 'collaboration');
  const file = path.join(folder, name + '.json');
  await mkdir(folder, { recursive: true });
  let rows;
  try {
    rows = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    rows = [];
  }
  if (
    !Array.isArray(rows) ||
    rows.some((row) => !row || typeof row.id !== 'string' || !/^[a-f0-9-]{36}$/.test(row.id))
  )
    fail(500, '协作数据索引无效。');
  const state = { rows, file, version: randomUUID(), queue: Promise.resolve() };
  const handler = await create(() => { state.version = randomUUID(); }, () => state.rows);
  async function request(action, input = {}, access = {}) {
    const perform = async () => {
      access.authorize?.();
      const commit = async (rows) => {
        const json = JSON.stringify(rows);
        if (Buffer.byteLength(json) > 48 * 1024 * 1024) fail(413, '栏目存储已满，请删除旧项目。');
        await atomicFile(state.file, json, 0o600, { beforeReplace: access.authorize });
        state.rows = rows;
        state.version = randomUUID();
      };
      const args = { rows: state.rows, commit, action, input: input || {}, access, folder };
      if (action === 'list' && input?.sync === true) {
        if (input.version === state.version) return { version: state.version };
        args.rows = state.rows;
        const items = await handler.request(args);
        return { version: state.version, items };
      }
      return handler.request(args);
    };
    if (concurrent.includes(action)) return perform();
    const result = state.queue.then(perform);
    state.queue = result.catch(() => {});
    return result;
  }
  return {
    request, release: owner => handler.release?.(owner),
    async close() { await state.queue; await handler.close?.(); },
  };
}

export function sharedAccess({ services, session, token, ensureCurrentSession }) {
  return {
    sshAllowed: services['lan-hosts']?.enabled && services['lan-hosts'].terminal,
    authorize: ensureCurrentSession, actor: session.visitor || '共享访客', owner: token, publisherSession: token,
  };
}
export function checkAccess(allowed) {
  if (!allowed) fail(403, '当前访客只有查看权限。');
}
export const desktopAccess = owner => ({ owner, actor: '主机', desktopAdmin: true });
