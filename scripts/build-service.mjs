import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { root } from './descriptors.mjs';

// A service is one private ES module. The signed digest covers all executable
// bytes. Each registration gets its own closure, including the host bindings.
export async function buildService(id) {
  const result = await build({
    absWorkingDir: root, entryPoints: ['plugins/' + id + '/service/index.mjs'],
    write: false, bundle: true, platform: 'node', target: 'node24', format: 'cjs',
    external: ['devkit:service'], metafile: true, legalComments: 'inline',
  });
  for (const output of Object.values(result.metafile.outputs)) {
    for (const entry of output.imports) {
      if (entry.kind !== 'require-call' || !(entry.path.startsWith('node:') || entry.path === 'devkit:service'))
        throw Error('Unsupported host dependency in ' + id + ': ' + entry.path);
    }
  }
  const source = `export function register(api) {
  const require = name => {
    if (name === 'devkit:service') return api;
    if (name.startsWith('node:')) return process.getBuiltinModule(name);
    throw Error('Unknown service dependency');
  };
  const module = { exports: {} };
${result.outputFiles[0].text}
  return module.exports;
}
`;
  return { source, digest: createHash('sha256').update(source).digest('hex') };
}
