import { createContainersManager } from './containers-manager.mjs';
export * from './containers-manager.mjs';

export async function open({ directory, section, managers, plugins, roots }) {
  return createContainersManager(directory);
}

export async function dependency(manager, action) {
  if (action !== 'get') throw Object.assign(new Error('未授予跨插件写入权限。'), {status:403});
  const { containers } = await manager.request('get', {}, { edit:false, control:false });
  return { containers };
}

export async function desktop(manager, action, value, { dialog, section }) {
  if (action === 'pick-directory') {
    const result = await dialog.showOpenDialog({ title: '选择 Compose 项目目录', properties: ['openDirectory'] });
    return { data: result.canceled ? '' : result.filePaths[0] || '' };
  }
  return { data: await manager.request(action, value) };
}
