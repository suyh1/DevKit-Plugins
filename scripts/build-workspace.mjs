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
  const expose = ({ path }) => ({ path: path + '.cjs', namespace: 'host' });
  const { outputFiles, metafile } = await build({
    absWorkingDir: root, write: false, bundle: true, target: 'es2022', platform: 'browser',
    format: 'esm', jsx: 'automatic', legalComments: 'inline', minify: true, metafile: true,
    define: { 'process.env.NODE_ENV': '"production"' }, outfile: 'ui.js',
    stdin: {
      contents: spec.components.map(name => 'import ' +
        (['RelayWorkspace', 'ScreenshotBoard'].includes(name) ? '{ ' + name + ' }' : name) +
        ' from "./' + name + '";').join('\n') + '\n__devkitDeliver({' + spec.components.join(',') + '});',
      resolveDir: path.join(dir, 'src'), loader: 'tsx',
    },
    plugins: [{ name:'workspace-api', setup(builder) {
      builder.onResolve({ filter: /^(?:react(?:-dom|\/jsx-runtime)?|@codemirror\/view)$/ }, expose);
      builder.onLoad({filter: /.*/, namespace:'host'}, ({ path: file }) => {
        const name = file.slice(0, -4);
        imports.add(name);
        return { contents: 'module.exports = { __esModule:true, ...__devkitHost[' + JSON.stringify(name) + '] };' };
      });
      builder.onResolve({ filter: /^\.\.?\// }, args => {
        if (!args.resolveDir.startsWith(dir + path.sep)) return;
        const file = path.resolve(args.resolveDir, args.path);
        if (['', '.js', '.ts', '.tsx'].some(ext => existsSync(file + ext))) return;
        if (!bindings.includes(args.path)) throw Error('Undeclared workspace binding ' + args.path);
        return expose(args);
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
  if (spec.id === 'remote-desktop') assets['licenses/guacamole.txt'] = (await readFile(path.join(dir,'guacamole-LICENSE.md'),'utf8')).replaceAll('\r\n','\n');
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

export const bindings = [
  './Confirmation','./FloatingDetails','./Motion','./SegmentedControl','./Skeleton','./TextControl',
  './project-components','./useNarrowWorkspace','./useDirectoryDetail','./workspace-links','./workspace-remote',
  './related-workspaces','./files','./motion-primitives','./tool-card-motion','./useInputSeed','./SessionDock',
  './SessionClipboard','./remote-clipboard','./CodeEditor','./ResultPager','./FileMeta','./ToastStack',
  './JsonViewer','./PathSummary','./OpsEditor','./audit-labels','./catalog','./result-model','./tools',
  './analysis/tabular','./developer','./knowledge-language','./knowledge-api','./git-api','./ops-api',
  './project-api','./collab-api','./lan-api','../shared/routing-profiles.mjs','../shared/file-timestamp.mjs',
  '../shared/sharing.mjs',
];
