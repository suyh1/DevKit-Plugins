import { createDbWorkbench } from './db-workbench.mjs';
export * from './db-workbench.mjs';

export async function open({ directory, section, managers, plugins, roots }) {
  return createDbWorkbench(directory);
}

export async function desktop(manager, action, value, { dialog, window, section }) {
  if (action === 'pick-sqlite') {
    const result = await dialog.showOpenDialog(window, { title: '选择 SQLite 数据库文件', properties: ['openFile'], filters: [{ name: 'SQLite 数据库', extensions: ['sqlite', 'sqlite3', 'db', 'db3'] }] });
    return { data: result.canceled ? '' : result.filePaths[0] || '' };
  }
  return { data: await manager.request(action, value) };
}
