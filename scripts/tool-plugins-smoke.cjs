const assert = require('node:assert/strict');

module.exports = async function toolPlugins(window, tools, install, waitFor, {navigation,audit,saveCase}) {
  const js = async code => {
    const error = new Error('Failed plugin UI action: ' + code.slice(0, 150));
    try { return await window.webContents.executeJavaScript(code, true); }
    catch (cause) { error.cause = cause; throw error; }
  };
  const {openTool,catalog,libraryIds} = navigation(window);
  const pane = '.task-pane:not([hidden])';
  const find = selector => 'document.querySelector(' + JSON.stringify(pane + ' ' + selector) + ')';
  const sample = () => require('./desktop/select-example.cjs')(window);
  const change = (action, id) => js('window.devkitPlugins.request(' + JSON.stringify(action) + ',' + JSON.stringify(id) + ')');
  const currentTab = () => js('document.querySelector(".task-tab.selected [role=tab]").id');
  const tab = id => 'document.getElementById(' + JSON.stringify(id) + ')';
  async function checkEntries(ids, visible) {
    const directory = await libraryIds();
    for (const id of ids) assert.equal(directory.includes(id), visible, 'Library entry ' + id);
    const entries = await catalog(true);
    for (const id of ids) assert.equal(entries.some(entry => entry.id === id), visible, 'Sidebar entry ' + id);
    assert.ok(entries.some(entry => entry.id === 'json'));
    return entries;
  }
  async function checkHidden(plugin, taskId) {
    await waitFor(tab(taskId) + '?.closest(".task-tab")?.dataset.status === "paused" && !!' + find('.paused-task-status'));
    assert.ok(!await js('!!' + find(':is(.input-card,.file-run-actions)')));
    assert.ok(await js(find('.paused-draft footer') + '.textContent.includes("只读")'));
    await checkEntries(plugin.tools, false);
    if (plugin.id === 'code-format') {
      assert.equal(await js('[...document.querySelectorAll(".smart-open .smart-suggestion")].some(b => b.textContent.includes("前端代码格式化"))'), false);
      await js('document.querySelector(".top-search").click()');
      await waitFor('!!document.querySelector(".command-dialog[open]")');
      await js(`{
        const input = document.querySelector('.command-search input');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'前端代码格式化');
        input.dispatchEvent(new Event('input',{bubbles:true}));
      }`);
      assert.equal(await js('[...document.querySelectorAll(".command-result")].some(b => b.textContent.includes("前端代码格式化"))'), false);
      await js('document.querySelector(".command-search [aria-label=关闭搜索]").click()');
    }
  }
  async function resume(plugin, taskId) {
    await waitFor(tab(taskId) + '?.closest(".task-tab")?.dataset.status === "ready"');
    await checkEntries(plugin.tools, true);
    await js(tab(taskId) + '.click()');
    await waitFor(tab(taskId) + '?.getAttribute("aria-selected") === "true" && !!' + find('h1') + ' && !' + find('.paused-task-status'));
  }
  async function checkFormatter(beforeRun) {
    const language = find('.field-language select');
    const select = async (field, value) => {
      await waitFor(field + '?.checkVisibility() && !' + field + '.disabled');
      await js(`{ const el = ${field}; el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('change', {bubbles:true})); }`);
      await waitFor(field + '.value === ' + JSON.stringify(value));
    };
    const choose = value => select(language, value);
    const indent = find('select[aria-label="缩进"]');
    const quotes = find('select[aria-label="JS 引号"]');
    const source = "const welcome=(name:string)=>{return 'Hello '+name}";
    const input = find('.input-card .cm-content');
    const run = async (button, expected) => {
      await js(button + '.click()');
      await waitFor('!!' + find('.status-success'));
      await waitFor(find('.output-card .cm-content') + '?.textContent.includes(' + JSON.stringify(expected) + ')');
    };
    const formatted = '    return "Hello " + name;';
    await js(`{
      const el = document.querySelector('.smart-open input[type=file]'), transfer = new DataTransfer();
      transfer.items.add(new File([${JSON.stringify(source)}], 'welcome.ts'));
      el.files = transfer.files;
      el.dispatchEvent(new Event('change', {bubbles:true}));
    }`);
    const match = '[...document.querySelectorAll(".smart-suggestion")].find(b => b.querySelector("strong")?.textContent === "前端代码格式化")';
    await waitFor('!!' + match);
    await js(match + '.click()');
    await waitFor(input + '?.textContent === ' + JSON.stringify(source));
    assert.equal(await js(language + '.value'), 'typescript');
    await select(indent, '4');
    await select(quotes, 'double');
    await beforeRun();
    assert.equal(await js(input + '.textContent'), source);
    assert.equal(await js(language + '.value'), 'typescript');
    assert.equal(await js(indent + '.value'), '4');
    assert.equal(await js(quotes + '.value'), 'double');
    await run(find('.run-button'), formatted);
    await audit(window, process.env.DEVKIT_TEST_OUTPUT)('code-format');

    const size = window.getSize();
    window.setContentSize(390, 844);
    const mobile = find('.rp-shortcuts .run-button');
    const original = find('.rp-shortcuts button:first-child');
    const exportMenu = find('.fmt-view .tr-transfer > summary');
    const download = find('.fmt-view .tr-transfer button[title="导出结果文件"]');
    await waitFor('innerWidth < 600 && ' + mobile + '?.checkVisibility()');
    await choose('babel');
    await js(mobile + '.click()');
    await waitFor('!!' + find('.status-error'));
    await js(original + '.click()');
    await waitFor(input + '?.textContent === ' + JSON.stringify(source));
    assert.ok(!await js('!!' + find('.tr-transfer')), 'A failed run cannot export stale output');
    await choose('typescript');
    await run(mobile, formatted);
    await waitFor(exportMenu + '?.checkVisibility()');
    await js(exportMenu + '.click()');
    await waitFor(download + '?.checkVisibility() && !' + download + '.disabled');
    assert.equal(await js(download + '.textContent.trim()'), '下载格式化代码');
    await js(find('.fmt-view .tr-transfer .floating-details-close') + '.click()');
    await waitFor('document.activeElement === ' + exportMenu + ' && !' + download + '.checkVisibility()');
    for (const [mode, expected] of [['babel', 'const users ='], ['css', 'display: flex;'], ['scss', 'opacity: 0.8;'], ['html', '    <h1>DevKit</h1>']]) {
      await js(original + '.click()');
      await choose(mode);
      await sample();
      await run(mobile, expected);
      assert.ok(await js('document.documentElement.scrollWidth <= innerWidth'), mode + ': narrow layout');
    }
    window.setSize(...size);
  }
  window.webContents.setBackgroundThrottling(false);
  window.setMinimumSize(360,600);
  window.setSize(1440,1000);
  await checkEntries(tools.flatMap(plugin => plugin.tools), false);
  for (const plugin of tools) {
    await install(plugin, true);
    if (plugin.id === 'excel') {
      // Corrupt the extracted worker only in this run's disposable profile.
      const fs = require('node:fs/promises'), path = require('node:path');
      const profile = require('electron').app.getPath('userData');
      const worker = path.join(profile, 'official-plugins', plugin.id, plugin.sha256, 'tool.js');
      assert.ok(worker.startsWith(path.resolve(process.env.DEVKIT_TEST_OUTPUT) + path.sep));
      const expected = await fs.readFile(worker);
      await fs.writeFile(worker, 'x');
      await waitFor('window.devkitPlugins.request("list").then(list => list.find(p => p.id === "excel").status === "incompatible")');
      await install(plugin);
      assert.deepEqual(await fs.readFile(worker), expected);
    }
    const entries = await checkEntries(plugin.tools, true);
    for (const [index,id] of plugin.tools.entries()) {
      await js('[...document.querySelectorAll(".tab-close")].reverse().forEach(b=>b.click())');
      if (id === 'code-format') {
        await js('document.querySelector(\'.sidebar button[title="工作台"]\').click()');
        await waitFor('!!document.querySelector(".overview-workspace:not([hidden]) .smart-open input[type=file]")');
      } else {
        await openTool(entries.find(e=>e.id===id).name);
        await waitFor('!!' + find('.run-button'));
      }
      // Route every file entry, including comparisons, to its real fixture.
      const fileTool = id !== 'code-format' && await js('!!' + find('> [data-file-tool]'));
      const button = find(fileTool ? '.file-run-actions .run-button' : '.run-button');
      const beforeRun = async () => {
        if (index === 0) {
          const taskId = await currentTab();
          await change('disable', plugin.id);
          await checkHidden(plugin, taskId);
          await change('enable', plugin.id);
          await resume(plugin, taskId);
        }
        await waitFor(button + ' && !' + button + '.disabled && !/安装|启用/.test(' + button + '.textContent)');
      };
      if (fileTool) {
        await require('./analysis-file-smoke.cjs')(window,pane,id,beforeRun,saveCase);
      } else if (id === 'code-format') {
        await checkFormatter(beforeRun);
      } else {
        await waitFor('!!' + find(':is(.editor-footer, .rp-commands, .doc-edit-tools, .rp-input-menu) button'));
        const localFiles = ['file-join', 'pdf-pages', 'screenshot-ocr'].includes(id);
        // Local handles are deliberately dropped on disable. Reload the
        // sample only after the plugin has been re-enabled in this case.
        if (localFiles) await beforeRun();
        await sample();
        if (!localFiles) await beforeRun();
        if (id === 'file-join') {
          await waitFor(['left.csv', 'right.csv'].map(name =>
            find('.fj') + '?.textContent.includes(' + JSON.stringify(name) + ')').join(' && '));
          assert.ok(await js('!' + button + '.disabled'), 'Join sample is ready to run');
        }
        await js(button + '.click()');
        try {
          await waitFor('!!' + find('.status-success'));
        } catch (cause) {
          const status = await js(find('[role=status]') + '?.className');
          throw new Error('No successful result from ' + id + ' (status class: ' + status + ')', {cause});
        }
        await require('./offline-tools-smoke.cjs')({ window, pane, id, js, waitFor, saveCase });
      }
      assert.equal(await js(find('h1') + '.textContent'),entries.find(e=>e.id===id).name);
      console.log('Validated plugin tool',id);
    }
    const taskId = await currentTab();
    await change('uninstall', plugin.id);
    await checkHidden(plugin, taskId);
    if (plugin.id === 'code-format') {
      await install(plugin, true);
      await resume(plugin, taskId);
      assert.equal(await js(find('.field-language select') + '.value'), 'html');
      assert.ok(await js(find('.output-card .cm-content') + '.textContent.includes("<h1>DevKit</h1>")'));
      await change('uninstall', plugin.id);
      await checkHidden(plugin, taskId);
    }
  }
};
