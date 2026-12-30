export { command } from './command.mjs';
import { createHash } from 'node:crypto';
import { gitReads } from './git-workspace.mjs';
import { createGitWorkspace } from './git-workspace.mjs';
export * from './git-workspace.mjs';

export async function open({ directory, section, managers, plugins, roots }) {
  const manager = await createGitWorkspace(directory);
  return {
    async request(action, value, context) {
      requireNativeWrite(action);
      return manager.request(action, value, context);
    },
  };
}

// Native write paths are released independently, after the target platform passes isolated recovery tests.
const native = process.platform + '-' + process.arch;
const worktreePlatforms = new Set(['win32-x64', 'linux-x64', 'linux-arm64', 'darwin-arm64']);
const replayPlatforms = new Set(['win32-x64', 'linux-x64', 'linux-arm64', 'darwin-arm64']);
function requireNativeWrite(action) {
  if (['worktree-create', 'worktree-register'].includes(action) && !worktreePlatforms.has(native))
    throw new Error('此平台的工作树写入尚未通过验证，目前只支持预览。');
  if (
    ['rebase-execute', 'rebase-continue', 'rebase-abort', 'rebase-undo'].includes(action) &&
    !replayPlatforms.has(native)
  )
    throw new Error('此平台的变基和恢复尚未通过验证，目前只支持预演。');
}
export async function desktop(manager, action, value, { dialog, authorize, owner }) {
  const context = { authorize, worktreeOwner: owner };
  authorize?.();
  requireNativeWrite(action);
  if (action === 'worktree-plan') {
    const chosen = await dialog.showOpenDialog({
      title: '选择新工作树的父目录',
      properties: ['openDirectory'],
    });
    if (chosen.canceled || !chosen.filePaths[0]) return { data: null };
    const preview = await manager.request(action, value, { ...context, worktreeParent: chosen.filePaths[0] });
    return { data: { ...preview, enabled: worktreePlatforms.has(native) } };
  }
  if (['rebase-plan', 'rebase-undo-plan'].includes(action) && !replayPlatforms.has(native)) {
    const preview = await manager.request(action, value, context);
    return { data: { ...preview, blocked: preview.blocked || '本平台尚未完成变基和恢复验证，仅可预演。' } };
  }
  if (action === 'choose' || action === 'choose-parent') {
    const selection = await dialog.showOpenDialog({
      title: action === 'choose-parent' ? '选择克隆目标父目录' : '选择 Git 工作目录',
      properties: ['openDirectory'],
    });
    return { data: selection.filePaths[0] || '' };
  }
  return { data: await manager.request(action, value, context) };
}

export async function guest(
  manager,
  {
    section,
    action,
    request,
    response,
    url,
    json,
    body,
    services,
    session,
    token,
    audit,
    ensureCurrentSession,
  },
) {
  const access = services[section];
  const payload = await body();
  const remoteAdmin = session.remoteAdmin === true && !!session.visitor && access.edit === true;
  const writing = !gitReads.has(action);
  let result;
  try {
    result = await manager.request(action, payload, {
      ...access,
      portal: true,
      remoteAdmin,
      worktreeOwner: remoteAdmin && token ? 'portal:' + createHash('sha256').update(token).digest('hex') : Symbol(),
      worktreeParent: remoteAdmin && action === 'worktree-plan' ? payload?.parent : undefined,
      visitor: session.visitor || '',
      authorize: ensureCurrentSession,
    });
  } catch (error) {
    if (writing || error.status === 403)
      audit.record(
        session.visitor,
        'git.' + action.slice(0, 32),
        error.status === 403 || error.status === 404 ? 'denied' : 'failed',
      );
    throw error;
  }
  ensureCurrentSession();
  if (action === 'worktree-plan') result = { ...result, enabled: worktreePlatforms.has(native) };
  if (['rebase-plan', 'rebase-undo-plan'].includes(action) && !replayPlatforms.has(native))
    result = { ...result, blocked: result.blocked || '本平台尚未完成变基和恢复验证，仅可预演。' };
  if (writing) audit.record(session.visitor, 'git.' + action, 'ok');
  return json(200, result);
}

export async function resources(manager, access) {
  const repos = await manager.request('list', {}, access);
  return repos.map((r) => ({ id: r.id, label: r.name, detail: 'Git 仓库' }));
}
