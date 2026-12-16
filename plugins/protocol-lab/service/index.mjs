import { createProtocolLab } from './protocol-lab.mjs';
export * from './protocol-lab.mjs';
export async function desktop(manager,action,input,{owner,authorize}){
  if (action.startsWith('mqtt-')) {
    if (typeof authorize !== 'function' || !Number.isSafeInteger(owner) || owner <= 0)
      throw Error('仅允许桌面会话操作。');
    return {data: await manager.mqtt(action, input, owner, authorize)};
  }
  return {data:await manager.request(action,input)};
}

export async function open({ directory, section, managers, plugins, roots }) {
  return createProtocolLab(directory, plugins);
}
