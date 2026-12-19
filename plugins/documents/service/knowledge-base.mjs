import { bodyMatch, resourceKeys, searchIndex } from '../src/knowledge-markdown.ts';
import { setImmediate as yieldToIO } from 'node:timers/promises';
import { configGroup } from 'devkit:service';
import { randomUUID } from 'node:crypto';
import { readFile, lstat, rename } from 'node:fs/promises';
import path from 'node:path';
import { atomicFile } from 'devkit:service';
import { officialPlugins } from 'devkit:service';
import { createManualReader, splitLegacyManual } from './linux-manual-host.mjs';

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
function folderName(value) {
  if (typeof value !== 'string' || value.length > 240) fail(400, '目录路径最多 240 字符。');
  return value
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean)
    .join('/');
}
function content(input) {
  const { title, project = '', body, folder = '', tags = input.kind ? [input.kind] : [] } = input;
  if (typeof title !== 'string' || !title.trim() || title.length > 120)
    fail(400, '请输入 1 至 120 字符的文档标题。');
  if (typeof project !== 'string' || project.length > 120) fail(400, '项目名称最多 120 字符。');
  if (
    !Array.isArray(tags) ||
    tags.length > 32 ||
    tags.some((tag) => typeof tag !== 'string' || tag.length > 80)
  )
    fail(400, '最多 32 个标签，每个最多 80 字符。');
  if (typeof body !== 'string' || body.includes('\0') || body.length > 120000)
    fail(400, 'Markdown 正文最多 12 万字符。');
  return {
    title: title.trim(),
    project: project.trim(),
    folder: folderName(folder),
    tags: [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))],
    body: body.replace(/\r\n?/g, '\n'),
  };
}

