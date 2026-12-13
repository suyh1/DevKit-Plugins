import path from 'node:path';
import { realpath } from 'node:fs/promises';

export async function command(manager, [action, location, level, visitor]) {
  if (!['publish', 'unpublish', 'list', 'access'].includes(action) || (action !== 'list' && !location))
    throw new Error('用法：node server/start.mjs --service git list | publish <工作树根目录> | unpublish <工作树根目录> | access <工作树根目录> <none/history/worktree/edit/sync/collaborate> [访客名]');
  let repositories = await manager.request('list');
  if (action !== 'list') {
    const directory = await realpath(path.resolve(location));
    let repo = repositories.find((r) => path.relative(r.root, directory) === '');
    if (!repo && action === 'publish') repo = (await manager.request('register', { root: directory })).at(-1);
    if (!repo) throw new Error('找不到登记，请指定工作树根目录。');
    if (action === 'access') {
      const policy = visitor
        ? {
            ...repo.policy,
            visitors: [...repo.policy.visitors.filter((v) => v.name !== visitor), { name: visitor, level }],
          }
        : { ...repo.policy, default: level };
      repositories = await manager.request('policy', { id: repo.id, policy });
    } else repositories = await manager.request('publish', { id: repo.id, published: action === 'publish' });
  }
  return repositories.map(r => (r.published ? '已发布 ' : '仅主机 ') + r.root).join('\n');
}
