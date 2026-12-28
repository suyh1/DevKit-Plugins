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
  assert.equal(find('.ar-side, .ar-preview, .ar-confirm, .ar-summary, .ar-directory-list'), null);
  assert.equal(find('.ar-steps button:nth-child(3)').disabled, true);
  await click('下一步：打包设置');
  assert.ok(find('.ar-side'));
  assert.equal(find('.ar-projects, .ar-preview, .ar-confirm'), null);
  await click('下一步：预览确认');
  assert.ok(find('.ar-confirm'));
  assert.equal(find('.ar-projects, .ar-side'), null);
  assert.ok(find('.ar-bottom .ar-primary').disabled);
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
  assert.ok(find('.ar-bottom .ar-primary').disabled);
  fail = false;
  await click('排除');
  assert.ok(!find('.ar-bottom .ar-primary').disabled);
  assert.match(find('.ar-stats').textContent, /250 B/);
  await click('已排除');
  await click('恢复');
  assert.ok(find('.ar-bottom .ar-primary').disabled);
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
  const settings = async () => {
    assert.ok(find('.ar-projects'));
    assert.equal(find('.ar-side'), null);
    await click('下一步：打包设置');
    return find('[aria-label="压缩等级"]');
  };
  const level = await settings();
  assert.equal(level.value, '6');
  assert.deepEqual([...level.options].map(o => o.value), ['0', '1', '3', '6', '9']);
  await act(async () => {
    level.value = '0';
    level.dispatchEvent(new window.Event('change', { bubbles: true }));
    const input = find('.ar-rule-title input[maxlength]');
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
  assert.equal(find('.ar-side'), null);
  await click('切换规则');
  assert.equal(find('.ar-preset [aria-label^="执行规则"]'), null);
  await act(async () => find('.ar-preset button').click());
  assert.equal((await settings()).value, '0');
  const spec = JSON.parse(await readFile(
    new URL('../plugins/project-archive/plugin.json', import.meta.url), 'utf8'));
  const commands = spec.desktop[0].commands;
  assert.equal(commands.length, 14);
  for (const [index, command] of commands.entries()) {
    await render({ seed: { text: command + ' "/repo"' } });
    assert.equal((await settings()).value, index >= 10 ? '6' : ['0','1','3','6','9'][index % 5], command);
  }
});

test('archive steps gate scans and runs, retain the draft across history, and retry failed scans', async t => {
  const root = { id: 'repo', path: '/repo', platform: 'win32', label: 'repo', mode: 'local' };
  const job = { id: 'old', rootId: root.id, created: 100, finished: 101, status: '完成', label: '昨天',
    files: 1, bytes: 12, products: [{ name: 'old.zip', size: 12 }] };
  const jobs = [job];
  let scans = 0, starts = 0;
  const { container, window, render } = await mountWorkspace(t, 'project-archive', {
    access: { create: true, download: true }, seed: { path: root.path }, recovery: {},
  }, {
    'devkit:v1/forms': { Modal: ({ children, footer }) => createElement('dialog', { open: true }, children, footer) },
    'devkit:v1/remote': { async remoteRequest(_module, action, payload) {
      if (action === 'get') {
        if (starts) throw Error('提交成功后暂时无法刷新');
        return structuredClone({ roots: [root], hosts: [], presets: [], jobs });
      }
      if (action === 'browse') return ['.hidden', ...Array.from({ length: 60 }, (_, i) => 'app-' + i)];
      if (action === 'preview') {
        assert.deepEqual(payload.projects, ['app-59']);
        assert.equal(payload.password, undefined);
        if (++scans === 1) throw Error('无法读取项目');
        return { names: ['app-59/index.ts'], files: scans === 2 ? 0 : 1, entryCount: 1, bytes: 12, omitted: 0, skipped: [] };
      }
      assert.equal(action, 'start');
      assert.deepEqual(payload.projects, ['app-59']);
      assert.equal(payload.password, 'test-password');
      starts++;
      jobs.unshift({ ...job, id: 'new', label: '今天' });
      return jobs[0];
    } },
  });
  const find = selector => container.querySelector(selector);
  const next = () => find('.ar-bottom .ar-primary');
  const step = n => assert.equal(find('.ar-steps [aria-current="step"]'), find('.ar-steps button:nth-child(' + n + ')'));
  const click = label => act(async () => {
    const button = [...container.querySelectorAll('button')].find(b => b.textContent.trim() === label);
    assert.ok(button && !button.disabled, label);
    button.click();
  });
  const input = (selector, value) => act(async () => {
    const el = find(selector);
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, value);
    el.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  step(1);
  assert.ok(find('.ar-steps button:nth-child(4)').disabled);
  await click('历史任务');
  step(4);
  assert.ok(find('.ar-steps button:nth-child(2)').disabled);
  assert.ok(find('.ar-steps button:nth-child(3)').disabled);
  await click('返回选择项目');
  await click('勾选直属子目录');
  assert.ok(next().disabled && find('.ar-steps button:nth-child(2)').disabled);
  await input('.ar-filter-row input', 'app');
  await click('下一页');
  await act(async () => find('[aria-label="app-59"]').click());
  await act(async () => find('.ar-steps button:nth-child(2)').click());
  step(2);
  await click('上一步：选择项目');
  assert.equal(find('.ar-filter-row input').value, 'app');
  assert.ok(find('[aria-label="app-59"]').checked);
  await click('下一步：打包设置');
  await click('分卷与加密');
  assert.equal(find('dialog .ar-primary'), null);
  await act(async () => find('.ar-options input[type=checkbox]').click());
  await input('.ar-options input[type=password]', 'short');
  await click('完成');
  assert.ok(next().disabled && find('.ar-steps button:nth-child(3)').disabled);
  assert.match(find('.ar-bottom').textContent, /密码/);
  await click('分卷与加密');
  await input('.ar-options input[type=password]', 'test-password');
  await click('完成');
  assert.equal(scans, 0);
  await act(async () => find('.ar-steps button:nth-child(3)').click());
  step(3);
  assert.match(container.textContent, /无法读取项目/);
  await click('重新扫描');
  assert.ok(next().disabled);
  assert.match(find('.ar-bottom').textContent, /没有可打包的文件/);
  await click('上一步：打包设置');
  assert.equal(starts, 0);
  await click('下一步：预览确认');
  assert.equal(scans, 3);
  assert.equal(find('dialog'), null);
  await click('历史任务');
  await click('返回预览确认');
  step(3);
  assert.equal(starts, 0);
  await click('开始打包');
  step(4);
  assert.equal(starts, 1);
  assert.match(find('.ar-result-controls').textContent, /今天/);
  assert.match(find('[role=alert]').textContent, /暂时无法刷新/);
  assert.equal(next(), null, 'A refresh failure must not show another submit button');
  await click('返回打包设置');
  assert.ok(next().disabled, 'The one-use password was cleared');
  await render({ access: { create: false, download: false } });
  assert.equal(find('.ar-steps, .ar-side, .ar-toolbar, .ar-product a'), null);
  assert.ok(find('.ar-results'));
});
