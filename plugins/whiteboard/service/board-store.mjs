import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { atomicFile, fail } from 'devkit:service';
import { boardRequest } from './screenshot-board.mjs';

const valid = id => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id);
const invalid = () => fail(500, '白板索引或内容不完整，请从同一份备份恢复。');
const limit = 48 * 1024 * 1024;
const partName = /^board-([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})\.json$/;
const marker = (store, key) => 'devkit-whiteboard-v2/' + store + '/' + key;
const header = (store, key) => '{"storage":"' + marker(store, key) + '","board":';
const info = file => lstat(file, { bigint:true });
const unchanged = (a,b) => a.isFile() && b.isFile() && a.dev === b.dev && a.ino === b.ino &&
  a.size === b.size && a.ctimeNs === b.ctimeNs && a.mtimeNs === b.mtimeNs;

// A crash or busy file can leave a removed board behind. A filename alone
// never proves ownership. Only reclaim older volumes from this exact store
// while the verified membership index still describes the same generation.
async function cleanup(folder, index, generation, store, files) {
  const live = new Set(files.values());
  for (const entry of await readdir(folder, { withFileTypes:true })) {
    const key = entry.isFile() && partName.exec(entry.name)?.[1];
    if (!key || live.has(key)) continue;
    try {
      const file = path.join(folder, entry.name);
      const stat = await info(file);
      if (!stat.isFile() || stat.nlink !== 1n || stat.mtimeNs > generation.mtimeNs || stat.size > limit + 256) continue;
      const text = await readFile(file, 'utf8');
      if (!text.startsWith(header(store, key))) continue;
      const {board} = JSON.parse(text);
      if (!valid(board?.id) || files.has(board.id) || !Array.isArray(board.marks)) continue;
      if (!unchanged(generation,await info(index))) return;
      if (unchanged(stat,await info(file))) await unlink(file);
    } catch { /* Unrecognized or busy files remain untouched. */ }
  }
}

// The index determines membership and order. Each board has one stable file:
// replacing that file commits an edit without rewriting the other boards.
export async function openBoards(directory, section) {
  const folder = path.join(directory, 'collaboration');
  const index = path.join(folder, section + '.json');
  const filename = key => path.join(folder, 'board-' + key + '.json');
  await mkdir(folder, { recursive: true });
  let source = [], generation;
  try { generation = await info(index); source = JSON.parse(await readFile(index, 'utf8')); }
  catch (error) { if (generation || error.code !== 'ENOENT') throw error; }
  const store = source?.store ?? randomUUID();
  let identified = !!source?.store;

  // Older installations have a single array. Do not migrate it on a read,
  // or publish references to new files before all their writes have succeeded.
  let rows = [], files = new Map(), version = randomUUID(), queue = Promise.resolve();
  const sizes = new WeakMap();
  if (Array.isArray(source)) rows = source;
  else {
    if (source?.version !== 2 || !valid(store) || !Array.isArray(source.boards) || source.boards.length > 80) invalid();
    const used = new Set();
    for (const ref of source.boards) {
      if (!valid(ref?.id) || !valid(ref.key) || used.has(ref.key)) invalid();
      used.add(ref.key);
      const data = await readFile(filename(ref.key), 'utf8').catch(error => {
        if (error.code === 'ENOENT') invalid();
        throw error;
      });
      const parsed = JSON.parse(data);
      const wrapped = parsed?.storage === marker(store,ref.key);
      const board = wrapped ? parsed.board : parsed;
      if (board?.id !== ref.id) invalid();
      rows.push(board);
      files.set(ref.id, ref.key);
      sizes.set(board, Buffer.byteLength(data) - (wrapped ? header(store,ref.key).length + 1 : 0));
    }
  }
  if (rows.some(b => !valid(b?.id) || !Array.isArray(b.marks)) || new Set(rows.map(b => b.id)).size !== rows.length) invalid();
  if (identified) await cleanup(folder, index, generation, store, files).catch(() => {});
  source = undefined;

  async function commit(next, authorize) {
    const refs = new Map(), pending = [];
    const membership = next.length !== files.size || next.length !== rows.length;
    // Include array brackets and commas to preserve the original logical quota.
    let size = 2 + Math.max(0, next.length - 1);
    for (const board of next) {
      const key = files.get(board.id) ?? randomUUID();
      refs.set(board.id, key);
      if (!files.has(board.id) || !sizes.has(board)) {
        const data = JSON.stringify(board);
        sizes.set(board, Buffer.byteLength(data));
        pending.push({ key, data:identified || membership ? header(store,key) + data + '}' : data });
      }
      size += sizes.get(board);
    }
    if (size > limit) fail(413, '栏目存储已满，请删除旧项目。');
    const staged = [];
    try {
      for (const { key, data } of pending) {
        await atomicFile(filename(key), data, 0o600, { beforeReplace: authorize });
        if (membership) staged.push(key);
      }
      if (membership) {
        const boards = Array.from(refs, ([id, key]) => ({ id, key }));
        await atomicFile(index, JSON.stringify({ version: 2, store, boards }), 0o600, { beforeReplace: authorize });
        identified = true;
      }
    } catch (error) {
      for (const key of staged) await unlink(filename(key)).catch(() => {});
      throw error;
    }
    const previous = files;
    files = refs;
    rows = next;
    version = randomUUID();
    for (const [id, key] of previous) if (!files.has(id)) await unlink(filename(key)).catch(() => {});
  }

  function request(action, input = {}, access = {}) {
    const done = queue.then(async () => {
      access.authorize?.();
      // One opt-in library view. Only the loaded v2 index can name files.
      // Backups and migrations can change mtime independently of board edits.
      if (action === 'list' && !input?.sync && input?.view === 'file-times') {
        const stamps = await Promise.all(rows.map(async board => {
          const key = files.get(board.id);
          if (!key) return;
          const stat = await info(filename(key)).catch(() => null);
          if (stat?.isFile()) return { id: board.id, revision: board.revision, mtime: Number(stat.mtimeMs) };
        }));
        access.authorize?.();
        return { fileTimes: stamps.filter(Boolean) };
      }
      const sync = action === 'list' && input?.sync === true;
      if (sync && input.version === version) return { version };
      const result = await boardRequest({ rows, folder, action, input: input || {}, access,
        commit: next => commit(next, access.authorize) });
      return sync ? { version, items: result } : result;
    });
    queue = done.catch(() => {});
    return done;
  }
  return { request, close: () => queue };
}
