import { createTrafficProxy } from './traffic-proxy.mjs';
export * from './traffic-proxy.mjs';

const target = 'suyh1/mock-data/workspaces/mock';
export const dependencies = { [target]: ['create'] };

export async function open({ directory, section, managers, plugins, roots }) {
  return createTrafficProxy(directory, { ...managers, plugins,
    collab: () => ({ request: (_id, ...args) => managers.service(target).request(...args) }),
  });
}

export async function shared(mgr, action, payload, { session, access, requireTargetPermission }) {
  const authorize = () => requireTargetPermission(target, 'edit', '接口模拟服务编辑');
  if (action === 'save-to-mock') authorize();
  return await mgr.request(action, payload, { ...access, authorize }, session.visitor || '共享访客');
}
