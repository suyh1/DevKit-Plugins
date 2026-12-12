import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export async function buildPlugin() {
  const { outputFiles } = await build({
    absWorkingDir: fileURLToPath(new URL('../../', import.meta.url)),
    entryPoints: ['plugins/file-transfer/driver.mjs'],
    platform: 'node', target: 'node22', format: 'esm', bundle: true, write: false,
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  });
  const license = await readFile(new URL('../../node_modules/basic-ftp/LICENSE.txt', import.meta.url), 'utf8');
  return { 'server/driver.mjs': outputFiles[0].text, 'licenses/basic-ftp.txt': license.replaceAll('\r\n', '\n') };
}
