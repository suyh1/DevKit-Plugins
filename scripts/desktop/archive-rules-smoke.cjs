const { hostRequire } = require('./harness.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { dialog } = require('electron');

module.exports = async function archiveRules(window, installation, wait) {
  const js = code => window.webContents.executeJavaScript(code, true);
  const { openWorkspace } = hostRequire('./navigation-helpers.cjs')(window);
  const source = path.join(installation, 'example-project'), output = path.join(installation, 'archives');
  const second = path.join(installation, 'second-project');
  await fs.mkdir(path.join(source, 'first-child'), { recursive: true });
  const project = path.join(second, 'team', 'frontend');
  await fs.mkdir(path.join(project, '.config'), { recursive: true });
  await fs.mkdir(path.join(second, 'outside-project'));
  await fs.writeFile(path.join(project, '.config', 'settings.json'), '{}');
  await fs.mkdir(path.join(project, 'assets'));
  await fs.writeFile(path.join(project, 'assets', 'bundle.bin'), Buffer.alloc(3072));
  await fs.mkdir(output);
  const original = dialog.showOpenDialog, size = window.getSize(), minimum = window.getMinimumSize();
  const click = async text => {
    const selector = `[...(document.querySelector('.project-archive dialog[open]') || document.querySelector('.project-archive')).querySelectorAll('button')].find(b => b.checkVisibility() && !b.disabled && b.textContent.trim() === ${JSON.stringify(text)})`;
    await wait('!!' + selector);
    await js(`{ const button = ${selector}; button.focus(); button.click(); }`);
  };
  async function checkStep(number) {
    const stages = ['.ar-projects', '.ar-side', '.ar-preview', '.ar-results'];
    await wait(`document.querySelector('${stages[number - 1]}')?.checkVisibility()`);
    const details = await js(`(() => {
      const archive = document.querySelector('.project-archive');
      const steps = [...archive.querySelectorAll('.ar-steps button')];
      const next = archive.querySelector('.ar-bottom .ar-primary');
      return {
        active: steps.flatMap((button, i) => button.matches('[aria-current=step]') ? [i + 1] : []),
        mounted: ${JSON.stringify(stages)}.filter(selector => archive.querySelector(selector)),
        primary: next?.textContent.trim(),
        primaryVisible: !next || (() => {
          const r = next.getBoundingClientRect();
          return r.top >= 0 && r.bottom <= innerHeight &&
            next.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        })(),
        overflow: [...archive.querySelectorAll('.ar-toolbar, .ar-steps, .ar-card, .ar-path-controls, .ar-bottom')]
          .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className),
      };
    })()`);
    assert.deepEqual(details.active, [number]);
    assert.deepEqual(details.mounted, [stages[number - 1]]);
    assert.equal(details.primary, ['下一步：打包设置', '下一步：预览确认', '开始打包'][number - 1]);
    assert.deepEqual(details.overflow, [], 'Archive layout at step ' + number);
    assert.ok(details.primaryVisible, 'Archive primary action at step ' + number);
    assert.ok(await js("!document.querySelector('.project-archive dialog[open]')"));
    if (number === 1) {
      assert.ok(await js(`!document.querySelector('.project-archive :is(.ar-summary, .ar-confirm, [aria-label^=浏览成品保存目录])') &&
        [...document.querySelectorAll('.ar-steps button')].slice(2).every(b => b.disabled)`));
    }
  }
  async function resize(width) {
    for (let attempt=0; attempt<4; attempt++) {
      window.setContentSize(width, 780);
      await new Promise(resolve => setTimeout(resolve, 200));
      if (Math.abs(await js('innerWidth') - width) <= 1) return;
    }
    throw Error('Archive viewport: expected ' + width + ', got ' + await js('innerWidth'));
  }
  const inspector = window.webContents.debugger;
  const attachInspector = !inspector.isAttached();
  async function wheel(selector, deltaY) {
    const point = await js(`(() => {
      const target = document.querySelector(${JSON.stringify(selector)});
      const rect = target.getBoundingClientRect();
      // A short screen may leave the list's full-box midpoint behind the workspace tabs.
      const viewport = target.closest('dialog[open], #panel-project-archive').getBoundingClientRect();
      const top = Math.max(0, rect.top, viewport.top);
      const bottom = Math.min(innerHeight, rect.bottom, viewport.bottom);
      if (bottom <= top) throw Error('滚动区域不可见 ' + ${JSON.stringify(selector)});
      const x = Math.round(rect.left + rect.width / 2), y = Math.round((top + bottom) / 2);
      if (!target.contains(document.elementFromPoint(x, y))) throw Error('无法滚动 ' + ${JSON.stringify(selector)});
      return {x, y};
    })()`);
    await inspector.sendCommand('Input.dispatchMouseEvent', { type: 'mouseWheel', ...point, deltaX: 0, deltaY });
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  const setName = async name => {
    await js(`{
      const input = document.querySelector('.ar-rule-title input[maxlength]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(name)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }`);
  };
  const getState = () => js("window.devkitOps.request('project-archive','get', {}).then(r => r.data)");
  const row = key => `[...document.querySelectorAll('.ar-picker-list button')].find(b => b.dataset.key === ${JSON.stringify(key)})`;
  const openFolder = async key => {
    await wait('!!' + row(key));
    await js(row(key) + '.click()');
  };
  async function confirmation(text, choice) {
    const modal = 'dialog.confirm-dialog[open]';
    await wait(`document.querySelector('${modal} .confirm-detail')?.textContent.includes(${JSON.stringify(text)}) && document.activeElement?.matches('.confirm-cancel')`);
    if (choice === 'escape') await js("document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
    else await js(`document.querySelector('${modal} .${choice}').click()`);
    await wait(`!document.querySelector('${modal}')`);
  }
  await js('window.archiveSmokeConfirm = window.confirm; window.confirm = () => { throw Error("Unexpected native confirmation"); }; void 0');
  try {
    if (attachInspector) inspector.attach();
    await openWorkspace('代码项目打包');
    await wait("!!document.querySelector('.project-archive .ar-rule-title input[maxlength]')");
    await setName('未保存的规则');
    await wait("document.querySelector('.ar-rule-title input[maxlength]')?.value === '未保存的规则'");
    // Reopening this tab starts a fresh read even if the editor is already visible.
    // Keep the host's active-task guard and retry only its explicit busy response.
    const deadline = Date.now() + 5000;
    for (;;) {
      try {
        await js('window.devkitPlugins.request("disable", "project-archive")');
        break;
      } catch (error) {
        if (error?.message !== '插件正在处理任务，完成后可重试。' || Date.now() >= deadline) throw error;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }
    await wait('!document.querySelector("#tab-project-archive, #panel-project-archive")');
    await js('window.devkitPlugins.request("enable", "project-archive")');
    await openWorkspace('代码项目打包');
    await wait("document.querySelector('.ar-rule-title input[maxlength]')?.value === '未保存的规则'");
    await setName('');
    window.setMinimumSize(360, 580);
    for (const width of [1340, 390]) {
      await resize(width);
      for (const pathToGrant of [source, second]) {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [pathToGrant] });
        await click('添加授权');
        await wait("!!document.querySelector('dialog[open] .ar-create-form')");
        assert.equal(await js("document.querySelectorAll('.ar-create-form .ar-path-controls').length"), 1);
        assert.ok(await js("!document.querySelector('.ar-create-form textarea')"));
        await js("document.querySelector('.ar-create-form .ar-path-controls button').click()");
        await wait(`document.querySelector('.ar-create-form .ar-path-controls input').value === ${JSON.stringify(pathToGrant)}`);
        await click('确认授权');
        await wait("!document.querySelector('.ar-create-form')");
      }
      const granted = await getState();
      assert.equal(granted.roots.length, 2);
      assert.equal(granted.presets.length, 0);
      await click('新建规则');
      await wait("document.activeElement === document.querySelector('.ar-rule-title input[maxlength]')");
      await checkStep(1);
      assert.ok(await js("document.querySelector('.ar-bottom .ar-primary').disabled"));
      assert.equal(await js("document.querySelector('.ar-project-path').textContent"), '请选择此规则的项目文件夹');
      await setName('源码交付');
      await click('选择目录');
      await openFolder(granted.roots[0].id);
      await click('选择此文件夹');
      await wait("document.querySelector('.ar-bottom .ar-primary:enabled') !== null");
      await checkStep(1);
      await click('下一步：打包设置');
      await checkStep(2);
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [output] });
      await js("document.querySelector('.ar-side [aria-label^=浏览成品保存目录]').click()");
      await wait(`document.querySelector('.ar-side .ar-path-controls input').value === ${JSON.stringify(output)}`);
      await click('保存规则');
      await wait("document.querySelector('.ar-rule-title small')?.textContent === '已保存'");
      const first = (await getState()).presets[0];
      await click('上一步：选择项目');
      await checkStep(1);
      await setName('改名并换路径');
      await click('选择目录');
      await openFolder(granted.roots[1].id);
      await openFolder('team');
      await openFolder('frontend');
      await click('上一级');
      await wait(row('frontend') + ' === document.activeElement');
      await click('取消');
      assert.equal(await js("document.querySelector('.ar-project-path').textContent"), source);
      await click('选择目录');
      await openFolder(granted.roots[1].id);
      await openFolder('team');
      await openFolder('frontend');
      await click('选择此文件夹');
      assert.equal(await js("document.querySelector('.ar-project-path').textContent"), project);
      assert.ok(await js("!document.querySelector('.ar-directory-list')"));
      await click('勾选直属子目录');
      await wait("document.querySelector('.ar-directory-list')?.innerText.includes('.config')");
      assert.ok(await js("!document.querySelector('.ar-directory-list').innerText.includes('first-child')"));
      await click('整个项目文件夹');
      await click('下一步：打包设置');
      await checkStep(2);
      assert.equal(await js("document.querySelector('.ar-side .ar-path-controls input').value"), output);
      const format = await js(`(() => {
        const select = document.querySelector('.ar-side select');
        select.value = select.value === 'zip' ? 'tar.gz' : 'zip';
        select.dispatchEvent(new Event('change', { bubbles: true }));
        return select.value;
      })()`);
      assert.ok(await js(`['保存规则', '删除规则'].every(label =>
        [...document.querySelectorAll('.ar-toolbar button')].some(b =>
          b.textContent.trim() === label && b.checkVisibility() && !b.disabled))`));
      await click('保存规则');
      await wait("document.querySelector('.ar-rule-title small')?.textContent === '已保存'");
      const [edited] = (await getState()).presets;
      assert.equal((await getState()).presets.length, 1);
      assert.equal(edited.id, first.id);
      assert.equal(edited.rule.rootId, granted.roots[1].id);
      assert.equal(edited.name, '改名并换路径');
      assert.equal(edited.rule.hidden, false);
      assert.equal(edited.rule.outputPath, output);
      assert.equal(edited.rule.format, format);
      assert.deepEqual(edited.rule.folder, ['team', 'frontend']);
      await click('新建规则');
      assert.equal(await js("document.querySelector('.ar-project-path').textContent"), '请选择此规则的项目文件夹');
      assert.ok(await js("!document.querySelector('.ar-dir') && !document.querySelector('.ar-projects .ar-path-controls input')"));
      await setName('另一项目');
      await click('选择目录');
      await openFolder(granted.roots[0].id);
      await click('选择此文件夹');
      await click('勾选直属子目录');
      await wait("!!document.querySelector('.ar-dir input')");
      assert.ok(await js("document.querySelector('.ar-bottom .ar-primary').disabled && document.querySelectorAll('.ar-steps button')[1].disabled"));
      await js("document.querySelector('.ar-dir input').click()");
      await click('保存规则');
      await wait("document.querySelector('.ar-rule-title small')?.textContent === '已保存'");
      const twins = (await getState()).presets;
      assert.deepEqual(twins[0], edited);
      const independent = twins[1];
      assert.equal(independent.rule.rootId, granted.roots[0].id);
      assert.deepEqual(independent.rule.projects, ['first-child']);
      assert.equal(independent.rule.outputPath, '');
      await click('切换规则');
      await js("document.querySelector('.ar-preset button').click()");
      await wait(`document.querySelector('.ar-project-path').textContent === ${JSON.stringify(project)}`);
      const beforePreview = (await getState()).jobs.length;
      await checkStep(1);
      await click('下一步：打包设置');
      await checkStep(2);
      assert.equal(await js("document.querySelector('.ar-side select').value"), format);
      await click('下一步：预览确认');
      await wait("document.querySelector('.ar-file-list')?.innerText.includes('frontend/.config/settings.json')");
      await checkStep(3);
      assert.ok(await js("!document.querySelector('.ar-file-list').innerText.includes('outside-project')"));
      assert.ok(await js(`document.querySelector('.ar-confirm')?.innerText.includes(${JSON.stringify(output)})`));
      await click('大文件夹');
      await wait("document.querySelectorAll('.ar-file-list .ar-path').length === 2");
      assert.deepEqual(await js("[...document.querySelectorAll('.ar-file-list strong')].map(el => el.textContent)"), ['3.0 KiB', '2 B']);
      for (const name of ['frontend/assets', 'frontend/.config']) {
        const button = `document.querySelector('.ar-file-list [data-path="${name}"]')`;
        await js(`${button}.focus(); ${button}.click()`);
        await wait("document.querySelectorAll('.ar-file-list .ar-path').length === 1 && document.activeElement === document.querySelector('.ar-file-list')");
        await click('返回');
        await wait(button + ' === document.activeElement');
      }
      await js(`document.querySelector('[aria-label="排除 frontend/assets"]').click()`);
      await wait("document.querySelector('.ar-preview .ar-stats')?.innerText.includes('2 B')");
      await click('已排除');
      await wait(`!!document.querySelector('[aria-label="恢复 frontend/assets"]')`);
      await click('恢复');
      await wait("document.querySelector('.ar-preview .ar-stats')?.innerText.includes('3.0 KiB')");
      await click('上一步：打包设置');
      await checkStep(2);
      assert.equal(await js("document.querySelector('.ar-side .ar-path-controls input').value"), output);
      assert.equal((await getState()).jobs.length, beforePreview, 'Cancelling preview cannot start an archive job');
      await click('下一步：预览确认');
      await wait("document.querySelector('.ar-file-list')?.innerText.includes('frontend/.config/settings.json')");
      await click('开始打包');
      await wait("!!document.querySelector('.ar-results .ar-product button')");
      await checkStep(4);
      assert.equal((await getState()).jobs[0].label, edited.name);
      await wait("document.querySelector('.ar-results .ar-summary')?.textContent.includes('整个项目文件夹')");
      await click('返回来源');
      await checkStep(1);
      await click('历史任务');
      await checkStep(4);
      assert.ok(await js("!document.querySelector('.ar-steps button[data-complete=true]')"));
      await click('返回选择项目');
      await checkStep(1);
      await click('切换规则');
      const trash = `document.querySelector('.ar-presets [aria-label^="删除规则"]')`;
      await js(`{ const b = ${trash}; b.focus(); b.click(); }`);
      await confirmation(edited.name, 'escape');
      await wait(trash + ' === document.activeElement');
      await click('关闭');
      await click('删除规则');
      await confirmation(edited.name, 'confirm-cancel');
      assert.equal((await getState()).presets.length, 2);
      await click('删除规则');
      await confirmation(edited.name, 'confirm-discard');
      await wait("document.querySelector('.ar-rule-title input[maxlength]').value === ''");
      assert.deepEqual((await getState()).presets, [independent]);
      assert.equal((await getState()).roots.length, 2);
      await js("document.querySelector('.ar-grants details').open = true");
      for (const root of granted.roots) {
        const revoke = `document.querySelector('.ar-grants button[aria-label=' + CSS.escape(${JSON.stringify('撤销授权 ' + root.label)}) + ']')`;
        await js(`{ const b = ${revoke}; b.focus(); b.click(); }`);
        await confirmation(root.path, 'escape');
        await wait(revoke + ' === document.activeElement');
        assert.ok((await getState()).roots.some(r => r.id === root.id));
        await js(revoke + '.click()');
        await confirmation(root.path, 'confirm-discard');
        await wait(`!document.querySelector('.ar-grants button[aria-label=' + CSS.escape(${JSON.stringify('撤销授权 ')} + ${JSON.stringify(root.label)}) + ']')`);
      }
      assert.equal((await getState()).roots.length, 0);
    }
    const roots = Array.from({ length: 100 }, (_, i) => ({
      id: 'source-' + i, label: '项目来源 ' + i, host: '共享主机', mode: 'local', platform: process.platform,
    }));
    const presets = Array.from({ length: 1000 }, (_, i) => ({
      id: 'rule-' + i, name: '交付规则 ' + i, editable: true, rule: {
        rootId: roots[i % roots.length].id, mode: 'current', format: 'zip', excludes: [], folder: [], projects: [],
      },
    }));
    const dirs = Array.from({ length: 5000 }, (_, i) => '目录 ' + i);
    window.webContents.ipc.handle('devkit:ops', (_event, module, action) => {
      if (module === 'project-todos' && action === 'get') return { data: { documents: [] } };
      assert.equal(module, 'project-archive');
      if (action === 'browse') return { data: dirs };
      if (action === 'preview') {
        const items = [{ parent: -1, name: '项目', directory: true, bytes: 99999 }];
        for (let i = 1; i < 100000; i++) items.push({ parent: 0, name: '很长的名称'.repeat(12) + i, bytes: 1 });
        return { data: { items, entryCount: items.length, names: [], files: 99999, bytes: 99999, omitted: 0, skipped: [] } };
      }
      assert.equal(action, 'get');
      return { data: { roots, presets, jobs: [], hosts: [] } };
    });
    window.setContentSize(1340, 780);
    await openWorkspace('待办清单');
    await openWorkspace('代码项目打包');
    for (const width of [1340, 820, 390]) {
      await resize(width);
      for (const index of [0, 999]) {
        await click('切换规则');
        await wait("document.querySelectorAll('.ar-preset').length === 1000");
        assert.ok(await js(`(() => {
          const list = document.querySelector('.ar-presets');
          const button = list.children[${index}].querySelector('button');
          button.focus(); button.scrollIntoView({block: 'nearest'});
          const r = button.getBoundingClientRect(), footer = document.querySelector('.ar-modal footer').getBoundingClientRect();
          return list.scrollHeight > list.clientHeight && r.top >= 0 && r.bottom <= footer.top + 1 &&
            footer.bottom <= innerHeight && document.activeElement === button;
        })()`));
        await js(`document.querySelectorAll('.ar-preset')[${index}].querySelector('button').click()`);
        await wait(`document.querySelector('.ar-rule-title input[maxlength]').value === '交付规则 ${index}'`);
        assert.equal(await js("document.querySelector('.ar-project-path').textContent"), roots[index % roots.length].label);
      }
      await click('勾选直属子目录');
      await wait("document.querySelectorAll('.ar-dir').length === 50");
      await checkStep(1);
      await click('整个项目文件夹');
      await click('下一步：打包设置');
      await checkStep(2);
      await click('下一步：预览确认');
      await wait("document.querySelectorAll('.ar-file-list .ar-path').length === 50");
      await checkStep(3);
      assert.equal(await js("document.querySelector('.ar-preview .ar-pager small').textContent"), '1 / 2000');
      await click('下一页');
      await wait("document.querySelector('.ar-preview .ar-pager small').textContent === '2 / 2000'");
      for (const index of [0, 49]) {
        assert.ok(await js(`(() => {
          const archive = document.querySelector('.project-archive');
          const row = archive.querySelectorAll('.ar-file-list .ar-path')[${index}];
          const button = row.querySelector('button');
          button.focus(); button.scrollIntoView({block:'nearest'});
          const rect = button.getBoundingClientRect(), footer = archive.querySelector('.ar-bottom').getBoundingClientRect();
          return document.activeElement === button && row.querySelector('strong').getBoundingClientRect().right <= rect.left &&
            rect.top >= 0 && rect.bottom <= footer.top + 1 && footer.bottom <= innerHeight + 1 &&
            button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)) &&
            [...archive.querySelectorAll('.ar-preview, .ar-file-list, .ar-path, .ar-stats, .segmented-control')]
              .every(el => el.scrollWidth <= el.clientWidth + 1);
        })()`), 'Archive preview controls at ' + width + ' px, row ' + index);
      }
      await click('上一步：打包设置');
      await click('上一步：选择项目');
      await click('勾选直属子目录');
      await wait("document.querySelectorAll('.ar-dir').length === 50");
      const page = "document.querySelector('#panel-project-archive')";
      const directory = "document.querySelector('.ar-directory-list')";
      await js(page + '.scrollTop = 0');
      await wheel('.ar-rule-title input[maxlength]', 2000);
      await wait(page + '.scrollTop >= ' + page + '.scrollHeight - ' + page + '.clientHeight - 2');
      await wheel('.ar-directory-list', 650);
      await wait(directory + '.scrollTop > 0');
      await wheel('.ar-directory-list', -2400);
      await wait(directory + '.scrollTop === 0');
      await wheel('.ar-directory-list', -1800);
      await wait(page + '.scrollTop === 0');
      await click('整个项目文件夹');
      await click('选择目录');
      await wait("document.querySelectorAll('.ar-picker-list button').length === 50");
      await click('下一页');
      await openFolder('source-99');
      await wait("document.querySelector('.ar-source-picker .ar-pager small')?.textContent === '1 / 100'");
      assert.ok(await js(`(() => {
        const picker = document.querySelector('.ar-source-picker');
        const list = picker.querySelector('.ar-picker-list');
        const footer = picker.querySelector('footer').getBoundingClientRect();
        return !picker.querySelector('select') && list.scrollHeight > list.clientHeight &&
          list.getBoundingClientRect().bottom <= footer.top && footer.bottom <= innerHeight + 1;
      })()`));
      await wheel('.ar-picker-list', 700);
      await wait("document.querySelector('.ar-picker-list').scrollTop > 0");
      await click('上一级');
      await wait(row('source-99') + ' === document.activeElement');
      await click('取消');
      await setName('未保存的交付规则');
      await click('新建规则');
      await confirmation('当前规则还有未保存的内容', 'confirm-cancel');
      await wait("document.querySelector('.ar-rule-title input[maxlength]').value === '未保存的交付规则'");
      await click('切换规则');
      await wait("document.querySelectorAll('.ar-preset').length === 1000");
      await js("document.querySelector('.ar-preset button').click()");
      await confirmation('当前规则还有未保存的内容', 'confirm-discard');
      await wait("document.querySelector('.ar-rule-title input[maxlength]').value === '交付规则 0'");
    }
    console.log('Verified four archive steps, folder grants, rule editing, execution results and large lists at 1340, 820 and 390 px.');
  } finally {
    if (attachInspector && inspector.isAttached()) inspector.detach();
    window.webContents.ipc.removeHandler('devkit:ops');
    await js('window.confirm = window.archiveSmokeConfirm; delete window.archiveSmokeConfirm');
    dialog.showOpenDialog = original;
    window.setMinimumSize(...minimum);
    window.setSize(...size);
  }
};
