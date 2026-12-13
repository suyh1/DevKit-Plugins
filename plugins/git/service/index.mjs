export { command } from './command.mjs';
import { gitReads } from './git-workspace.mjs';
import { createGitWorkspace } from './git-workspace.mjs';
export * from './git-workspace.mjs';

export async function open({ directory, section, managers, plugins, roots }) {
  return createGitWorkspace(directory);
}

export async function desktop(manager, action, value, { dialog, window, section }) {
  if (action === 'choose' || action === 'choose-parent') {
    const selection = await dialog.showOpenDialog(window, { title: action === 'choose-parent' ? '选择克隆目标父目录' : '选择 Git 工作目录', properties: ['openDirectory'] });
    return { data: selection.filePaths[0] || '' };
  }
  return { data: await manager.request(action, value) };
}

export async function guest(manager, { section, action, request, response, url, json, body, services, session, token, audit, ensureCurrentSession }) {
  const access = services[section];
  const payload = await body();
  const writing = !gitReads.has(action);
  let result;
  try { result = await manager.request(action, payload, { ...access, portal: true, visitor:session.visitor || '', authorize: ensureCurrentSession }); }
  catch (error) {
    if (writing) audit.record(session.visitor, 'git.' + action.slice(0, 32), error.status === 403 || error.status === 404 ? 'denied' : 'failed');
    throw error;
  }
  ensureCurrentSession();
  if (writing) audit.record(session.visitor, 'git.' + action, 'ok');
  return json(200, result);
}

export async function resources(manager, access) {
  const repos = await manager.request('list', {}, access);
  return repos.map(r => ({ id: r.id, label: r.name, detail: 'Git 仓库' }));
}
