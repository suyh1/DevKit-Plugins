import path from 'node:path';
import { atomicFile, fail } from 'devkit:service';
import { createRelay } from './relay.mjs';
import { createGatewayDeployment } from './relay-gateway-deployment.mjs';
import { gatewayArchive } from './relay-gateway-config.mjs';
import { openCollection, desktopAccess, sharedAccess, checkAccess } from '../../../sdk/collection.mjs';
export * from './relay-gateway-config.mjs';
export * from './relay-gateway-deployment.mjs';
export * from './relay-gateway-elevation.mjs';
export * from './relay-gateway-forward-lease.mjs';
export * from './relay-gateway-forward.mjs';
export * from './relay-gateway-operations.mjs';
export * from './relay-gateway-routes.mjs';
export * from './relay-gateway-tunnel.mjs';
export * from './relay-gateway.mjs';
export * from './relay-routing-apply.mjs';
export * from './relay-routing-batch.mjs';
export * from './relay-routing-discovery.mjs';
export * from './relay-routing-verify.mjs';
export * from './relay-routing.mjs';
export * from './relay-transport.mjs';
export * from './relay.mjs';
export const storage = 'collaboration/relay.json';
export const reads = ['list', 'read'];
export async function open({ directory, section, managers, plugins }) {
  await managers.ensureLan?.().catch(() => {});
  const records = await openCollection(directory, section, changed => createRelay(managers.lan, changed, plugins),
    ['list', 'gateway', 'discover', 'detect', 'verify', 'apply', 'rollback', 'stop', 'start']);
  let deployment;
  function recover() {
    return deployment ??= createGatewayDeployment(path.join(managers.profile, 'gateway-deployment.json'), managers.lan())
      .catch(error => { deployment = undefined; throw error; });
  }
  if (managers.profile) void recover().catch(error => console.error('网段部署恢复记录：', error.message));
  return { ...records, recover, async close() { await deployment?.then(service => service.settled()); await records.close(); } };
}
export async function desktop(manager, action, value, { dialog, window, owner }) {
  if (['gateway-status','gateway-start','gateway-cancel'].includes(action)) {
    const service = await manager.recover();
    if (action === 'gateway-start') return { data:service.start(value) };
    if (action === 'gateway-cancel') return { data:service.cancel(value.id) };
    return { data:service.status() };
  }
  if (action === 'exportgateway') {
    const result = await dialog.showSaveDialog(window, { title: '保存网段接入配置', defaultPath: value.mode === 'direct' ? '网关路由.zip' : 'WireGuard-私密配置.zip', filters: [{ name: 'ZIP', extensions: ['zip'] }] });
    if (result.canceled || !result.filePath) return { data: '已取消保存' };
    await atomicFile(result.filePath, await gatewayArchive(value));
    return { data: '配置已保存到 ' + result.filePath };
  }
  return { data: await manager.request(action, value, desktopAccess(owner)) };
}
export function shared(manager, action, input, ctx) {
  const operating = ['detect', 'verify', 'start', 'stop'].includes(action);
  if (operating && !ctx.access.control) fail(403, '需要检测与启停转发权限。');
  checkAccess(operating || reads.includes(action) || ctx.access.edit);
  return manager.request(action, input, {
    ...sharedAccess(ctx), routingDiscovery: ctx.access.edit && ctx.access.control, routingControl: ctx.access.control,
  });
}
