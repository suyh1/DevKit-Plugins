import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { act, createElement } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

test('archive settings work with only the original path input and no search plugin', async t => {
  const root = { id: 'repo', path: '/repo', platform: 'linux', label: 'repo', mode: 'local' };
  const state = { roots: [root], hosts: [], presets: [], jobs: [] };
  const { container, window, render } = await mountWorkspace(t, 'project-archive', {
    access: { create: true, download: true }, seed: { path: root.path }, recovery: {},
  }, { legacy: {
    useConfirmation: () => async () => true,
    findArchiveFolder: (roots, path) => ({ root: roots.find(r => r.path === path), folder: [] }),
    Modal: ({ children, footer }) => createElement('section', {}, children, footer),
    async remoteRequest(module, action, payload) {
      assert.equal(module, 'project-archive');
      if (action === 'get') return structuredClone(state);
      if (action === 'browse') return ['.git', 'src'];
      if (action === 'create-preset') {
        const { name, presetDevice, ...rule } = payload;
        const preset = { id: 'saved', name, rule, editable: true };
        state.presets.push(preset);
        return preset;
      }
      assert.fail(action);
    },
  } });
  const find = selector => container.querySelector(selector);
  const click = text => act(async () => {
    const button = [...container.querySelectorAll('button')].find(b => b.textContent === text);
    assert.ok(button && !button.disabled, text);
    button.click();
  });
  const level = find('[aria-label="压缩等级"]');
  assert.equal(level.value, '6');
  assert.deepEqual([...level.options].map(o => o.value), ['0', '1', '3', '6', '9']);
  await act(async () => {
    level.value = '0';
    level.dispatchEvent(new window.Event('change', { bubbles: true }));
    const input = find('.ar-projects input[maxlength]');
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, '备份');
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await click('编辑');
  const names = () => [...container.querySelectorAll('.ar-exclude-list code')].map(el => el.textContent);
  assert.deepEqual(names(), ['node_modules', 'dist', '.vite', 'devkit-vite-cache']);
  for (const name of ['.git', 'target', 'build', '.gradle']) {
    await click(name);
    assert.equal(names().filter(item => item === name).length, 1);
    assert.ok(find('[aria-label="已添加 ' + name + '"]').disabled);
  }
  await act(async () => find('[aria-label="移除 .git"]').click());
  await click('完成');
  await click('保存规则');
  const { rule } = state.presets[0];
  assert.equal(rule.level, 0);
  assert.equal(rule.hidden, false);
  assert.ok(!rule.excludes.some(item => item.name === '.git'));
  assert.deepEqual(rule.excludes.slice(-3).map(item => item.name), ['target', 'build', '.gradle']);
  await click('新建规则');
  assert.equal(level.value, '6');
  await click('切换规则');
  await act(async () => find('.ar-preset button').click());
  assert.equal(level.value, '0');
  const spec = JSON.parse(await readFile(
    new URL('../plugins/project-archive/plugin.json', import.meta.url), 'utf8'));
  const commands = spec.desktop[0].commands;
  assert.equal(commands.length, 14);
  for (const [index, command] of commands.entries()) {
    await render({ seed: { text: command + ' "/repo"' } });
    assert.equal(level.value, index >= 10 ? '6' : ['0','1','3','6','9'][index % 5], command);
  }
});
