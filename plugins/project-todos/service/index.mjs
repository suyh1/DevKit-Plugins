import { parseTodo } from '../shared/todo-text.mjs';
import { createTodoPluginHost } from './todo-plugin-host.mjs';
export * from './todo-plugin-host.mjs';

export async function open({ directory, section, managers, plugins, roots }) {
  return createTodoPluginHost(directory, plugins);
}

export async function guest(manager, { section, action, request, response, url, json, body, services, session, token, audit, ensureCurrentSession }) {
  const access = services[section];
  if (action !== 'get' && !access.edit) return json(403, { error: '待办清单为只读模式。' });
  const payload = await body(['save', 'create'].includes(action) ? 16_100_000 : undefined);
  ensureCurrentSession();
  const result = await manager.request(action, payload, { portal: true, edit: access.edit, authorize: ensureCurrentSession });
  if (action !== 'get') audit.record(session.visitor, `project-todos.${action}`, 'ok');
  return json(200, result);
}

export async function resources(manager, access) {
  const { documents } = await manager.request('get', {}, access);
  return documents.flatMap(sheet => [
    { id: sheet.id, label: sheet.name, detail: '待办清单' },
    ...parseTodo(sheet.body).tasks.filter(task => task.text.trim() && task.status === 'open' && !task.archived)
      .map(task => ({ id: sheet.id + ':' + task.line, label: task.text, detail: sheet.name })),
  ]);
}