export async function createKnowledgeBase(directory, section = 'knowledge', plugins = officialPlugins) {
  const readManual = section === 'dev-docs' && createManualReader(plugins);
  let manualIds = readManual ? null : undefined;
  const name = section === 'dev-docs' ? 'dev-docs.json' : 'knowledge.json';
  const file = path.join(await configGroup(directory, 'planning'), name);
  const previous = path.join(directory, name);
  const stat = path => lstat(path).catch(error => { if (error.code !== 'ENOENT') throw error; });
  const legacy = await stat(previous);
  if (legacy) {
    if (!legacy.isFile()) throw new Error('旧配置必须是普通文件：' + name);
    if (await stat(file)) throw new Error('新旧配置同名，请核对并保留所需版本：' + file);
    await rename(previous, file);
  }
  let pages = [],
    folders = [];
  try {
    const data = JSON.parse(await readFile(file, 'utf8'));
    if (![1, 2].includes(data.version) || !Array.isArray(data.pages)) fail(500, '知识库文件格式无效。');
    for (const page of data.pages) {
      if (typeof page.id !== 'string' || !Array.isArray(page.history)) fail(500, '知识库文档格式无效。');
      for (const entry of [page, ...page.history]) {
        Object.assign(entry, content(entry));
        delete entry.kind;
        if (!Number.isSafeInteger(entry.revision) || entry.revision < 1) fail(500, '知识库版本记录无效。');
      }
    }
    const source = readManual ? splitLegacyManual(data) : data;
    pages = source.pages;
    manualIds = source.manualIds;
    folders = [
      ...new Set([...(source.folders ?? []).map(folderName), ...pages.map((p) => p.folder)].filter(Boolean)),
    ];
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const current = ({ history, ...entry }) => entry;
  function requirePage(id) {
    return pages.find((page) => page.id === id) ?? fail(404, '找不到这篇文档，可能已被删除。');
  }
  let queue = Promise.resolve();
  async function update(action, input, { actor = '桌面端', authorize }) {
    authorize?.();
    if (action === 'restore-manual') {
      const manual = readManual && await readManual();
      if (!manual?.pages.length) fail(409, '请先启用 Linux 命令手册。');
      await persist(pages, folders, authorize, null);
      manualIds = null;
      return;
    }
    if (action === 'create-folder') {
      const folder = folderName(input.folder);
      if (!folder) fail(400, '请输入目录名称。');
      if (!folders.includes(folder)) {
        const next = [...folders, folder];
        await persist(pages, next, authorize);
        folders = next;
      }
      return folders;
    }
    const previous = action === 'create' ? undefined : requirePage(input.id);
    if (previous && input.revision !== previous.revision)
      fail(409, '这篇文档已有新版本，请对照后保存或另存副本。');
    let next, page;
    if (action === 'remove') {
      next = pages.filter((item) => item !== previous);
    } else {
      let source = input;
      if (action === 'restore') {
        source = previous.history.find((entry) => entry.revision === input.version);
        if (!source) fail(404, '此历史版本已不存在。');
      }
      page = {
        ...content(source),
        id: previous?.id ?? randomUUID(),
        revision: (previous?.revision ?? 0) + 1,
        actor,
        updated: new Date().toISOString(),
        history: previous ? [current(previous), ...previous.history].slice(0, 20) : [],
      };
      next = previous ? pages.map((item) => (item === previous ? page : item)) : [...pages, page];
    }
    const nextFolders = page?.folder && !folders.includes(page.folder) ? [...folders, page.folder] : folders;
    await persist(next, nextFolders, authorize);
    pages = next;
    folders = nextFolders;
    return page ? current(page) : null;
  }
  async function persist(next, nextFolders, authorize, included = manualIds) {
    const json = JSON.stringify({ version: 2, pages: next, folders: nextFolders, manualIds: included });
    if (Buffer.byteLength(json) > 32 * 1024 * 1024) fail(413, '知识库的 32 MiB 存储空间已满。');
    await atomicFile(file, json, 0o600, { beforeReplace: authorize });
  }
  // Edits replace the page object, and a new manual revision replaces its
  // chapters. Weak keys invalidate both indexes without retaining old bodies.
  const terms = new WeakMap(), links = new WeakMap();
  let cached;
  function catalog(manual) {
    if (cached && cached.pages === pages && cached.manual === manual && cached.manualIds === manualIds) return cached;
    const owned = new Set(pages.map(page => page.id));
    const allowed = manualIds && new Set(manualIds);
    const chapters = [];
    let hidden = 0;
    for (const page of manual?.pages ?? []) {
      if (owned.has(page.id)) continue;
      if (!allowed || allowed.has(page.id)) chapters.push(page); else hidden++;
    }
    const source = [...pages, ...chapters];
    return cached = { pages, manual, manualIds, source, owned, chapters, hidden, byId:new Map(source.map(row=>[row.id,row])) };
  }
  const searches = new Map();
  async function lookup(all, input, context, cancelled) {
    const hits = [], ids = [];
    const term = typeof input.search === 'string' ? input.search.trim().toLowerCase() : '';
    const reference = input.references;
    let deadline = performance.now() + 8;
    for (const page of all) {
      if (performance.now() >= deadline) {
        await yieldToIO();
        context.authorize?.();
        if (cancelled()) return {hits:[]};
        deadline = performance.now() + 8;
      }
      if (reference) {
        if (!links.has(page)) links.set(page, resourceKeys(page.body));
        if (links.get(page).has(reference.page + '/' + reference.id)) ids.push(page.id);
      } else if (term && term.length <= 120000) {
        if (!terms.has(page)) terms.set(page, searchIndex(page.body, section === 'dev-docs'));
        const hit = bodyMatch(page.body, term, section === 'dev-docs', terms.get(page));
        if (hit) hits.push([page.id, hit]);
      }
    }
    return reference ? { ids } : { hits };
  }
  return {
    async request(action, input = {}, context = {}) {
      if (action === 'library' || action === 'list') {
        const manual = readManual && await readManual();
        const { source, owned, chapters, hidden, byId } = catalog(manual);
        if (action === 'list' && typeof input?.documentId === 'string') {
          const match = byId.get(input.documentId);
          return match ? [current(match)] : [];
        }
        if (action === 'library' && (input?.references || typeof input?.search === 'string'))
        {
          const key = !input.references && typeof input.searchOwner === 'string' && input.searchOwner.length === 36 ? input.searchOwner : null;
          const token = {};
          if (key) searches.set(key, token);
          try { return await lookup(source, input, context, () => key && searches.get(key) !== token); }
          finally { if (key && searches.get(key) === token) searches.delete(key); }
        }
        const all = source.map(page => {
          if (input?.summary === true || (input?.check && !owned.has(page.id))) {
            const { body, history, ...metadata } = page;
            return metadata;
          }
          return current(page);
        });
        if (action === 'library') return {
          pages: all, folders: [...new Set([...folders, ...chapters.map(page => page.folder)])],
          ...(manual && { manual: { ids: chapters.map(page => page.id), error: manual.error,
            hidden } }),
        };
        return input?.summary === true
          ? all.map(({ id, title, project, folder, tags }) => ({ id, title, project, folder, tags }))
          : all;
      }
      if (action === 'history') {
        const history = requirePage(input?.id).history;
        // Existing callers pass the current page (including its own revision).
        // Only the explicit history selector requests one older body.
        if (input.historyRevision !== undefined) return history.filter(row => row.revision === input.historyRevision);
        return input.summary ? history.map(({body,...metadata},i) => i ? metadata : {...metadata,body}) : history;
      }
      if (!(readManual && action === 'restore-manual') && !['create', 'save', 'restore', 'remove', 'create-folder'].includes(action))
        fail(404, '未知的知识库操作。');
      if (!input || typeof input !== 'object') fail(400, '文档请求无效。');
      const result = queue.then(() => update(action, input, context));
      queue = result.catch(() => {});
      return result;
    },
    close: () => queue,
  };
}
