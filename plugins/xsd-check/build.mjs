import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { root } from '../../scripts/descriptors.mjs';

export async function buildPlugin() {
  const entry = await build({
    absWorkingDir: root,
    entryPoints: ['plugins/xsd-check/tool.ts'],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    define: { 'globalThis.process': 'undefined', process: 'undefined' },
    plugins: [
      {
        name: 'xml-memory-limit',
        setup(b) {
          b.onLoad({ filter: /libxml2raw\.mjs$/ }, async (args) => {
            const src = await readFile(args.path, 'utf8');
            if (src.split('WebAssembly.instantiate(').length !== 2)
              throw Error('Unexpected libxml2-wasm loader');
            const limit = await readFile(new URL('limit.mjs', import.meta.url), 'utf8');
            return {
              loader: 'js',
              contents: limit + '\n' + src.replace('WebAssembly.instantiate(', 'boundedInstantiate('),
            };
          });
        },
      },
    ],
  });
  // Queue the first message while the embedded Wasm module initializes.
  const code =
    'const early=[]; self.onmessage=e=>early.push(e);\n' +
    entry.outputFiles[0].text +
    '\nfor(const e of early)self.onmessage(e);';
  const files = { 'tool.js': code, 'worker.js': code };
  for (const name of ['LICENSE', 'LICENSE.libxml2'])
    files['licenses/' + name + '.txt'] = await readFile(
      new URL('../../node_modules/libxml2-wasm/' + name, import.meta.url),
      'utf8',
    );
  return files;
}
