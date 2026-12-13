import { build } from 'vite';
import { buildTool } from '../../scripts/build-tool.mjs';
import { root } from '../../scripts/descriptors.mjs';
import spec from './plugin.json' with { type: 'json' };
import { fileURLToPath } from 'node:url';

export async function buildPlugin() {
  const files = await buildTool(root, spec);
  // The private service imports the same portable generator as the desktop
  // worker. Only the Node entry may import HTTP and filesystem helpers.
  const { output } = await build({
    root, configFile: false, publicDir: false, logLevel: 'error',
    build: {
      ssr: fileURLToPath(new URL('server/mock-service.mjs', import.meta.url)),
      target: 'node24', write: false,
      rolldownOptions: { external: ['../tool.js'], output: { format: 'es', codeSplitting: false } },
    },
  });
  const [entry] = output;
  if (output.length !== 1 || entry.type !== 'chunk' || entry.imports.some(i => !i.startsWith('node:') && i !== '../tool.js'))
    throw Error('Unexpected dependency in the Mock service');
  return { ...files, 'package.json': '{"type":"module"}\n', 'server/mock-service.mjs': entry.code };
}

export const requiredFiles = () => ['server/mock-service.mjs','package.json'];
