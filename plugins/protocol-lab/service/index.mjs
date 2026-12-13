import { createProtocolLab } from './protocol-lab.mjs';
export * from './protocol-lab.mjs';

export async function open({ directory, section, managers, plugins, roots }) {
  return createProtocolLab(directory, plugins);
}
