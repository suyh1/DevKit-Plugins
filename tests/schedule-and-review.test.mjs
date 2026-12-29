import test from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement as h } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

function controls(app) {
  const { container, window } = app;
  const find = (selector) => container.querySelector(selector);
  const button = (label) => [...container.querySelectorAll('button')].find((node) => node.textContent.trim().startsWith(label));
  const click = (label) =>
    act(async () => {
      const node = button(label);
      assert.ok(node && !node.disabled, label);
      node.click();
    });
  const type = (selector, value) =>
    act(async () => {
      const field = find(selector);
      assert.ok(field, selector);
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value);
      field.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  return { find, button, click, type };
}

test('scheduler distinguishes host time from local time, skips missing zone and never copies unsupported snippets', async (t) => {
  const calls = [],
    copied = [];
  const job = { id: 'task', name: '检查', timezone: '', schedule: '10 0 2 * * *', command: 'echo done', enabled: false };
  let hostTimezone = 'UTC';
  const app = await mountWorkspace(
    t,
    'cron-jobs',
    {},
    {
      'devkit:v1/clipboard': {
        copyText: async (text) => {
          copied.push(text);
        },
      },
      'devkit:v1/OpsEditor': {
        EditorInput: ({ label, action, name, value, onChange }) =>
          h('label', null, label, h('input', { name, value, onChange }), action),
        EditorAction: ({ children, run }) => h('button', { onClick: run }, children),
        EditorTextArea: () => null,
      },
      'devkit:v1/forms': { Modal: ({ children, footer }) => h('section', { role: 'dialog' }, children, footer) },
      'devkit:v1/operations': {
        async opsRequest(_, action, payload) {
          calls.push(action);
          if (action === 'get') return { jobs: [job], history: [], hostTimezone };
          if (action === 'preview')
            return { hostTimezone, effectiveTimezone: payload.timezone || hostTimezone, nextRuns: ['2026-11-01T02:00:00Z'] };
          if (action === 'snippet')
            return {
              linuxCron: '',
              systemdTimer: 'timer',
              systemdService: 'service',
              windowsSchtasks: '',
              unavailable: { linuxCron: '秒级触发，请改用 systemd', windowsSchtasks: '不支持秒级触发' },
            };
          throw Error(action);
        },
      },
    },
  );
  const { find, click, type, button } = controls(app);
  await click('新建定时任务');
  await click('预览触发');
  assert.match(find('.cron-preview').textContent, /跟随主机 · UTC/);
  const [left, right] = find('.cron-preview').querySelectorAll('time');
  assert.equal(left.dateTime, right.dateTime);
  assert.match(left.textContent, /02:00:00/);
  hostTimezone = '';
  await click('预览触发');
  assert.equal(find('.cron-preview').querySelectorAll('time').length, 1);
  assert.match(find('.cron-preview').textContent, /主机时区未知/);
  await type('[name=timezone]', 'Asia/Shanghai');
  assert.equal(find('.cron-preview'), null);
  await click('预览触发');
  assert.match(find('.cron-preview').textContent, /10:00:00/);
  assert.ok(calls.every((action) => ['get', 'preview'].includes(action)));
  await click('系统片段');
  assert.match(find('[role=dialog]').textContent, /秒级/);
  assert.equal(button('复制'), undefined);
  await click('systemd');
  await click('复制服务');
  await click('复制计时器');
  assert.deepEqual(copied, ['service', 'timer']);
  assert.match(find('[role=dialog]').textContent, /已复制/);
  await click('Windows');
  assert.doesNotMatch(find('[role=dialog]').textContent, /已复制/);
  assert.equal(button('复制'), undefined);
});

test('incident exports respect the chosen revision, preserve unsaved edits and recover from conflicts and partial saves', async (t) => {
  const stamp = (n) => '2026-06-01T10:0' + n + ':00.000Z';
  let snapshot = {
    id: 'case',
    title: '联调记录',
    host: {},
    rootCause: '初始根因',
    capturedAt: stamp(0),
    reviewedAt: stamp(0),
    severity: 'P2',
    timeline: [{ id: 'target', alignedAt: stamp(0), at: stamp(0), level: 'error', source: '服务', message: '探测超时' }],
    annotations: [],
    clockOffsets: {},
    sections: { services: [], ports: [], logSnippets: [] },
  };
  const calls = [],
    prompts = [],
    files = [];
  let choice = 'saved',
    failNote = false;
  const app = await mountWorkspace(
    t,
    'incident-blackbox',
    {
      workspaces: { knowledge: 'documents' },
      workspaceEntries: { 'suyh1/documents/workspaces/knowledge': { route: 'knowledge', provider: 'documents' } },
      workspaceGranted: () => true,
    },
    {
      'devkit:v1/files': {
        saveText: async (body, name) => {
          files.push({ body, name });
          return '已保存';
        },
      },
      'devkit:v1/Confirmation': {
        useConfirmation: () => async (options) => {
          prompts.push(options);
          if (choice === 'saved') options.alternative.choose();
          return choice !== 'cancel';
        },
      },
      'devkit:v1/forms': { Modal: ({ children, footer }) => h('section', { role: 'dialog' }, children, footer) },
      'devkit:v1/related': { RelatedLink: ({ page, id, children }) => h('button', { 'data-link': page + '/' + id }, children) },
      'devkit:v1/operations': {
        async opsRequest(_, action, payload) {
          if (!['get', 'detail'].includes(action)) {
            calls.push({ action, payload });
            if (payload.expectedReview !== snapshot.reviewedAt) throw Error('共享复盘版本已变化。');
          }
          if (action === 'update-meta') snapshot = { ...snapshot, rootCause: payload.rootCause, reviewedAt: stamp(2) };
          if (action === 'annotate') {
            if (failNote) throw Error('未保存批注');
            snapshot = { ...snapshot, reviewedAt: stamp(3), annotations: [...snapshot.annotations, { text: payload.text }] };
          }
          if (action.startsWith('export-')) return { text: JSON.stringify(snapshot), filename: '故障复盘-版本.md' };
          if (action === 'save-to-knowledge') return { folder: '复盘', title: snapshot.title, documentId: 'new-document' };
          return { items: [snapshot], snapshot: structuredClone(snapshot) };
        },
      },
    },
  );
  const { find, click, type } = controls(app);
  const cause = 'textarea[aria-label="初步根因"]',
    note = 'textarea[aria-label="事件批注"]';
  await click('编辑根因');
  await type(cause, '本地结论');
  await type(note, '本地批注');
  await click('导出复盘 MD');
  assert.match(prompts[0].title, /2 处/);
  assert.equal(files.length, 1);
  assert.equal(JSON.parse(files[0].body).rootCause, '初始根因');
  assert.equal(find(cause).value, '本地结论');
  assert.equal(find(note).value, '本地批注');
  await click('写入知识库');
  assert.ok(find('[data-link="knowledge/new-document"]'));
  assert.deepEqual(
    calls.map((call) => call.action),
    ['export-markdown', 'save-to-knowledge'],
  );
  choice = 'cancel';
  await click('导出离线包');
  assert.equal(calls.length, 2);
  choice = 'both';
  snapshot = { ...snapshot, rootCause: '他人修订', reviewedAt: stamp(1) };
  await click('导出离线包');
  assert.equal(calls.at(-1).payload.expectedReview, stamp(0));
  assert.equal(files.length, 1);
  assert.match(find('[role=dialog]').textContent, /他人修订.*本地结论.*本地批注/s);
  await click('已核对');
  assert.equal(snapshot.rootCause, '他人修订');
  assert.equal(find(cause).value, '本地结论');
  await type(cause, '合并他人修订与本地结论');
  failNote = true;
  await click('导出离线包');
  assert.equal(snapshot.rootCause, '合并他人修订与本地结论');
  assert.equal(find(note).value, '本地批注');
  assert.equal(files.length, 1);
  assert.equal(calls.at(-1).payload.at, stamp(0));
  failNote = false;
  await click('导出离线包');
  assert.match(prompts.at(-1).title, /1 处/);
  assert.deepEqual(
    calls.slice(-2).map(({ action, payload }) => [action, payload.expectedReview]),
    [
      ['annotate', stamp(2)],
      ['export-bundle', stamp(3)],
    ],
  );
  assert.equal(files.length, 2);
  assert.equal(JSON.parse(files[1].body).annotations.length, 1);
  assert.equal(find(note).value, '');
});

test('audit and pending deep links change the view, keep permission limits and perform reads only', async t => {
  const calls = [];
  let resource = 'audit';
  const app = await mountWorkspace(t, 'audit-release', { portal: true, canEdit: false }, {
    'devkit:v1/navigation': { useWorkspaceResource: () => resource },
    'devkit:v1/operations': { opsRequest: async (_, action) => {
      calls.push(action);
      return { releases: [], audit: [], reviewAccess: { review: true } };
    } },
  });
  await act(async () => new Promise(resolve => setTimeout(resolve, 15)));
  assert.equal(app.window.document.activeElement.getAttribute('aria-label'), '筛选审计日志');
  resource = 'pending';
  await app.render();
  assert.equal(controls(app).button('待审').getAttribute('aria-pressed'), 'true');
  assert.match(app.container.textContent, /复核需具名成员权限/);
  assert.deepEqual(calls, ['get']);
});

test('rename history requires choosing a directory and never starts undo on its own', async t => {
  const calls = [];
  const app = await mountWorkspace(t, 'rename-preview', {}, {
    'devkit:v1/navigation': { useWorkspaceResource: () => 'receipts' },
    'devkit:v1/operations': { isOpsDesktop: () => true, opsRequest: async (_, action) => {
      calls.push(action);
      return { root: '示例目录', grant: 'scope', rows: [], history: [] };
    } },
  });
  assert.match(app.container.textContent, /上次改名的原目录/);
  assert.deepEqual(calls, []);
  await controls(app).click('选择目录');
  assert.match(app.container.textContent, /没有可用回执/);
  assert.deepEqual(calls, ['choose']);
});
