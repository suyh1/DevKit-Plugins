// Signed package samples shared by the desktop catalog and restore scenarios.
exports.restoreId = 'excel';
exports.search = async (window, wait) => {
  await window.webContents.insertText('Prettier');
  await wait('document.querySelectorAll(".tool-card").length === 1 && document.querySelector(".tool-card").dataset.motionKey === "code-format"');
};
