import { createKnowledgeBase } from './knowledge-base.mjs';
export * from './knowledge-base.mjs';

export async function open({ directory, section, managers, plugins, roots }) {
  return createKnowledgeBase(directory, section, plugins);
}

export async function guest(manager, { section, action, request, response, url, json, body, services, session, token, audit, ensureCurrentSession }) {
  const access = services[section];
  const name = section === 'knowledge' ? '团队知识库' : '开发文档管理';
  const writing = !['list', 'library', 'history'].includes(action);
  if (writing && !access.edit) return json(403, { error: name + '为只读模式。' });
  const input = await body();
  ensureCurrentSession();
  const result = await manager.request(action, input, { authorize: ensureCurrentSession, actor: session.visitor || '共享访客' });
  ensureCurrentSession();
  if (writing) audit.record(session.visitor, section + '.' + action, 'ok');
  return json(200, result);
}

export async function resources(manager, access) {
  const items = await manager.request('list', { summary: true }, access);
  return items.map(item => ({ id: item.id, label: item.title,
    detail: [access.section === 'knowledge' && item.project, item.folder].filter(Boolean).join(' · ') }));
}
