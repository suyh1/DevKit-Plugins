import { readFile } from 'node:fs/promises';
import { buildTool } from '../../scripts/build-tool.mjs';
import { root, readJson } from '../../scripts/descriptors.mjs';
export async function buildPlugin() {
  const files = await buildTool(root, await readJson(new URL('plugin.json', import.meta.url)));
  const load = (path) => readFile(new URL('../../node_modules/' + path, import.meta.url), 'utf8');
  files['licenses/tslib.txt'] = await load('pdf-lib/node_modules/tslib/LICENSE.txt');
  files['preview.mjs'] = await load('pdfjs-dist/build/pdf.min.mjs');
  files['pdf.worker.mjs'] = await load('pdfjs-dist/build/pdf.worker.min.mjs');
  return files;
}
