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
  const type = (selector, value, caret = value.length) =>
    act(async () => {
      const field = find(selector);
      assert.ok(field, selector);
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value);
      field.setSelectionRange(caret, caret);
      field.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  const select = (selector, value) =>
    act(async () => {
      const field = find(selector);
      field.value = value;
      field.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
  return { find, button, click, type, select };
}

test('TCP listener keeps a departed target unselected and confirms the exact broadcast roster on every send', async (t) => {
  const [a, b] = ['a', 'b'].map((id, index) => ({ id, address: '127.0.0.1:' + (9000 + index) }));
  let clients = [];
  const sent = [],
    prompts = [];
  const app = await mountWorkspace(
    t,
    'protocol-lab',
    {},
    {
      'devkit:v1/Confirmation': {
        useConfirmation: () => async (options) => {
          prompts.push(options);
          return prompts.length > 1;
        },
      },
      'devkit:v1/operations': {
        async opsRequest(_, action, input) {
          if (action === 'send') sent.push(input);
          const profile = {
            id: 'server',
            protocol: 'tcp-server',
            status: 'connected',
            name: '监听',
            host: '127.0.0.1',
            port: 9021,
            clients,
            peers: clients.length,
          };
          return { profiles: [profile], profile, specs: [], frames: [] };
        },
      },
    },
  );
  const { find, type, click, button, select } = controls(app);
  const target = '.protocol-recipients select';
  const editor = '.protocol-outbox textarea';
  assert.ok(find(target).disabled);
  clients = [a];
  await click('刷新');
  assert.equal(find(target).value, 'a');
  await type(editor, 'OK');
  clients = [a, b];
  await click('刷新');
  await click('发送帧');
  assert.deepEqual(sent[0].recipients, ['a']);
  clients = [b];
  await click('刷新');
  assert.equal(find(editor).value, 'OK');
  assert.equal(find(target).value, '');
  assert.ok(button('发送帧').disabled);
  assert.match(app.container.textContent, /草稿已保留/);
  clients = [a, b];
  await click('刷新');
  await select(target, 'all');
  await click('核对并发送');
  assert.equal(sent.length, 1);
  assert.match(prompts[0].detail, /127.0.0.1:9000.*127.0.0.1:9001/s);
  await click('核对并发送');
  assert.deepEqual(sent[1].recipients, ['a', 'b']);
  assert.equal(sent[1].all, true);
  assert.equal(find(target).value, '');
  await app.render({ canConnect: false });
  assert.equal(find(editor), null);
});

const editor = '.db-statement textarea';
const dbs = ['A', 'B'].map((id) => ({
  id,
  name: '连接' + id,
  filePath: id + '.db',
  engine: 'sqlite',
  readOnly: false,
  updatedAt: 'rev',
}));
const value = { columns: ['id'], rows: [['42']], elapsedMs: 2 };
const savedQueries = [{ id: 'saved', connectionId: 'A', title: '写入收藏', sql: 'UPDATE items SET n=2' }];

test('database drafts preserve cursor and title, isolate preview at both table boundaries and clear on revocation', async (t) => {
  const calls = [],
    prompts = [];
  const draftSession = {
    read(schema) {
      return this.slot?.schema === schema ? this.slot.data : undefined;
    },
    publish(schema, draft) {
      this.slot = draft && { schema, ...draft };
      return () => {};
    },
  };
  const app = await mountWorkspace(
    t,
    'db-workbench',
    { draftSession },
    {
      'devkit:v1/Confirmation': {
        useConfirmation: () => async (options) => {
          prompts.push(options);
          return prompts.length > 1;
        },
      },
      'devkit:v1/forms': {
        Modal: ({ children, close, closeLabel }) =>
          h('section', { role: 'dialog' }, h('button', { onClick: close }, closeLabel), children),
      },
      'devkit:v1/operations': {
        async opsRequest(_, action, input) {
          if (action === 'get') return { connections: dbs, savedQueries };
          if (action === 'schema') return { tables: Array.from({ length: 101 }, (_, i) => ({ name: 'table' + i })) };
          calls.push(input);
          return value;
        },
      },
    },
  );
  const { find, click, type, select } = controls(app);
  const title = '[placeholder^="收藏名称"]';
  const conn = '[aria-label="切换数据库连接"]';
  await click('SQL 查询台');
  await type(editor, 'SELECT incomplete', 5);
  await type(title, '草稿 A');
  await select(conn, 'B');
  assert.equal(find(editor).value, 'SELECT 1;');
  await type(editor, 'SELECT B');
  await select(conn, 'A');
  assert.equal(find(editor).value, 'SELECT incomplete');
  assert.equal(find(editor).selectionStart, 5);
  assert.equal(find(title).value, '草稿 A');
  await click('已收藏查询');
  await click('写入收藏');
  assert.equal(find(editor).value, 'SELECT incomplete');
  await click('写入收藏');
  assert.equal(find(editor).value, savedQueries[0].sql);
  await click('切回上份草稿');
  assert.equal(calls.length, 0);
  await click('表结构浏览');
  await click('读取表清单');
  await click('再显示 100 项');
  for (const index of [0, 100]) {
    const source = app.container.querySelectorAll('.db-primary tbody tr')[index].querySelector('button');
    await act(async () => source.click());
    assert.equal(calls.at(-1).sql, 'SELECT * FROM "table' + index + '" LIMIT 100;');
    assert.match(find('[role=dialog]').textContent, /42/);
    await click('关闭预览');
    await new Promise((resolve) => app.window.requestAnimationFrame(resolve));
    assert.ok(app.window.document.activeElement === source);
  }
  await click('SQL 查询台');
  assert.equal(find(editor).value, 'SELECT incomplete');
  assert.equal(find(title).value, '草稿 A');
  await app.render({ key: 'next' });
  assert.equal(find(editor).value, 'SELECT incomplete');
  await app.render({ canQuery: false });
  assert.equal(find(editor), null);
  assert.equal(draftSession.slot, null);
  await app.render({ canQuery: true });
  await click('SQL 查询台');
  assert.equal(find(editor).value, 'SELECT 1;');
  assert.equal(calls.length, 2);
});

test('slow reads export the executed version and every write path reconfirms SQL, permissions and duplicate shortcuts', async (t) => {
  const reads = Promise.withResolvers(),
    write = Promise.withResolvers();
  const calls = [],
    prompts = [],
    exports = [];
  let decision = false;
  const app = await mountWorkspace(
    t,
    'db-workbench',
    {},
    {
      'devkit:v1/Confirmation': {
        useConfirmation: () => async (options) => {
          prompts.push(options);
          return decision;
        },
      },
      'devkit:v1/files': {
        saveText: async (data, name) => {
          exports.push({ data, name });
          return '已保存';
        },
      },
      'devkit:v1/csv': { csv: (rows) => JSON.stringify(rows) },
      'devkit:v1/timestamp': { localFileTimestamp: (date) => (date instanceof Date ? '执行时间' : '导出时间') },
      'devkit:v1/operations': {
        async opsRequest(_, action, input) {
          if (action === 'get') return { connections: dbs, savedQueries };
          if (action === 'prepare-query')
            return input.sql.startsWith('SELECT')
              ? { readOnly: true }
              : { readOnly: false, operation: 'UPDATE', confirmation: 'checked' };
          calls.push(input);
          return input.confirmation ? write.promise : reads.promise;
        },
      },
    },
  );
  const { find, click, type, button } = controls(app);
  const shortcut = (meta = false) =>
    act(async () => {
      for (let i = 0; i < 2; i++)
        find(editor).dispatchEvent(
          new app.window.KeyboardEvent('keydown', {
            key: 'Enter',
            ctrlKey: !meta,
            metaKey: meta,
            bubbles: true,
          }),
        );
    });
  await click('SQL 查询台');
  await type(editor, 'SELECT id FROM items');
  await click('执行');
  assert.ok(button('取消只读查询'));
  await type(editor, 'UPDATE items SET n=1');
  await act(async () => reads.resolve(value));
  assert.equal(prompts.length, 0);
  assert.match(app.container.textContent, /编辑后未执行/);
  await click('导出上次结果');
  assert.equal(exports.length, 1);
  assert.match(exports[0].data, /42/);
  assert.match(exports[0].name, /连接A-查询结果-执行时间/);
  await click('执行');
  assert.equal(calls.length, 1);
  assert.match(prompts.at(-1).context, /连接A.*sqlite.*UPDATE/);
  const modal = Promise.withResolvers();
  decision = modal.promise;
  await shortcut();
  await type(editor, 'UPDATE items SET n=3');
  await act(async () => modal.resolve(true));
  assert.equal(calls.length, 1);
  const revoke = Promise.withResolvers();
  decision = revoke.promise;
  await shortcut(true);
  await app.render({ canWrite: false });
  await act(async () => revoke.resolve(true));
  assert.equal(calls.length, 1);
  await app.render({ canWrite: true });
  decision = true;
  await click('已收藏查询');
  await click('写入收藏');
  assert.equal(calls.length, 1);
  await shortcut();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].confirmation, 'checked');
  assert.equal(calls[1].sql, savedQueries[0].sql);
  assert.equal(button('取消只读查询'), undefined);
  assert.match(app.container.textContent, /等待主机返回/);
  await act(async () => write.resolve({ columns: ['影响行数'], rows: [['1']], elapsedMs: 10 }));
  assert.match(app.container.textContent, /执行回执/);
  await click('导出上次结果');
  assert.deepEqual(exports[0], exports[1]);
  assert.equal(calls.length, 2);
});

