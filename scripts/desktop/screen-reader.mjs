import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

export async function workspaceReader({ page, server, hear, settleFocus, buildPlugins, prepareDevPlugins, createOfficialPluginStore }) {
  const cases = [
    ['db-workbench', '新增连接', '请填写连接名称', { filePath: '/fixture/sample.sqlite' }],
    ['cron-jobs', '新建定时任务', '请填写任务名称', { command: 'echo sample' }],
    ['containers', '登记 Compose', '请填写项目名称', { directory: '/fixture' }],
    ['runbooks', '新建手册模板', '请填写模板名称', {}],
  ];
  const repo = fileURLToPath(new URL('../../', import.meta.url));
  const sessionDir = await mkdtemp(path.join(tmpdir(), 'devkit-reader-'));
  try {
    const ids = cases.map(([route]) => route);
    const buildDir = path.join(sessionDir, 'build');
    await buildPlugins(repo, buildDir, ids);
    const { directory, catalogFile, publicKey, packagesDir } = await prepareDevPlugins({buildDir, sessionDir, ids});
    const store = createOfficialPluginStore({directory, catalogFile, publicKey, devPackages: packagesDir});
    const snapshot = store.snapshot();
    for (const id of ids) assert.equal(snapshot.registry.workspaces[id], id);
    await page.route('**/official-plugins/assets/**', route => {
      const [id, file] = new URL(route.request().url()).pathname.split('/').slice(3);
      return route.fulfill({ path: store.publicFile(id, file) });
    });
    // Keep the host offline while exercising the same modal and focus paths as desktop IPC.
    await page.addInitScript(snapshot => {
      window.devkitPlugins = {
        request: async action => action === 'snapshot' ? snapshot : [],
        onChange: () => () => {},
      };
      window.devkitOps = { request: async (_module, action) => action === 'get'
        ? { data: { connections: [], savedQueries: [], jobs: [], history: [], runtime: null, projects: [], containers: [], items: [] } }
        : { error: '暂时无法保存，请稍后重试。' } };
    }, snapshot);
    for (const [route, opener, fieldMessage, required] of cases) {
      await page.goto(server.resolvedUrls.local[0] + '#' + route);
      await page.reload();
      await page.getByRole('button', { name: opener, exact: true }).click();
      const dialog = page.locator('.pc-dialog[open]');
      const submit = dialog.locator('button[type=submit]');
      await settleFocus(submit);
      await hear(opener + '必填项', async () => {
        await submit.press('Enter');
        const invalid = dialog.locator('[aria-invalid=true]');
        assert.equal(await invalid.getAttribute('name'), 'name');
        assert.ok((await invalid.ariaSnapshot()).includes(fieldMessage));
      }, new RegExp(fieldMessage));
      await dialog.locator('[name=name]').fill('读屏样本');
      for (const [name, value] of Object.entries(required)) await dialog.locator('[name=' + name + ']').fill(value);
      await hear(opener + '服务失败', () => submit.click(), /暂时无法保存/);
      await dialog.getByRole('button', { name: '取消', exact: true }).click();
      await dialog.getByRole('button', { name: '放弃更改', exact: true }).click();
    }
  } finally {
    await rm(sessionDir, {recursive:true, force:true, maxRetries:3});
  }
}
