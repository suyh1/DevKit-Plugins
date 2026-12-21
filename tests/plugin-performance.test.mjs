import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { act, createElement } from 'react';
import { atomicFile } from './host-fixture/atomic-file.mjs';
import { buildService } from '../scripts/build-service.mjs';
import { mountWorkspace } from './workspace-render.mjs';
import { createPreviewBudget } from '../plugins/traffic-proxy/service/preview-budget.mjs';

async function serviceFixture(id) {
  const { source } = await buildService(id);
  const { register } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  return register({ atomicFile, async configGroup(root, name) {
    const dir = path.join(root, name);
    await mkdir(dir, { recursive: true });
    return dir;
  } });
}

async function temporary(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'devkit-perf-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('summary, article, search and backlinks follow edits without disclosing unrelated bodies', async t => {
  const { createKnowledgeBase } = await serviceFixture('documents');
  const kb = await createKnowledgeBase(await temporary(t), 'dev-docs');
  const target = await kb.request('create', { title: 'target', body: 'private body' });
  const link = '[target](#dev-docs/' + target.id + '~h1)';
  const article = await kb.request('create', { title: 'guide', body: 'ls also lists files.\n\n## ls\n' + link });
  const summary = await kb.request('library', { summary: true });
  assert.equal(summary.pages.length, 2);
  assert.ok(summary.pages.every(page => !('body' in page) && !('history' in page)));
  assert.deepEqual(await kb.request('list', { documentId: target.id }), [target]);
  const backlinks = () => kb.request('library', { references: { page: 'dev-docs', id: target.id } });
  const search = () => kb.request('library', { search: 'LS' });
  assert.deepEqual((await backlinks()).ids, [article.id]);
  assert.deepEqual((await search()).hits, [[article.id, { heading: true, line: 2, snippet: '## ls' }]]);
  const next = await kb.request('save', { ...article, body: '`' + link + '`' });
  assert.deepEqual((await search()).hits, []);
  assert.deepEqual((await backlinks()).ids, []);
  assert.deepEqual((await kb.request('library', { check: true })).pages, [target, next]);
  await kb.request('remove', next);
  assert.deepEqual(await kb.request('list', { documentId: article.id }), []);
});

test('reading a large library mounts a bounded directory and ignores stale article responses', async t => {
  const pages = Array.from({ length: 240 }, (_, i) => ({
    id: String(i), title: 'Article ' + i, project: '', folder: '', tags: [], revision: 1, updated: '2026-01-01',
  }));
  const pending = Promise.withResolvers();
  const details = [];
  let selected = '239';
  const { container, render } = await mountWorkspace(t, 'documents', {}, {
    'devkit:v1/TextControl': { TextInput: ({ embedded, ...rest }) => createElement('input', rest) },
    'devkit:v1/navigation': { useWorkspaceResource: () => selected },
    'devkit:v1/operations': { async opsRequest(_, action, input) {
      if (action === 'library' && input.summary) return { pages, folders: [] };
      if (action === 'library' && input.references) return { ids: [] };
      if (action === 'list') {
        details.push(input.documentId);
        if (input.documentId === '239') await pending.promise;
        return [{ ...pages[Number(input.documentId)], body: 'body ' + input.documentId }];
      }
      throw Error(action);
    } },
  });
  assert.equal(container.querySelectorAll('.kb-card').length, 101);
  assert.equal(container.querySelector('[aria-current=page] strong').textContent, 'Article 239');
  selected = '12';
  await render();
  await act(async () => pending.resolve());
  assert.match(container.querySelector('.kb-prose').textContent, /body 12/);
  assert.deepEqual(details, ['239', '12']);
});

