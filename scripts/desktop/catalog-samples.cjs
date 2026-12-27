// Signed package samples shared by the desktop catalog and restore scenarios.
const assert = require('node:assert/strict');

exports.restoreId = 'excel';
exports.sidebarSamples = async ({ sidebarModules }) => {
  assert.ok(sidebarModules.includes('Git 仓库管理') && sidebarModules.includes('服务管理'));
};
exports.formatSample = async ({ window, openTool, waitFor, fs, path, output }) => {
  await openTool('前端代码格式化');
  await waitFor('document.querySelector(".task-pane:not([hidden]) h1")?.textContent === "前端代码格式化"');
  await require('./select-example.cjs')(window);
  await window.webContents.executeJavaScript('document.querySelector(".task-pane:not([hidden]) .run-button").click()');
  await waitFor('document.querySelector(".task-pane:not([hidden]) .status-success") !== null');
  await waitFor('document.querySelector(".task-pane:not([hidden]) .output-card .cm-content")?.textContent.includes("const users")');
  await fs.writeFile(path.join(output, 'preview-developer-tools.png'), (await window.webContents.capturePage()).toPNG());
};
exports.pasteSample = async ({ paste, wait, js }) => {
  await paste('- [ ] 核对输入');
  await wait('[...document.querySelectorAll(".smart-open-results[aria-label=共享栏目] button")].some(el => el.textContent.includes("待办清单"))');
  await js('[...document.querySelectorAll(".smart-open-results[aria-label=共享栏目] button")].find(el => el.textContent.includes("待办清单")).click()');
  await wait('!!document.querySelector(".workspace:not([hidden]) .td-heading")');
  await wait('document.querySelector("dialog[open] .td-settings input")?.value === "待办清单"');
  await js('document.querySelector(\'dialog[open] [aria-label="关闭清单设置"]\').click()');
};
exports.logs = () => require('./knowledge-smoke.cjs');
exports.focused = async ({ window, output, installation, waitFor }) => {
  switch (process.env.DEVKIT_TEST_CATALOG_MODE) {
    case 'workspace-pages':
      await require('./workspace-pages-smoke.cjs')(window, output);
      return require('./archive-rules-smoke.cjs')(window, installation, waitFor);
    case 'archive': return require('./archive-rules-smoke.cjs')(window, installation, waitFor);
    case 'geography': return require('./geography-smoke.cjs').standalone(window, output, waitFor);
    case 'mermaid': return require('./analysis-workflows-smoke.cjs')(window);
    case 'todo-plugin': return require('./sharing-settings-smoke.cjs')(window, output);
    default: throw Error('Unknown catalog regression');
  }
};
exports.inventory = async ({ count, openWorkspace, wait, js, hostCount, resize, checkDisclosure, visible, click, element }) => {
  // Closing the last terminal returns focus on the next animation frame.
  // Opening the directory sooner lets that focus change dismiss it on blur.
  await wait('!document.fullscreenElement && document.activeElement?.matches("[data-host-id] .lan-connection-select")');
  await resize(1340);
  await openWorkspace(count === 2 ? '团队知识库' : '开发文档管理');
  const create = '[...document.querySelectorAll(".kb-header button")].find(button => button.checkVisibility() && button.textContent.trim() === "新建文档")';
  await wait(create + ' && !' + create + '.disabled');
  await js(create + '.click()');
  const picker = '[...document.querySelectorAll(".kb-writing-tools button")].find(button => button.checkVisibility() && button.textContent.trim() === "插入资源")';
  await wait(picker);
  await js(picker + '.click()');
  await js("[...document.querySelectorAll('.kb-filters label')].find(label => label.textContent === '远程主机与终端').click()");
  const choices = "[...document.querySelectorAll('.kb-choices label')].filter(label => label.querySelector('small').textContent.startsWith('远程主机与终端'))";
  await wait(choices + '.length === ' + hostCount());
  await js(choices + ".forEach(label => label.querySelector('input').click())");
  for (const width of [1340, 390]) {
    await resize(width);
    await checkDisclosure('.kb-selected', 'div', hostCount());
    await wait(visible('.kb-resource-dialog footer .run-button'));
  }
  await click('.kb-selected summary');
  await click('.kb-selected button:last-child');
  await wait(element('.kb-resource-dialog footer .run-button') + '.textContent === "插入 ' + (hostCount() - 1) + ' 项"');
  await click('.kb-resource-dialog footer .secondary-button');
};
exports.features = async ({ openTool, click, pane, fill, wait, js, snap }) => {
  await openTool('批量 Mock 数据');
  await click('填入示例', `${pane} .rp-commands`);
  await click('填入规则示例', `${pane} .field-rules`);
  await click('生成 Mock 数据', pane);
  const find = s => 'document.querySelector(' + JSON.stringify(pane + ' ' + s) + ')';
  await wait(find('.status-success') + ' && ' + find('.mock-detail .output-card .cm-content'));
  const record = find('.mock-detail .output-card .cm-content') + '.textContent';
  const mock = JSON.parse(await js(record));
  assert.equal(mock.id, 1);
  assert.match(mock.name, /[\u4e00-\u9fff]/);
  await fill(`${pane} .mock-picker input[type=number]`, '4');
  await wait(find('.mock-picker input[type=range]') + '.value==="4" && JSON.parse(' + record + ').id===4');
  await click('表格', `${pane} .mock-views`);
  await wait(find('.mock-batch tbody button[aria-pressed=true]') + '?.textContent.includes("第 4 条")');
  assert.equal(await js(find('.mock-batch tbody') + '.rows.length'),10);
  await click('查看第 4 条 JSON', `${pane} .mock-batch`);
  await wait(find('.mock-detail .output-card .cm-content') + ' && JSON.parse(' + record + ').id===4');
  assert.match(await js(find('.mock-views') + '.textContent'), /导出 10 条 · JSON/);
  await snap('features-mock-light');
};
exports.search = async (window, wait) => {
  await window.webContents.insertText('Prettier');
  await wait('document.querySelectorAll(".tool-card").length === 1 && document.querySelector(".tool-card").dataset.motionKey === "code-format"');
};
