import { createIncidentBlackbox } from './incident-blackbox.mjs';
export * from './incident-blackbox.mjs';

export async function open({ directory, section, managers, plugins, roots }) {
  return createIncidentBlackbox(directory, {
    ...managers, plugins,
    containers: () => managers.service('containers'),
    knowledge: () => managers.service('knowledge'),
    opsHub: () => ({ request: (id, ...args) => id === 'net-diag'
      ? managers.opsHub()?.request(id, ...args)
      : managers.service(id).request(id, ...args) }),
  });
}

export async function desktop(manager, action, value, { dialog, window, section }) {
  return { data: await manager.request(action, value, { edit: true, capture: true }, '本机') };
}

export async function shared(mgr, action, payload, { section: module, session, token, access, audit, services, requireTargetEdit }) {
  const authorize = () => requireTargetEdit('knowledge', '团队知识库');
  if (action === 'save-to-knowledge') authorize();
  return await mgr.request(action, payload, { ...access, sources: services, authorize }, session.visitor || '共享访客');
}

export async function prepare({ action, services, section }, { prepare }) {
  if (action === 'capture' && services[section].capture)
    await Promise.allSettled(['jar','nginx','monitor','containers','env-vault','net-diag','audit-release'].map(id => prepare(id, services)));
  if (action === 'save-to-knowledge' && services.knowledge.edit) await prepare('knowledge', services);
}
