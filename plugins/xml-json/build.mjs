import { readFile } from 'node:fs/promises';
import { buildTool } from '../../scripts/build-tool.mjs';
import { root, readJson } from '../../scripts/descriptors.mjs';
export async function buildPlugin() {
  const files = await buildTool(root, await readJson(new URL('plugin.json', import.meta.url)));
  // The npm package does not ship the license file. Retain the complete upstream notice.
  files['licenses/saxes.txt'] = await readFile(new URL('LICENSE.saxes.txt', import.meta.url), 'utf8');
  return files;
}
