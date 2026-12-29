const { testPackage } = require('./harness.cjs');
const assert=require('node:assert/strict');
module.exports=async ({window,dialog,focusedRun})=>{
      const usesTodos = ['TODO_PLUGIN', 'DESIGN', 'SHARING_SETTINGS', 'SHARED_FLOWS', 'ARCHIVE', 'WORKSPACE_PAGES', 'NAVIGATION', 'SEARCH', 'WORKBENCH'];
      if (!focusedRun || usesTodos.some(scope => process.env['DEVKIT_TEST_' + scope + '_ONLY'] === '1')) {
        const archive = await testPackage('project-todos');
        const selectFile = dialog.showOpenDialog;
        try {
          dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [archive] });
          assert.equal(await window.webContents.executeJavaScript('window.devkitPlugins.request("preview-import").then(item => window.devkitPlugins.request("import", { ...item, confirmSchedule: true }))'), 'project-todos');
        } finally { dialog.showOpenDialog = selectFile; }
      }
};
