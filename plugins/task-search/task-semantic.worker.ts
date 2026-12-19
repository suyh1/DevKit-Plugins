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
  const started = performance.now();
  const [encode, stored] = await Promise.all([
    pipeline('feature-extraction', 'bge-small-zh-v1.5', { dtype: 'q8', device: 'wasm', local_files_only: true }).then(model => {
      performance.measure('task-search.model', { start: started });
      return model;
    }),
    fetch(new URL('action-vectors.json', assets)).then(async response => {
      if (!response.ok) throw new Error('无法载入搜索动作索引');
      const vectors = await response.json() as Record<string, string>;
      performance.measure('task-search.index', { start: started });
      return vectors;
    }),
  ]);
  // A newer host or an extra provider may add phrases. Batch only misses,
  // keeping padding and temporary tensors small on low-memory devices.
  const missing = [...new Set(phrases.flat())].filter(phrase => !Object.hasOwn(stored, phrase));
  Object.setPrototypeOf(stored, null);
  for (let offset = 0; offset < missing.length; offset += 8) {
    const batch = missing.slice(offset, offset + 8);
    const result = await encode(batch, { pooling: 'cls', normalize: true });
    try {
      const data = result.data as Float32Array;
      if (data.length !== batch.length * 512) throw Error('搜索模型维度不匹配');
      for (let i = 0; i < batch.length; i++) {
        const bytes = new Uint8Array(data.buffer, data.byteOffset + i * 2048, 2048);
        stored[batch[i]] = btoa(String.fromCharCode(...bytes));
      }
    } finally {
      result.dispose();
    }
  }
  return { encode, vectors: decodeActionVectors(phrases, stored) };
}

let select: ReturnType<typeof createSelector> | undefined;
let catalog: Promise<Awaited<ReturnType<typeof loadCatalog>>> | undefined;
let previous = Promise.resolve();
let generation = 0, measured = false;
self.onmessage = ({ data }: MessageEvent<SemanticRequest>) => {
  if (data.type === 'catalog') {
    generation++;
    measured = false;
    const prior = catalog;
    void previous.then(async () => { if (prior) await (await prior).encode.dispose(); }).catch(() => {});
    select = data.actions && createSelector(data.actions, data.phrases);
    catalog = loadCatalog(data.phrases, data.assets);
    void catalog.catch(() => {}); // Each queued query receives a failed response if initialization fails.
    return;
  }
  const version = generation;
  previous = previous.then(async () => {
    const response: SemanticResponse = { id: data.id };
    try {
      if (version !== generation || !catalog) return;
      const { encode, vectors } = await catalog;
      if (version !== generation) return;
      const start = performance.now();
      const result = await encode(data.query, { pooling: 'cls', normalize: true });
      try {
        if (version !== generation) return;
        if (!measured) {
          performance.measure('task-search.first-inference', { start });
          measured = true;
        }
        const scores = scoreActionVectors(result.data as Float32Array, vectors);
        if (select) response.selected = select(data.query, scores);
        else response.scores = scores;
      } finally {
        result.dispose();
      }
    } catch {
      // The synchronous task and catalog search stays available during a load failure.
    } finally {
      self.postMessage(version === generation ? response : { id: data.id });
    }
  });
};
