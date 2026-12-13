import { createContainersManager } from './containers-manager.mjs';
export * from './containers-manager.mjs';

export async function open({ directory, section, managers, plugins, roots }) {
  return createContainersManager(directory);
}

export async function desktop(manager, action, value, { dialog, window, section }) {
  if (action === 'pick-directory') {
    const result = await dialog.showOpenDialog(window, { title: '选择 Compose 项目目录', properties: ['openDirectory'] });
    return { data: result.canceled ? '' : result.filePaths[0] || '' };
  }
  return { data: await manager.request(action, value) };
}
