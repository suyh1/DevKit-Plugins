import { createProtocolLab } from './protocol-lab.mjs';
export * from './protocol-lab.mjs';
export async function desktop(manager,action,input,{owner,authorize}){
  if(action.startsWith('mqtt-')){
    authorize();
    return {data:await manager.mqtt(action,input,owner)};
  }
  return {data:await manager.request(action,input)};
}

export async function open({ directory, section, managers, plugins, roots }) {
  return createProtocolLab(directory, plugins);
}
