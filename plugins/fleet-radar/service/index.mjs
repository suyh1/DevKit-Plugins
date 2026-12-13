import { createFleetRadar } from './fleet-radar.mjs';
export * from './fleet-radar.mjs';

export async function open({ directory, section, managers, plugins, roots }) {
  await managers.ensureLan?.().catch(() => {});
  return createFleetRadar(directory, managers);
}

export async function shared(mgr, action, payload, { section: module, session, token, access, audit, services, requireTargetEdit }) {
  return mgr.request(action, payload, { ...access, allowSsh: services['lan-hosts'].enabled && services['lan-hosts'].diagnose });
}
