import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const binaries = {
  'win32-x64': ['win32-x64', ''],
  'darwin-arm64': ['darwin-x64+arm64', ''],
  'linux-x64': ['linux-x64', '.glibc', '.musl'],
  'linux-arm64': ['linux-arm64', '.armv8.glibc', '.armv8.musl'],
};
const moduleFile = path => new URL('../../node_modules/' + path, import.meta.url);
const text = async url => (await readFile(url, 'utf8')).replaceAll('\r\n', '\n');

export async function buildPlugin(target) {
  if (!Object.hasOwn(binaries, target)) throw Error('Unsupported serial driver platform');
  const [platform, ...variants] = binaries[target];
  const { outputFiles } = await build({
    absWorkingDir: fileURLToPath(new URL('../../', import.meta.url)),
    entryPoints: ['plugins/serial-driver/child.mjs'], format: 'cjs',
    platform: 'node', target: 'node22', bundle: true, write: false,
    external: ['./binding.node', './binding-musl.node'],
    plugins: [{
      name: 'packaged-serial-binding',
      setup(builder) {
        // Resolve only the bundled, target-specific binary. Never search the
        // user's working directory for a fallback native module.
        builder.onResolve({ filter: /^node-gyp-build$/ }, () => ({ path: 'binding', namespace: 'prebuilt' }));
        builder.onLoad({ filter: /.*/, namespace: 'prebuilt' }, () => ({
          contents: variants.length > 1
            ? "module.exports = () => process.report.getReport().header.glibcVersionRuntime ? require('./binding.node') : require('./binding-musl.node');"
            : "module.exports = () => require('./binding.node');",
        }));
      },
    }],
  });
  const files = {
    'server/driver.mjs': await text(new URL('driver.mjs', import.meta.url)),
    'server/serial.cjs': outputFiles[0].text,
  };
  for (const suffix of variants) {
    const path = '@serialport/bindings-cpp/prebuilds/' + platform + '/@serialport+bindings-cpp' + suffix + '.node';
    files[suffix.endsWith('.musl') ? 'server/binding-musl.node' : 'server/binding.node'] = await readFile(moduleFile(path));
  }
  const notices = ['bindings-cpp', 'stream', 'bindings-interface', 'parser-readline', 'parser-delimiter']
    .map(id => '@serialport/' + id + '/LICENSE');
  for (const source of [...notices, 'debug/LICENSE', 'ms/license.md', 'node-addon-api/LICENSE.md']) {
    const name = source.slice(0, source.lastIndexOf('/'));
    files['licenses/' + name + '.txt'] = await text(moduleFile(source));
  }
  return files;
}

export const requiredFiles = target => ['server/serial.cjs','server/binding.node', ...(target.startsWith('linux-') ? ['server/binding-musl.node'] : [])];
