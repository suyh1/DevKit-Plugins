import assert from 'node:assert/strict';
import test from 'node:test';
import { act } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

async function fixture(t) {
  const date = '2026-01-01T12:00:00Z';
  const revision = { id: 'previous', at: date, count: 1, entries: [{ key: 'PORT', value: '8000' }] };
  const state = {
    operations: [],
    set: {
      id: 'demo', name: 'original', project: '', env: 'dev', version: 'first', updatedAt: date, revisions: [revision],
      entries: [{ key: 'PORT', value: '8001', secret: false, note: '' }],
    },
  };
  const props = {
    draftSession: {
      read: schema => state.slot?.schema === schema ? state.slot.data : undefined,
      publish(schema, value) {
        state.slot = value && { schema, ...value };
        return () => { if (state.slot) delete state.slot.save; };
      },
    },
  };
  const host = {
    'devkit:v1/Confirmation': { useConfirmation: () => async () => true },
    'devkit:v1/operations': { async opsRequest(module, action, input) {
      assert.equal(module, 'env-vault');
      state.operations.push([action, input]);
      if (action === 'revisions') return { version: state.set.version, revisions: state.set.revisions };
      if (action === 'upsert') state.set = { ...input, version: 'saved' };
      if (action === 'restore-revision') throw Error('主机配置已变更，请刷新。');
      return { sets: [structuredClone(state.set)] };
    } },
  };
  const view = await mountWorkspace(t, 'env-vault', props, host);
  const name = () => view.container.querySelector('input[placeholder="例如：核心后端服务"]');
  const button = text => [...view.container.querySelectorAll('button')].find(b => b.textContent.includes(text) || b.getAttribute('aria-label')===text);
  const click = text => act(async () => button(text).click());
  const write = (value, input = name()) => act(async () => {
    Object.getOwnPropertyDescriptor(view.window.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new view.window.Event('input', { bubbles: true }));
  });
  return { state, ...view, name, button, click, write };
}

test('a history action pins the selected revision and the version used to display it', async t => {
  const { state, click, container } = await fixture(t);
  await click('版本历史');
  assert.equal(container.querySelector('.vault-snapshot'), null);
  await click('1 项变量');
  state.set.version = 'second';
  await click('恢复此版本');
  assert.deepEqual(state.operations.at(-1), ['restore-revision', { id: 'demo', version: 'first', revisionId: 'previous' }]);
  assert.match(container.querySelector('[role=alert]').textContent, /刷新/);
});

test('trimmed keys must be unique before save, import or export', async t => {
  const { click, button, write, container } = await fixture(t);
  await click('添加变量');
  const key = container.querySelectorAll('input[placeholder="KEY_NAME"]')[1];
  await write(' PORT ', key);
  assert.match(container.querySelector('[role=alert]').textContent, /第 1 行与第 2 行/);
  for (const action of ['保存配置集', '粘贴 .env', '导出']) assert.equal(button(action).disabled, true);
  await write('OTHER', key);
  assert.equal(button('保存配置集').disabled, false);
});

test('activation, manual refresh and an external update preserve an existing draft until explicit reload', async t => {
  const { state, name, click, write, button, render } = await fixture(t);
  assert.equal(name(), null);
  await click('编辑信息');
  await write('unsaved');
  await render({ active: false });
  await render({ active: true });
  assert.equal(name().value, 'unsaved');
  state.set.name = 'remote';
  state.set.version = 'second';
  await click('刷新');
  assert.equal(name().value, 'unsaved');
  assert.equal(button('保存配置集').disabled, true);
  await render({ key: 'new-version' });
  assert.equal(name().value, 'unsaved');
  assert.equal(button('保存配置集').disabled, true);
  await click('放弃草稿并载入主机版本');
  await click('编辑信息');
  assert.equal(name().value, 'remote');
  assert.equal(state.slot, null);
});

test('new drafts stay separate from the first saved set and never appear after revocation', async t => {
  const { state, click, write, name, render, container, button } = await fixture(t);
  await click('新建配置集');
  await write('brand-new');
  await render({ active: false });
  await render({ active: true });
  await click('刷新');
  assert.equal(name().value, 'brand-new');
  assert.equal(state.slot.resource, 'new');
  await render({ canEdit: false });
  assert.equal(container.querySelector('.vault-identity strong').textContent,'original');
  assert.equal(name(),null);
  assert.equal(button('编辑信息'),undefined);
  assert.ok(container.querySelector('.vault-value input').readOnly);
  assert.equal(state.slot, null);
  await render({ canEdit: true });
  await click('编辑信息');
  assert.equal(name().value, 'original');
});

test('saving before replacement uses the current draft and releases it only after success', async t => {
  const { state, write, click } = await fixture(t);
  await click('编辑信息');
  await write('updated');
  await act(async () => assert.equal(await state.slot.save(), true));
  assert.equal(state.set.name, 'updated');
  assert.equal(state.slot, null);
});
