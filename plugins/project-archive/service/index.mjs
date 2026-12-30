export const download = 'download';
import { atomicFile } from 'devkit:service';
import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { createProjectArchive } from './project-archive.mjs';
export * from './project-archive.mjs';

export async function open({ directory, section, managers, plugins, roots }) {
  await managers.ensureLan?.().catch(() => {});
  return createProjectArchive(directory, managers.lan(), plugins, roots ?? (managers.desktop ? [] : JSON.parse(process.env.DEVKIT_ARCHIVE_ROOTS || '[]')));
}

export async function desktop(manager, action, value, { dialog, section }) {
  if (action === 'choose-directory') {
    const selection = await dialog.showOpenDialog({ title: value?.purpose === 'output' ? '选择本机成品保存目录' : '选择本机授权目录', properties: ['openDirectory'] });
    return { data: selection.canceled ? '' : selection.filePaths[0] || '' };
  }
  if (action === 'download') {
    const file = await manager.download(value);
    try {
      const result = await dialog.showSaveDialog({ title: '下载归档成品', defaultPath: file.name });
      if (result.canceled || !result.filePath) return { data: '已取消保存' };
      await atomicFile(result.filePath,file.stream);
      return { data: `已保存：${result.filePath}` };
    } finally {file.stream.destroy();}
  }
  return { data: await manager.request(action, value) };
}

export async function guest(manager, { section, action, request, response, url, json, body, services, session, token, audit, ensureCurrentSession }) {
  const access = services[section];
  if (request.method !== 'POST' && !(action === 'download' && request.method === 'GET')) return json(405,{error:'请求方法无效。'});
  const input = request.method === 'POST' ? await body() : Object.fromEntries(url.searchParams);
  ensureCurrentSession();
  if (!token && !session.visitor) return json(403, { error: '访问会话无效，请重新登录。' });
  const remoteAdmin = session.remoteAdmin === true && !!token && access.create === true;
  const lan = services['lan-hosts'];
  const remoteFiles = remoteAdmin && lan?.enabled === true && lan.terminal === true && lan.files === true;
  const namespace = remoteAdmin ? 'admin:' : '';
  const owner = namespace + (session.visitor ? 'visitor:' + session.visitor : 'session:' + createHash('sha256').update(token).digest('hex'));
  // Only the host can identify the same password administrator on a new
  // peer connection. A client device ID is never an administrator identity.
  let presetOwner = owner;
  if (!session.visitor) {
    if (remoteAdmin) {
      if (typeof session.passwordAdminId === 'string' && /^[a-f0-9]{64}$/.test(session.passwordAdminId))
        presetOwner = 'admin:password:' + session.passwordAdminId;
    } else if (typeof input.presetDevice === 'string' && /^[a-f0-9-]{36}$/.test(input.presetDevice)) {
      presetOwner = 'device:' + createHash('sha256').update(input.presetDevice).digest('hex');
    }
  }
  const ctx = {
    create: access.create === true, download: access.download === true, remoteAdmin, remoteFiles,
    owner, presetOwner, named: !!session.visitor, localOnly: input.scope === 'local' || (remoteAdmin && !remoteFiles),
    signal: session.abort.signal, authorize: ensureCurrentSession,
  };
  try {
  if (action === 'download') {
    const file = await manager.download(input, ctx);
    try {
      ensureCurrentSession();
      response.setHeader('Content-Type','application/octet-stream');
      response.setHeader('Content-Length', String(file.size));
      response.setHeader('Content-Disposition',"attachment; filename*=UTF-8''" + encodeURIComponent(file.name).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase()));
      await pipeline(file.stream, response, {signal:ctx.signal});
    } finally {file.stream.destroy();}
    audit.record(session.visitor,'project-archive.download','ok');
    return;
  }
  const result = await manager.request(action,input,ctx);
  ensureCurrentSession();
  if (['start','cancel','retry-output','create-preset','save-preset','delete-preset','add-root','remove-root','peer-roots','browse-host-directory'].includes(action)) audit.record(session.visitor,'project-archive.' + action,'ok');
  return json(200,result);
  } catch (error) {
    if (response.destroyed) return;
    if (response.headersSent) { response.destroy(); return; }
    response.removeHeader('Content-Length');
    response.removeHeader('Content-Disposition');
    response.removeHeader('Content-Type');
    const status = Number.isInteger(error.status) ? error.status : 500;
    const detail = status === 403 ? '当前访客缺少打包操作权限。'
      : status === 404 ? '找不到授权目录、规则或成品，请刷新后重试。'
      : status === 409 ? '打包数据已变化，请刷新后重试。'
      : '打包操作未完成，请检查所选项目、排除规则和成品状态。';
    return json(status, { error: detail });
  }
}
