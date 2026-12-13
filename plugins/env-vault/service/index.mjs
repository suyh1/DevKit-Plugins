import { createOpsHub } from './env-vault.mjs';
export * from './env-vault.mjs';

export async function open({ directory, section, managers, plugins, roots }) {
  return createOpsHub(directory);
}

export const dependency = (manager, action, ...args) => manager.request('env-vault', action, ...args);

export async function desktop(manager, action, value, { dialog, window, section }) {
  return { data: await manager.request(section, action, value, { actor: '本机' }) };
}

export async function shared(mgr, action, payload, { section: module, session, token, access, audit, services, requireTargetEdit }) {
  return await mgr.request(module, action, payload, { actor: session.visitor || '共享访客', session: token, access, audit });
}
