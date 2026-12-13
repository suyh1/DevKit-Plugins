import { env, pipeline } from '@huggingface/transformers';
import { createSelector, type SearchAction } from './selection';
type SemanticRequest = { type: 'catalog'; actions?: SearchAction[]; phrases: string[][]; assets: string } | { type: 'query'; id: number; query: string };
type SemanticResponse = { id: number; scores?: number[]; selected?: number };
import { decodeActionVectors, scoreActionVectors } from './task-semantic-scoring';

async function loadCatalog(phrases: string[][], assets: string) {
  env.allowLocalModels = true;
  env.allowRemoteModels = false;
  env.localModelPath = assets;
  env.useBrowserCache = false;
  const wasm = env.backends.onnx.wasm!;
  wasm.numThreads = 1;
  wasm.proxy = false;
  wasm.wasmPaths = { mjs: new URL("ort.mjs", assets).href, wasm: new URL("ort.wasm", assets).href };
  const [encode, stored] = await Promise.all([
    pipeline('feature-extraction', 'bge-small-zh-v1.5', { dtype: 'q8', device: 'wasm', local_files_only: true }),
    fetch(new URL('action-vectors.json', assets)).then(async response => {
      if (!response.ok) throw new Error('无法载入搜索动作索引');
      return await response.json() as Record<string, string>;
    }),
  ]);
  // A newer host may add phrases without requiring a new model package.
  for (const phrase of new Set(phrases.flat())) {
    if (Object.hasOwn(stored, phrase)) continue;
    const result = await encode(phrase, { pooling: 'cls', normalize: true });
    const bytes = new Uint8Array((result.data as Float32Array).buffer, (result.data as Float32Array).byteOffset, (result.data as Float32Array).byteLength);
    stored[phrase] = btoa(String.fromCharCode(...bytes));
    result.dispose();
  }
  return { encode, vectors: decodeActionVectors(phrases, stored) };
}

let select: ReturnType<typeof createSelector> | undefined;
let catalog: Promise<Awaited<ReturnType<typeof loadCatalog>>> | undefined;
let previous = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<SemanticRequest>) => {
  if (data.type === 'catalog') {
    select = data.actions && createSelector(data.actions, data.phrases);
    catalog = loadCatalog(data.phrases, data.assets);
    void catalog.catch(() => {}); // Each queued query receives a failed response if initialization fails.
    return;
  }
  previous = previous.then(async () => {
    const response: SemanticResponse = { id: data.id };
    try {
      const { encode, vectors } = (await catalog)!;
      const result = await encode(data.query, { pooling: 'cls', normalize: true });
      const scores = scoreActionVectors(result.data as Float32Array, vectors);
      if (select) response.selected = select(data.query, scores);
      else response.scores = scores;
      result.dispose();
    } catch {
      // The synchronous task and catalog search stays available during a load failure.
    }
    self.postMessage(response);
  });
};
