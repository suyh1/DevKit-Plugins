import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { act, createElement } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

test('archive preview orders all paths by size, retries a failed exclusion, and blocks oversized execution', async t => {
  const root = { id: 'repo', path: '/repo', platform: 'linux', label: 'repo', mode: 'local' };
  const large = 17 * 1024 ** 3;
  let fail = true;
  const { container, window } = await mountWorkspace(t, 'project-archive', {
    access: { create: true, download: true }, seed: { path: root.path }, recovery: {},
  }, {
    'devkit:v1/forms': { Modal: ({ children, footer }) => createElement('section', {}, children, footer) },
    'devkit:v1/remote': { async remoteRequest(_module, action, payload) {
      if (action === 'get') return { roots: [root], hosts: [], presets: [], jobs: [] };
      if (action === 'browse') return ['cache'];
      assert.equal(action, 'preview');
      const excluded = payload.excludes.filter(e => e.scope === 'path');
      const omitted = excluded.length;
      if (omitted) {
        assert.deepEqual(excluded, [{ name: 'repo/cache', scope: 'path' }]);
        if (fail) throw Error('扫描失败，请重试');
      }
      const bytes = omitted ? 250 : large + 250;
      const items = [{ parent: -1, name: 'repo', directory: true, bytes },
        ...Array.from({ length: 250 }, (_, i) => ({ parent: 0, name: 'file-' + i, bytes: 1 }))];
      if (!omitted) items.push({ parent: 0, name: 'cache', directory: true, bytes: large },
        { parent: 251, name: 'backup.bin', bytes: large });
      return { items, names: [], entryCount: items.length, files: omitted ? 250 : 251, bytes, omitted,
        overLimit: !omitted, skipped: excluded.map(e => ({ name: e.name, reason: '排除规则' })) };
    } },
  });
  const find = selector => container.querySelector(selector);
  const click = name => act(async () => {
    const button = [...container.querySelectorAll('button')].find(b => b.textContent.trim() === name);
    assert.ok(button && !button.disabled, name);
    button.click();
  });
  await click('预览打包内容');
  assert.ok(find('footer:not(.ar-bottom) .ar-primary').disabled);
  assert.equal(find('.ar-path code').textContent, 'repo/cache');
  assert.equal(find('.ar-path strong').textContent, '17.00 GiB');
  assert.equal(container.querySelectorAll('.ar-path').length, 50);
  await click('大文件');
  assert.equal(find('.ar-path code').textContent, 'repo/cache/backup.bin');
  await act(async () => {
    const input = find('.ar-preview input');
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'file-249');
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  assert.equal(find('.ar-path code').textContent, 'repo/file-249');
  await click('大文件夹');
  await click('排除');
  assert.match(container.textContent, /扫描失败/);
  assert.ok(find('footer:not(.ar-bottom) .ar-primary').disabled);
  fail = false;
  await click('排除');
  assert.ok(!find('footer:not(.ar-bottom) .ar-primary').disabled);
  assert.match(find('.ar-stats').textContent, /250 B/);
  await click('已排除');
  await click('恢复');
  assert.ok(find('footer:not(.ar-bottom) .ar-primary').disabled);
});

test('archive settings work with only the original path input and no search plugin', async t => {
  const root = { id: 'repo', path: '/repo', platform: 'linux', label: 'repo', mode: 'local' };
  const state = { roots: [root], hosts: [], presets: [], jobs: [] };
  const { container, window, render } = await mountWorkspace(t, 'project-archive', {
    access: { create: true, download: true }, seed: { path: root.path }, recovery: {},
  }, {
    'devkit:v1/Confirmation': { useConfirmation: () => async () => true },
    'devkit:v1/forms': { Modal: ({ children, footer }) => createElement('section', {}, children, footer) },
    'devkit:v1/remote': { async remoteRequest(module, action, payload) {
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
    const button = [...container.querySelectorAll('button')].find(b => b.textContent.trim() === text);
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
  await click('编辑排除规则');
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
