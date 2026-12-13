import { createOpsHub } from './env-vault.mjs';
export * from './env-vault.mjs';

export async function open({ directory, section, managers, plugins, roots }) {
  return createOpsHub(directory);
}

// Dependents receive the read projection only. Never trust a caller-supplied grant.
export async function dependency(manager, action) {
  if (action !== 'get') throw Object.assign(new Error('未授予跨插件写入权限。'), {status:403});
  const { sets } = await manager.request('env-vault', 'get', { reveal:false }, {access:{edit:false, reveal:false}});
  return { sets: sets.map(({name, env, project, updatedAt, entries}) => ({
    name, env, project, updatedAt, entries: entries.map(({key, secret}) => ({key, secret: Boolean(secret)})),
  })) };
}

export async function desktop(manager, action, value, { dialog, window, section }) {
  return { data: await manager.request(section, action, value, { actor: '本机' }) };
}

export async function shared(mgr, action, payload, { section: module, session, token, access, audit, services }) {
  return await mgr.request(module, action, payload, { actor: session.visitor || '共享访客', session: token, access, audit });
}
