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
    throw new Error('Mermaid plugin condition timed out: ' + condition + ' · ' + status);
  }
  const card = 'document.querySelector(".home-catalog .tool-card[data-motion-key=mermaid-diagram]")';
  await waitFor(runButton + '?.textContent.includes("绘制图表") && ' + sourceEditor + '?.textContent');
  const originalInput = await js(sourceEditor + '.textContent');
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
    await js(button + '.click()');
    await waitFor('!' + button);
    await js(manager + '?.querySelector(\'[aria-label="返回上一页"]\')?.click()');
    await waitFor('!' + manager);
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
