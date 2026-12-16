import { createOpsHub } from './audit-release.mjs';
export * from './audit-release.mjs';

export async function open({ directory }) {
  return createOpsHub(directory);
}

// Dependents receive the read projection only. Never trust a caller-supplied grant.
export async function dependency(manager, action, payload) {
  if (action !== 'get') throw Object.assign(new Error('未授予跨插件写入权限。'), {status:403});
  const { audit } = await manager.request('audit-release', 'get', { query:payload?.query }, {access:{edit:false}});
  return { audit };
}

export async function desktop(manager, action, value, { section, authorize }) {
  return { data: await manager.request(section, action, value, {
    actor: '本机', desktop: true, access: { edit: true, 'review-release': true, authorize },
  }) };
}

export async function shared(mgr, action, payload, { section, session, token, access, audit }) {
  const visitor = session?.visitor?.trim();
  return mgr.request(section, action, payload, {
    actor: visitor || '共享访客', named: !!visitor && !!token, access, audit,
  });
}