test('checks wait for bodies, ignore stale sessions, and allow retry and genuinely empty libraries', async t => {
  const pages = Array.from({ length: 12 }, (_, i) => ({
    id: String(i), title: 'Article ' + i, project: '', folder: '', tags: [], revision: 1, updated: '2026-01-01',
  }));
  const library = { pages: pages.map(page => ({ ...page, body: 'content' })), folders: [] };
  const checks = [];
  const { container, render } = await mountWorkspace(t, 'documents', { portal: true, visitor: 'first' }, {
    'devkit:v1/TextControl': { TextInput: ({ embedded, ...rest }) => createElement('input', rest) },
    'devkit:v1/useNarrowWorkspace': { useNarrowWorkspace: () => true },
    'devkit:v1/operations': { async opsRequest(_, action, input) {
      assert.equal(action, 'library');
      if (input.summary) return { pages, folders: [] };
      assert.ok(input.check);
      const check = Promise.withResolvers();
      checks.push(check);
      return check.promise;
    } },
  });
  const click = text => act(async () => [...container.querySelectorAll('button')].find(b => b.textContent === text).click());
  await click('检查引用');
  assert.match(container.textContent, /正在读取文档正文/);
  assert.doesNotMatch(container.textContent, /已检查/);
  await click('重新读取并复查');
  assert.equal(checks.length, 1);
  await act(async () => checks[0].resolve(library));
  // Reading the bodies precedes the time-sliced reference check. A slow frame
  // can yield to another event loop turn even for this small fixture.
  await t.waitFor(() => assert.match(container.textContent, /已检查 12 篇/));
  await click('重新读取并复查');
  await act(async () => checks[1].reject(Error('读取中断')));
  assert.match(container.textContent, /读取中断/);
  await click('重新读取并复查');
  await act(async () => checks[2].resolve({ pages: [], folders: [] }));
  assert.match(container.textContent, /已检查 0 篇/);
  await click('重新读取并复查');
  await click('返回文档库');
  await act(async () => checks[3].resolve(library));
  assert.equal(container.querySelector('.kb-check'), null);
  await click('检查引用');
  await render({ visitor: 'second' });
  await act(async () => checks[4].resolve(library));
  assert.equal(container.querySelector('.kb-check'), null);
});

test('switching to the narrow directory restores the current item without stealing subsequent search focus', async t => {
  const page = { id: 'a', title: 'One', revision: 1, folder: '', project: '', tags: [], body: 'Hello' };
  const { container, window } = await mountWorkspace(t, 'documents', { portal: true }, {
    'devkit:v1/TextControl': { TextInput: ({ embedded, ...rest }) => createElement('input', rest) },
    'devkit:v1/useNarrowWorkspace': { useNarrowWorkspace: () => true },
    'devkit:v1/navigation': { useWorkspaceResource: () => page.id },
    'devkit:v1/operations': { async opsRequest(_, action, input) {
      return input.references ? { ids: [] } : { pages: [page], folders: [] };
    } },
  });
  const button = container.querySelector('.kb-reader-switch');
  button.focus();
  await act(async () => button.click());
  assert.equal(window.document.activeElement, container.querySelector('.kb-card'));
  const search = container.querySelector('.kb-search input');
  search.focus();
  await new Promise(resolve => window.requestAnimationFrame(resolve));
  assert.equal(window.document.activeElement, search);
});

test('draft writes are merged and flushed on page hide and loss of edit permission', async t => {
  let token = '';
  let change;
  const { window, render } = await mountWorkspace(t, 'documents', { canEdit: true }, {
    'devkit:v1/TextControl': { TextInput: ({ embedded, ...rest }) => createElement('input', rest) },
    'devkit:v1/navigation': { useWorkspaceResource: () => token ? 'write:' + token : '' },
    'devkit:v1/operations': { opsRequest: async () => ({ pages: [], folders: [] }) },
    'devkit:v1/CodeEditor': { default: props => { change = props.onChange; return createElement('div'); } },
  });
  const original = globalThis.matchMedia;
  globalThis.matchMedia = window.matchMedia.bind(window);
  t.after(() => { if (original) globalThis.matchMedia = original; else delete globalThis.matchMedia; });
  token = 'draft1';
  const key = 'devkit:knowledge-draft:2:desktop:' + token;
  window.localStorage.setItem(key, JSON.stringify({
    token, form: { title: 'draft', project: '', tags: [], folder: '', body: '' }, changed: true, time: Date.now(),
  }));
  const body = () => JSON.parse(window.localStorage.getItem(key)).form.body;
  await render();
  await act(async () => { change('first'); change('second'); });
  assert.equal(body(), '');
  window.dispatchEvent(new window.Event('pagehide'));
  assert.equal(body(), 'second');
  await act(async () => change('last'));
  await render({ canEdit: false });
  assert.equal(body(), 'last');
});

test('a shared preview budget frees unmarked bodies and invalidates incomplete replay bytes', () => {
  const budget = createPreviewBudget(20);
  const first = { id: 1, reqBody: 'abc', reqBodyBase64: 'xx' };
  const second = { id: 2, resBody: 'abcde' };
  const latest = { id: 3, resBody: 'abcde' };
  budget.add(first);
  budget.mark(first, true);
  budget.add(second);
  budget.add(latest);
  assert.equal(second.resBody, '');
  assert.match(second.resBodyNote, /释放/);
  assert.equal(first.reqBody, 'abc');
  budget.mark(first, false);
  budget.remove(latest);
  budget.add({ resBody: '123456' });
  assert.equal(first.id, 1);
  assert.equal(first.reqBody, '');
  assert.equal(first.reqBodyBase64, undefined);
  assert.equal(first.reqBodyIncomplete, true);
});

