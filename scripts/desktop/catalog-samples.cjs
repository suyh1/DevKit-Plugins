// Signed package samples shared by the desktop catalog and restore scenarios.
const assert = require('node:assert/strict');

exports.restoreId = 'excel';
exports.logs = () => require('./knowledge-smoke.cjs');
exports.features = async ({ openTool, click, pane, fill, wait, js, snap }) => {
  await openTool('批量 Mock 数据'); await click('示例', `${pane} .input-card`); await fill(`${pane} .field-rules input`, '{"id":"sequence","name":"name"}');
  await click('生成 Mock 数据', pane); await wait(`!!document.querySelector('${pane} .status-success')`);
  const mock = await js(`document.querySelector('${pane} .output-card .cm-content').textContent`); assert.match(mock, /1/); assert.match(mock, /[\u4e00-\u9fff]/);
  await snap('features-mock-light');
};
exports.search = async (window, wait) => {
  await window.webContents.insertText('Prettier');
  await wait('document.querySelectorAll(".tool-card").length === 1 && document.querySelector(".tool-card").dataset.motionKey === "code-format"');
};
