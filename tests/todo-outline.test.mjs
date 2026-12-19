import test from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

test('packaged Todo outline mounts a window and can scroll to the final task', async t => {
  const body = Array.from({ length: 3000 }, (_, index) => '☐ 编号-' + index).join('\n');
  const documents = [{ id: 'one', name: '检查', body, revision: 1 }];
  const { container, window } = await mountWorkspace(t, 'project-todos', { canEdit: false }, {
    'devkit:v1/operations': { opsRequest: async () => ({ documents }) },
  });
  const toggle = [...container.querySelectorAll('button')].find(b => b.textContent === '大纲');
  assert.ok(toggle);
  await act(async () => toggle.click());
  const viewport = container.querySelector('.td-outline-scroll');
  assert.ok(viewport);
  assert.ok(viewport.querySelectorAll('li').length <= 96);
  assert.match(viewport.textContent, /编号-0/);
  assert.doesNotMatch(viewport.textContent, /编号-2999/);
  await act(async () => {
    viewport.scrollTop = 3000 * 44;
    viewport.dispatchEvent(new window.Event('scroll'));
  });
  assert.match(viewport.textContent, /编号-2999/);
  assert.ok(viewport.querySelectorAll('li').length <= 96);
  const search = container.querySelector('input[aria-label="筛选大纲"]');
  const input = text => act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(search, text);
    search.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await input('编号-1');
  await input('编号-2999');
  await act(async () => new Promise(resolve => setTimeout(resolve, 100)));
  assert.equal(container.querySelectorAll('.td-outline-scroll li').length, 1);
  assert.match(container.querySelector('.td-outline-scroll').textContent, /编号-2999/);
  await input('');
  assert.match(container.querySelector('.td-outline-scroll').textContent, /编号-0/);
});
