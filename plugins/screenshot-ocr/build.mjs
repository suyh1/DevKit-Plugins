import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import protobuf from 'protobufjs';
import { root } from '../../scripts/descriptors.mjs';
import { digest } from '../../sdk/package.mjs';

const models = {
  det: ['ch_PP-OCRv5_det_mobile', '4d97c44a20d30a81aad087d6a396b08f786c4635742afc391f6621f5c6ae78ae'],
  ch: ['ch_PP-OCRv5_rec_mobile', '5825fc7ebf84ae7a412be049820b4d86d77620f204a041697b0494669b1742c5'],
  en: ['en_PP-OCRv5_rec_mobile', 'c3461add59bb4323ecba96a492ab75e06dda42467c9e3d0c18db5d1d21924be8'],
};

export async function buildPlugin() {
  const read = (file) => readFile(new URL(file, import.meta.url));
  const license = async (file) => (await read(file)).toString('utf8').replaceAll('\r\n', '\n');
  // ONNX ModelProto.metadata_props contains RapidOCR's character table in training order.
  const model = protobuf
    .parse('message ModelProto { map<string,string> metadata = 14; }')
    .root.lookupType('ModelProto');
  const dictionaries = {};
  const files = {};
  for (const [id, [name, sha]] of Object.entries(models)) {
    const bytes = await read('models/' + name + '.onnx');
    if (digest(bytes) !== sha) throw Error('Unexpected OCR model: ' + name);
    files[id + '.onnx'] = bytes;
    if (id !== 'det') {
      const chars = model.decode(bytes).metadata.character.trimEnd().split('\n');
      dictionaries[id] = ['', ...chars, ' ']; // CTC blank and space
    }
  }
  const worker = await build({
    absWorkingDir: root,
    entryPoints: ['plugins/screenshot-ocr/tool.ts'],
    write: false,
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    minify: true,
    define: { OCR_DICTIONARIES: JSON.stringify(dictionaries) },
  });
  return {
    ...files,
    'worker.js': worker.outputFiles[0].text,
    'tool.js': "import './worker.js';",
    'ort.mjs': await read('../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs'),
    'ort.wasm': await read('../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'),
    'licenses/onnxruntime.txt': await license('ONNX-LICENSE.txt'),
    'licenses/paddleocr.txt': await license('PADDLE-LICENSE.txt'),
    'licenses/models.txt': await license('MODELS.txt'),
  };
}
