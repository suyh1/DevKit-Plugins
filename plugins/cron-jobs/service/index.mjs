import { createCronManager } from './cron-manager.mjs';
export * from './cron-manager.mjs';

export async function open({ directory, section, managers, plugins, roots }) {
  return createCronManager(directory, plugins);
}

export async function desktop(manager, action, value, { dialog, window, section }) {
  if (action === 'pick-cwd') {
    const result = await dialog.showOpenDialog(window, { title: '选择任务工作目录', properties: ['openDirectory'] });
    return { data: result.canceled ? '' : result.filePaths[0] || '' };
  }
  return { data: await manager.request(action, value) };
}

export const storage = 'cron-jobs/state.json';
