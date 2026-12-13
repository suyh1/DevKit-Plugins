import { createIncidentBlackbox } from './incident-blackbox.mjs';
export * from './incident-blackbox.mjs';

const targets = {
  containers: 'suyh1/containers/workspaces/containers',
  knowledge: 'suyh1/documents/workspaces/knowledge',
  'env-vault': 'suyh1/env-vault/workspaces/env-vault',
  'audit-release': 'suyh1/audit-release/workspaces/audit-release',
};
export const dependencies = {
  jar: ['get', 'statuses', 'log-tail'], nginx: ['get', 'statuses'], monitor: ['get'], 'net-diag': ['get'],
  [targets.containers]: ['get'], [targets.knowledge]: ['create'],
  [targets['env-vault']]: ['get'], [targets['audit-release']]: ['get'],
};

export async function open({ directory, section, managers, plugins, roots }) {
  return createIncidentBlackbox(directory, {
    ...managers, plugins,
    containers: () => managers.service(targets.containers),
    knowledge: () => managers.service(targets.knowledge),
    opsHub: () => ({ request: (id, ...args) => id === 'net-diag'
      ? managers.opsHub()?.request(id, ...args)
      : managers.service(targets[id]).request(...args) }),
  });
}

export async function desktop(manager, action, value, { dialog, window, section }) {
  return { data: await manager.request(action, value, { edit: true, capture: true }, '本机') };
}

export async function shared(mgr, action, payload, { section: module, session, token, access, audit, services, requireTargetEdit }) {
  const authorize = () => requireTargetEdit(targets.knowledge, '团队知识库');
  if (action === 'save-to-knowledge') authorize();
  const sources = { ...services };
  for (const [id, key] of Object.entries(targets)) sources[id] = services[key];
  return await mgr.request(action, payload, { ...access, sources, authorize }, session.visitor || '共享访客');
}

export async function prepare({ action, services, section }, { prepare }) {
  if (action === 'capture' && services[section].capture)
    await Promise.allSettled(['jar','nginx','monitor','containers','env-vault','net-diag','audit-release'].map(id => prepare(targets[id] ?? id, services)));
  if (action === 'save-to-knowledge' && services[targets.knowledge]?.edit) await prepare(targets.knowledge, services);
}
