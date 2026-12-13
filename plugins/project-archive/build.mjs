import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('./', import.meta.url));
const config = { root, configFile: false, publicDir: false, logLevel: 'error' };

export async function buildPlugin() {
  const ui = await build({
    ...config, define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    oxc: { jsx: { development: false } },
    build: {
      write: false, target: 'es2022',
      lib: { entry: 'src/ProjectArchive.tsx', name: 'ArchiveWorkspace', formats: ['iife'], cssFileName: 'ui' },
      rolldownOptions: {
        external: ['react', 'react/jsx-runtime', './archive-plugin-api'],
        output: { exports: 'default', codeSplitting: false,
          globals: id => id === 'react' ? 'React' : id === 'react/jsx-runtime' ? 'jsxRuntime' : 'host' },
      },
    },
  });
  const output = [ui].flat().flatMap(group => group.output);
  const js = output.find(asset => asset.type === 'chunk');
  const css = output.find(asset => asset.fileName === 'ui.css');
  if (!js || !css || output.length !== 2) throw Error('Missing project archive UI');
  const { output: [server] } = await build({
    ...config, build: {
      write: false, target: 'node24',
      rolldownOptions: {
        input: root + 'server/project-archive.mjs', external: /^node:/, preserveEntrySignatures: 'strict',
        output: { format: 'es', codeSplitting: false },
      },
    },
  });
  if (server.imports.some(id => !id.startsWith('node:')) || server.dynamicImports.length)
    throw Error('Unexpected project archive runtime dependency');
  const license = new URL('./LICENSE', import.meta.resolve('modern-tar/package.json'));
  return {
    'ui.js': (await readFile(new URL('./src/panel-entry.js', import.meta.url), 'utf8')) + 'export function createComponent(React, jsxRuntime, host) {\n' + js.code + '\nreturn ArchiveWorkspace;\n}\n',
    'ui.css': css.source,
    'server/project-archive.mjs': server.code,
    'licenses/modern-tar.txt': (await readFile(license, 'utf8')).replaceAll('\r\n', '\n'),
  };
}

export const requiredFiles = () => ['ui.css','server/project-archive.mjs'];
