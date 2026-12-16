import { readFile } from 'node:fs/promises';
import { buildTool } from '../../scripts/build-tool.mjs';
import { root, readJson } from '../../scripts/descriptors.mjs';
export async function buildPlugin() {
  const files = await buildTool(root, await readJson(new URL('plugin.json', import.meta.url)));
  const read = (p) => readFile(new URL('../../node_modules/' + p, import.meta.url));
  files['worker.js'] = await read('@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js');
  files['duckdb.wasm'] = await read('@duckdb/duckdb-wasm/dist/duckdb-eh.wasm');
  files['licenses/duckdb-wasm.txt'] = await readFile(new URL('LICENSE.duckdb.txt', import.meta.url), 'utf8');
  files['licenses/apache-arrow-notice.txt'] = await read('apache-arrow/NOTICE.txt');
  return files;
}
