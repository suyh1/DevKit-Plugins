const { hostRequire, harnessDirectory } = require('./harness.cjs');
const path=require('node:path');
const fs=require('node:fs/promises');
const assert=require('node:assert/strict');
module.exports=async ({window,dialog,focusedRun})=>{
      const usesTodos = ['TODO_PLUGIN', 'DESIGN', 'SHARING_SETTINGS', 'SHARED_FLOWS', 'ARCHIVE', 'WORKSPACE_PAGES', 'NAVIGATION', 'SEARCH', 'WORKBENCH'];
      if (!focusedRun || usesTodos.some(scope => process.env['DEVKIT_TEST_' + scope + '_ONLY'] === '1')) {
        const catalog = JSON.parse(await fs.readFile((hostRequire('../scripts/integration-catalog.cjs')), 'utf8'));
        const archive = catalog.plugins.find(item => item.id === 'project-todos').filename;
        const selectFile = dialog.showOpenDialog;
        try {
          dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path.join(process.env.DEVKIT_TEST_PACKAGES || path.join(harnessDirectory, '..', 'artifacts', 'test-plugins'), archive)] });
          assert.equal(await window.webContents.executeJavaScript('window.devkitPlugins.request("preview-import").then(item => window.devkitPlugins.request("import", { ...item, confirmSchedule: true }))'), 'project-todos');
        } finally { dialog.showOpenDialog = selectFile; }
      }
};
