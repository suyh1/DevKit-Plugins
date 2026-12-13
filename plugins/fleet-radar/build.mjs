import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { buildWorkspace } from '../../scripts/build-workspace.mjs';
import { readJson } from '../../scripts/descriptors.mjs';
import { digest } from '../../sdk/package.mjs';

export async function buildPlugin() {
  const spec = await readJson(new URL('./plugin.json',import.meta.url));
  const { outputFiles } = await build({
    absWorkingDir: fileURLToPath(new URL('./service/',import.meta.url)),
    entryPoints:['remote.mjs'], write:false, bundle:true, platform:'node',
    format:'esm', target:'node24', legalComments:'inline',
  });
  const source = outputFiles[0].text;
  return { ...await buildWorkspace(spec), [`server/ssh-inventory-${digest(source)}.mjs`]:source };
}
