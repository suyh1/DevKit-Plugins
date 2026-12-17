import contract from './workspace-exports.json' with { type: 'json' };
import { build } from 'esbuild';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { root } from './descriptors.mjs';

// The host owns React, design primitives, storage and authorization. Only named
// imports from the workspace ABI are supplied by the renderer. No runtime eval.
export async function buildWorkspace(spec) {
  const dir = path.join(root, 'plugins', spec.id);
  const imports = new Set();
  const expose = ({ path }) => ({ path, namespace: 'host' });
  const { outputFiles, metafile } = await build({
    absWorkingDir: root, write: false, bundle: true, target: 'es2022', platform: 'browser',
    format: 'esm', jsx: 'automatic', legalComments: 'inline', minify: true, metafile: true,
    define: { 'process.env.NODE_ENV': '"production"' }, outfile: 'ui.js',
    stdin: {
      contents: spec.components.map(name => 'import ' + name + ' from "./' + name + '";').join('\n') + '\n__devkitDeliver({' + spec.components.join(',') + '});',
      resolveDir: path.join(dir, 'src'), loader: 'tsx',
    },
    plugins: [{ name:'workspace-api', setup(builder) {
      // Adding even an unused declaration changes esbuild's minified names.
      // Keep the original files module byte-stable for existing signed clients.
      builder.onResolve({ filter: /^devkit:v1\/files$/ }, async args => {
        const source = await readFile(args.importer, 'utf8');
        const capture = /\bcaptureRegion\b/.test(source);
        return { ...expose(args), suffix: capture ? '?captureRegion' : '' };
      });
      builder.onResolve({ filter: /^(?:react(?:-dom|\/jsx-runtime)?|devkit:.*)$/ }, args => {
        if (!Object.hasOwn(contract, args.path)) throw Error('Undeclared workspace binding ' + args.path);
        return expose(args);
      });
      builder.onLoad({filter: /.*/, namespace:'host'}, ({ path: name, suffix }) => {
        imports.add(name);
        // Preserve ESM default identity. A CommonJS wrapper can turn React
        // components into a namespace object when the package is type=module.
        const mod = '__devkitHost[' + JSON.stringify(name) + ']';
        const keys = contract[name].filter(key => key !== 'captureRegion' || suffix === '?captureRegion');
        const contents = keys.map(key => key === 'default'
          ? 'export default ' + mod + '.default;'
          : 'export const ' + key + ' = ' + mod + '.' + key + ';').join('\n');
        return { contents };
      });
      builder.onResolve({ filter: /^\.\.?\// }, args => {
        if (!args.resolveDir.startsWith(dir + path.sep)) return;
        const file = path.resolve(args.resolveDir, args.path);
        if (['', '.js', '.ts', '.tsx'].some(ext => existsSync(file + ext))) return;
        throw Error('Unresolved workspace import ' + args.path);
      });
    }}],
  });
  const assets = {};
  const licenses = new Set();
  for (const input of Object.keys(metafile.inputs)) {
    const pkg = input.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1];
    if (pkg) licenses.add(pkg);
  }
  for (const pkg of [...licenses].sort()) {
    const folder = path.join(root, 'node_modules', pkg);
    const license = (await readdir(folder)).find(file => /^license(?:-mit)?(?:\.(?:txt|md))?$/i.test(file));
    if (!license) throw Error('Missing license for ' + pkg);
    assets['licenses/' + pkg + '.txt'] = (await readFile(path.join(folder, license), 'utf8')).replaceAll('\r\n','\n');
  }
  for (const [name, file] of Object.entries(spec.licenses ?? {})) {
    if (!/^[a-z0-9-]+$/.test(name) || !/^[a-z0-9-]+\.(?:md|txt)$/i.test(file)) throw Error('Invalid workspace license ' + name);
    assets['licenses/' + name + '.txt'] = (await readFile(path.join(dir, file), 'utf8')).replaceAll('\r\n','\n');
  }
  for (const file of outputFiles) {
    if (file.path.endsWith('.css')) { assets['ui.css'] = file.text; continue; }
    if (metafile.outputs['ui.js'].imports.length || metafile.outputs['ui.js'].exports.length)
      throw Error('Workspace must be self-contained: ' + spec.id);
    assets['ui.js'] = 'export const bindings = ' + JSON.stringify([...imports].sort()) +
      ';\nexport async function createWorkspace(__devkitHost) {\nlet components; const __devkitDeliver = value => { components = value; };\n' +
      file.text + '\nreturn components;\n}\n';
  }
  return assets;
}

export const bindings = Object.keys(contract);
