import { createMockHost } from './mock-plugin-host.mjs';
import { openCollection, desktopAccess, sharedAccess, checkAccess } from '../../../sdk/collection.mjs';

export const storage = 'collaboration/mock.json';
export const reads = ['list', 'read', 'preview'];
export async function open({ directory, section, plugins }) {
  let host;
  const records = await openCollection(directory, section, (_, current) => {
    host = createMockHost(current, (action, input, authorize) => records.request(action, input, { authorize }), plugins);
    return host;
  });
  return {
    ...records,
    async request(...args) { host.available(); return records.request(...args); },
    serve: (...args) => host.serve(...args),
  };
}
export async function desktop(manager, action, input, { owner }) {
  return { data: await manager.request(action, input, desktopAccess(owner)) };
}
export function shared(manager, action, input, ctx) {
  checkAccess(reads.includes(action) || ctx.access.edit);
  return manager.request(action, input, sharedAccess(ctx));
}
