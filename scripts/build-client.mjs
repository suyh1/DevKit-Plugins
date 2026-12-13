import { build } from 'esbuild';
import { root } from './descriptors.mjs';

export async function buildClient(id) {
  const result = await build({
    absWorkingDir: root, entryPoints: ['plugins/' + id + '/client/index.ts'],
    write: false, bundle: true, platform: 'browser', target: 'es2022', format: 'cjs',
    jsx: 'automatic', jsxImportSource: 'devkit:react', external: ['devkit:*'], metafile: true, legalComments: 'inline',
  });
  for (const output of Object.values(result.metafile.outputs)) {
    if (output.imports.some(entry => entry.kind !== 'require-call' || !entry.path.startsWith('devkit:')))
      throw Error('Unsupported client dependency in ' + id);
  }
  return `export function register(bindings) {
  const require = key => {
    if (!Object.hasOwn(bindings, key)) throw Error('Missing client binding ' + key);
    return bindings[key];
  };
  const module = { exports: {} };
${result.outputFiles[0].text}
  return module.exports;
}
`;
}