test('paused traffic exports explicit filtered IDs, checks latest-all separately and rejects stale or revoked clears', async (t) => {
  const config = { listenHost: '127.0.0.1', port: 9010, targetOrigin: 'http://127.0.0.1:9020', stripPrefix: '' };
  const proxy = { id: 'p', name: '订单代理', config, running: true, addresses: [], port: config.port };
  const row = (id) => ({
    id,
    method: 'GET',
    path: '/' + id,
    startedAt: new Date().toISOString(),
    durationMs: 1,
    status: 200,
    fault: '',
    traceIds: [],
    resBytes: 1,
    reqHeaders: {},
    resHeaders: {},
    reqBody: '',
    resBody: '',
  });
  let state = {
    ...proxy,
    proxyId: proxy.id,
    proxies: [proxy],
    captures: [row('a'), row('b')],
    markedCaptures: [row('a')],
    captureVersion: 'initial',
    rules: [],
  };
  const operations = [],
    prompts = [],
    files = [];
  let decision = true;
  const app = await mountWorkspace(
    t,
    'traffic-proxy',
    {},
    {
      'devkit:v1/Confirmation': {
        useConfirmation: () => async (options) => {
          prompts.push(options);
          return decision;
        },
      },
      'devkit:v1/timestamp': { localFileTimestamp: () => 'local' },
      'devkit:v1/files': {
        saveText: async (data, name) => {
          files.push(name);
          return '已保存';
        },
      },
      'devkit:v1/operations': {
        async opsRequest(_, action, payload) {
          if (action === 'get') return state;
          if (action === 'capture-detail') return row(payload.id);
          operations.push({ action, payload });
          if (action === 'export-har') return { count: payload.ids?.length ?? state.captures.length, text: 'file' };
          return { ...state, captures: [], captureVersion: 'cleared' };
        },
      },
    },
  );
  const { click, type, button } = controls(app);
  const search = '[aria-label="筛选请求"]';
  await click('暂停自动刷新');
  assert.match(app.container.textContent, /采集仍在继续/);
  await type(search, '/missing');
  assert.ok(button('另存已筛选 0 条').disabled);
  await type(search, '/a');
  state = { ...state, captures: [row('c'), ...state.captures], captureVersion: 'new' };
  await click('另存已筛选 1 条');
  assert.deepEqual(operations[0].payload.ids, ['a']);
  assert.match(files[0], /已筛选/);
  await click('导出最新全部');
  assert.match(prompts[0].title, /3 条/);
  assert.equal(operations[1].payload.captureVersion, 'new');
  await click('清空实时');
  assert.equal(operations.length, 2);
  assert.match(app.container.textContent, /未清空/);
  decision = false;
  await click('清空实时');
  assert.equal(prompts[1].context, '订单代理');
  assert.match(prompts[1].detail, /筛选显示 1 条.*保留标记列表 1 条/s);
  assert.equal(operations.length, 2);
  const pending = Promise.withResolvers();
  decision = pending.promise;
  await click('清空实时');
  await app.render({ canControl: false });
  await act(async () => pending.resolve(true));
  assert.equal(operations.length, 2);
  await app.render({ canControl: true });
  decision = true;
  await click('清空实时');
  assert.equal(operations[2].payload.captureVersion, 'new');
  assert.match(app.container.textContent, /已清空 3 条实时记录，保留标记 1 条/);
});
