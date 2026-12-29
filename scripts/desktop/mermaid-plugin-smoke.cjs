const assert = require('node:assert/strict');

module.exports = async function checkDiagramRecovery(window) {
  const js = code => window.webContents.executeJavaScript(code, true);
  const runButton = 'document.querySelector(".task-pane:not([hidden]) .run-button")';
  const sourceEditor = 'document.querySelector(".task-pane:not([hidden]) .input-card .cm-content")';
  const manager = 'document.querySelector(\'.official-plugin-page:not([hidden])\')';
  async function waitFor(condition) {
    for (let attempt = 0; attempt < 160; attempt++) {
      if (await js('Boolean(' + condition + ')')) return;
      await new Promise(resolve => setTimeout(resolve, 75));
    }
    const status = await js(manager + '?.querySelector("footer")?.textContent || ' + runButton + '?.textContent');
    const target = await js('document.activeElement?.className + " / " + document.querySelector(".paused-task-pane:not([hidden]) .paused-task-status button")?.textContent');
    throw new Error('Mermaid plugin condition timed out: ' + condition + ' · ' + status + ' / ' + target);
  }
  const card = 'document.querySelector(".home-catalog .tool-card[data-motion-key=mermaid-diagram]")';
  await waitFor(runButton + '?.textContent.includes("绘制图表") && ' + sourceEditor + '?.textContent');
  const originalInput = await js(sourceEditor + '.textContent');
  const originalLines = await js('[...' + sourceEditor + '.querySelectorAll(".cm-line")].map(line=>line.textContent).join("\\n")');
  // Put the caret inside the first line so that offset zero cannot pass.
  const caret = `(() => {
    const editor = ${sourceEditor}, selection = getSelection();
    if (!editor || editor !== document.activeElement || !editor.contains(selection.focusNode)) return -1;
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.setEnd(selection.focusNode, selection.focusOffset);
    return range.toString().length;
  })()`;
  await js(`{
    const editor = ${sourceEditor};
    editor.focus();
    const start = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT).nextNode();
    getSelection().collapse(start, 0);
    getSelection().modify('move', 'forward', 'character');
    getSelection().modify('move', 'forward', 'character');
  }`);
  await waitFor(caret + ' === 2');
  const taskId = await js('document.querySelector(".task-tab.selected [role=tab]").id');
  const tab = 'document.getElementById(' + JSON.stringify(taskId) + ')';
  for (const action of ['disable','enable']) {
    await js(`document.querySelector('.sidebar [title="官方插件"]').click()`);
    // The workspace can be visible while the manager chunk is still loading.
    await waitFor(manager + '?.querySelector(".official-plugin-toolbar")');
    await js('Array.from(' + manager + '.querySelectorAll("button")).find(b=>b.textContent.trim()==="本机已安装").click()');
    await waitFor(manager + '?.querySelector("input[aria-label=搜索官方插件]")');
    await js(`{
      const field = ${manager}.querySelector('input[aria-label=搜索官方插件]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'Mermaid');
      field.dispatchEvent(new Event('input', { bubbles:true }));
    }`);
    const button = manager + '.querySelector(\'[data-plugin-id="mermaid"] [data-plugin-action="' + action + '"]\')';
    await waitFor(button + ' && !' + button + '.disabled');
    if (action === 'enable') {
      const { pathToFileURL } = require('node:url');
      const path = require('node:path');
      const { officialPlugins } = await import(pathToFileURL(path.join(process.env.DEVKIT_TEST_APP, 'server/official-plugins.mjs')).href);
      const change = officialPlugins.change;
      try {
        officialPlugins.change = async () => { throw new Error('测试模拟启用失败'); };
        await js(button + '.click()');
        await waitFor(manager + '?.textContent.includes("测试模拟启用失败")');
      } finally { officialPlugins.change = change; }
      await js(manager + '.querySelector("[aria-label=返回上一页]").click()');
      await waitFor('!' + manager);
      await js(tab + '.click()');
      const paused = 'document.querySelector(".paused-task-pane:not([hidden])")';
      await waitFor(paused + '?.querySelector(".paused-draft .cm-content")');
      assert.equal(await js(paused + '.querySelector(".paused-draft .cm-content").textContent'), originalInput);
      const { dialog } = require('electron');
      const save = dialog.showSaveDialog;
      const fs = require('node:fs/promises');
      const dir = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'devkit-paused-'));
      const filePath = path.join(dir, '待续草稿.txt');
      try {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath });
        await js('[...' + paused + '.querySelectorAll("button")].find(b=>b.textContent.includes("导出草稿")).click()');
        for (let i = 0; i < 100 && !require('node:fs').existsSync(filePath); i++) await new Promise(resolve => setTimeout(resolve, 50));
        assert.equal(await fs.readFile(filePath, 'utf8'), originalLines);
      } finally { dialog.showSaveDialog = save; await fs.rm(dir, { recursive: true, force: true }); }
      await js(paused + '.querySelector(".paused-task-status button").click()');
      await waitFor(manager + ' && ' + button + ' && !' + button + '.disabled');
    }
    await js(button + '.click()');
    if (action === 'disable') {
      const prompt = 'document.querySelector(".confirm-dialog[open]")';
      await waitFor(prompt + '?.textContent.includes("输入原文")');
      await js(prompt + '.querySelector("footer button").click()');
      await waitFor('!' + prompt + ' && !' + button + '.disabled');
      assert.ok(await js(tab + ' && !' + tab + '.closest(".task-tab").querySelector(".paused-tab-state")'));
      await js(button + '.click()');
      await waitFor(prompt + '?.textContent.includes("暂停并停用")');
      await js('[...' + prompt + '.querySelectorAll("button")].find(el=>el.textContent.trim()==="暂停并停用").click()');
    }
    if (action === 'disable') {
      await waitFor('!' + button);
      await js(manager + '.querySelector("[aria-label=返回上一页]").click()');
    }
    await waitFor('!' + manager);
    if (action === 'enable') {
      await waitFor('document.activeElement.matches(".paused-task-status .run-button")');
      await js('document.activeElement.click()');
      await waitFor(caret + ' === 2');
      assert.equal(await js(sourceEditor + '.textContent'), originalInput);
      console.log('Plugin draft recovery preserved the input, keyboard focus and caret position.');
    }
    if (action === 'disable') {
      await waitFor(tab + '?.closest(".task-tab").querySelector(".paused-tab-state")?.textContent.includes("已停用")');
      await js(tab + '.click()');
      const draft = 'document.querySelector(".paused-task-pane:not([hidden]) .paused-draft .cm-content")';
      await waitFor(draft + '?.getAttribute("aria-readonly") === "true"');
      assert.equal(await js(draft + '.textContent'), originalInput);
    }
    await js('document.querySelector(".sidebar-workspace [title=工具库]").click()');
    await waitFor('document.querySelector(".overview-workspace:not([hidden]) .home-catalog:not([inert]) .library-search input")');
    await window.webContents.executeJavaScript(`{
          const field = document.querySelector('.home-catalog .library-search input');
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'Mermaid');
          field.dispatchEvent(new Event('input', { bubbles: true }));
        }`);
    await waitFor(action === 'disable' ? tab + ' && !' + card : tab + ' && ' + card);
  }
  await window.webContents.executeJavaScript(`{
          const field = document.querySelector('.home-catalog .library-search input');
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, '');
          field.dispatchEvent(new Event('input', { bubbles: true }));
        }`);
  await js(tab + '.click()');
  await waitFor(runButton + '?.textContent.includes("绘制图表") && ' + sourceEditor);
  assert.equal(await js(sourceEditor + '.textContent'), originalInput);
};