test('Git summary counts nested untracked files with spaces and line breaks exactly', async t => {
  const { createGitWorkspace } = await serviceFixture('git');
  const root = await temporary(t);
  const repo = path.join(root, 'repo');
  await mkdir(path.join(repo, 'nested'), { recursive: true });
  execFileSync('git', ['init', '-b', 'main'], { cwd: repo, stdio: 'ignore' });
  const manager = await createGitWorkspace(root);
  const [{ id }] = await manager.request('register', { root: repo });
  const filename = process.platform === 'win32' ? 'nested file' : 'nested file\nname';
  await writeFile(path.join(repo, 'nested', filename), 'hello');
  await writeFile(path.join(repo, 'nested', '另一个文件'), 'content');
  const summary = await manager.request('summary', { id });
  assert.equal(summary.changed, 2);
  assert.equal(summary.conflicts, 0);
  assert.equal(summary.branch, 'main');
  assert.equal(summary.files, undefined);
  assert.equal((await manager.request('state', { id })).files.length, 2);
});

test('archive polls only running IDs, waits for replies, retries and stops after completion', async t => {
  const running = { id: 'one', created: Date.now(), label: 'job', status: '进行中', products: [], bytes: 0 };
  const finished = { ...running, id: 'old', status: '已完成', finished: Date.now() };
  const calls = [], delayed = Promise.withResolvers();
  const { window, container, render } = await mountWorkspace(t, 'project-archive', {
    active: false, access: { create: false, download: true }, recovery: {},
  }, {
    'devkit:v1/remote': { async remoteRequest(_, action, payload) {
      calls.push(payload.jobIds);
      if (!payload.jobIds) return { jobs: [running, finished], roots: [], hosts: [], presets: [] };
      if (calls.length === 2) return delayed.promise;
      return { jobs: [{ ...finished, id: running.id, status: '成功' }] };
    } },
  });
  const scheduled = [];
  const original = window.setTimeout.bind(window);
  window.setTimeout = (work, ms, ...args) => {
    if (ms !== 1000) return original(work, ms, ...args);
    scheduled.push(work);
    return -1;
  };
  await render({ active: true });
  assert.deepEqual(calls, [undefined]);
  assert.equal(scheduled.length, 1);
  await act(async () => scheduled.shift()());
  assert.deepEqual(calls, [undefined, ['one']]);
  assert.equal(scheduled.length, 0, 'no new timer before the previous read settles');
  await act(async () => delayed.reject(Error('temporary outage')));
  assert.match(container.textContent, /temporary outage/);
  await act(async () => scheduled.shift()());
  assert.deepEqual(calls, [undefined, ['one'], ['one']]);
  assert.match(container.textContent, /成功/);
  assert.doesNotMatch(container.textContent, /temporary outage/);
});

test('whiteboard coalesces pointer input and never replays committed strokes during a drag', async t => {
  const brush = { tool: 'pen', color: '#333333', width: 4, points: [[10, 10], [90, 90]] };
  const board = { id: 'one', width: 2400, height: 2400, name: 'board', revision: 1,
    marks: Array.from({ length: 1000 }, (_, i) => ({ ...brush, id: String(i) })) };
  let selected;
  const { window, container, render } = await mountWorkspace(t, 'whiteboard', { edit: true }, {
    'devkit:v1/navigation': { useWorkspaceResource: () => selected },
    'devkit:v1/collaboration': {
      useLive: () => ({ value: board }),
      useCollabList: () => ({ value: [board] }),
    },
  });
  let strokes = 0;
  const noop = () => {};
  const context = { fillRect: noop, drawImage: noop, save: noop, restore: noop, beginPath: noop,
    moveTo: noop, lineTo: noop, fill: noop, arc: noop, stroke: () => { strokes++; } };
  window.HTMLCanvasElement.prototype.getContext = () => context;
  selected = 'one';
  await render();
  assert.equal(strokes, 1000);
  assert.equal(container.querySelectorAll('.collab-log').length, 0);
  const canvas = container.querySelector('canvas');
  canvas.setPointerCapture = noop;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 2400, height: 2400 });
  function pointer(type, x) {
    canvas.dispatchEvent(new window.PointerEvent(type, { bubbles: true, pointerId: 1, clientX: x, clientY: 10, button: 0 }));
  }
  await act(async () => pointer('pointerdown', 10));
  const before = strokes;
  await act(async () => {
    for (let x = 11; x < 100; x++) pointer('pointermove', x);
    await new Promise(resolve => requestAnimationFrame(resolve));
  });
  assert.equal(strokes - before, 1);
  await act(async () => pointer('pointercancel', 99));
  assert.equal(strokes, before + 1);
});
