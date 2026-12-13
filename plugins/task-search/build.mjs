import { build } from 'vite';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { digest } from '../../sdk/package.mjs';

const model = 'bge-small-zh-v1.5/';
export const searchFiles = ['worker.js', 'ort.mjs', 'ort.wasm', 'action-vectors.json', 'task-search.txt',
  ...['config.json','tokenizer_config.json','tokenizer.json','onnx/model_quantized.onnx','LICENSE.txt'].map(file => model + file)];

export { buildSearch as buildPlugin };
export async function buildSearch() {
  const here = import.meta.dirname;
  const ort = path.resolve(here, '../../node_modules/onnxruntime-web/dist');
  const { output } = await build({
    root: here, configFile: false, publicDir: false, logLevel: 'error',
    resolve: { alias: [{ find: /^onnxruntime-web$/, replacement: path.join(ort,'ort.wasm.min.mjs') }] },
    build: { target: 'es2022', write: false, rolldownOptions: {
      input: path.join(here, 'task-semantic.worker.ts'), output: { codeSplitting: false },
    } },
  });
  if (output.length !== 1 || output[0].type !== 'chunk') throw new Error('Unexpected search worker output');
  const files = { 'worker.js': output[0].code };
  for (const name of searchFiles.slice(1)) {
    const source = name.startsWith('ort.') ? path.join(ort, name.replace('ort.', 'ort-wasm-simd-threaded.'))
      : path.join(here, name === 'task-search.txt' ? '' : 'assets', name);
    files[name] = await readFile(source);
    if (/\.(txt|json)$/.test(name)) files[name] = files[name].toString('utf8').replaceAll('\r\n','\n');
  }
  if (digest(files[model + 'onnx/model_quantized.onnx']) !== '15b717c382bcb518ba457b93ea6850ede7f4f1cd8937454aa06972366cd19bcc')
    throw new Error('Unexpected search model');
  return files;
}

export const requiredFiles = () => searchFiles;
