import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { root } from '../../scripts/descriptors.mjs';
export async function buildPlugin() {
  const read = (path) => readFile(new URL('../../node_modules/' + path, import.meta.url));
  const langs = {};
  for (const lang of ['eng', 'chi_sim']) {
    langs[lang] = (
      await read('@tesseract.js-data/' + lang + '/4.0.0_best_int/' + lang + '.traineddata.gz')
    ).toString('base64');
  }
  const src = (
    await build({
      absWorkingDir: root,
      entryPoints: ['plugins/screenshot-ocr/tool.ts'],
      write: false,
      bundle: true,
      platform: 'browser',
      format: 'esm',
      target: 'es2022',
      minify: true,
    })
  ).outputFiles[0].text;
  const core = await read('tesseract.js-core/tesseract-core-lstm.wasm.js');
  return {
    'worker.js': core + '\nconst languageData=' + JSON.stringify(langs) + ';\n' + src,
    'tool.js': "import './worker.js';",
    'licenses/tesseract-core.txt': await read('tesseract.js-core/LICENSE'),
    'licenses/models.txt': await readFile(new URL('MODELS.txt', import.meta.url), 'utf8'),
  };
}
