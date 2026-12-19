// The phrase cache is an optimization. The worker can embed newer host phrases itself.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { writeOutput, json } from '../../sdk/package.mjs';

const assets = path.join(import.meta.dirname, 'assets');
const file = path.join(assets, 'action-vectors.json');
const existing = JSON.parse(await readFile(file, 'utf8'));
const extend = process.argv[2] === '--extend';
const additions = extend ? JSON.parse(await readFile(process.argv[3], 'utf8')) : [];
if (!Array.isArray(additions) || additions.some(p => typeof p !== 'string' || !p.trim()))
  throw Error('Expected a JSON array of search phrases');
const phrases = extend ? [...new Set(additions)].filter(p => !Object.hasOwn(existing, p)) : Object.keys(existing);
if (process.argv[2] === '--check') {
  if (!phrases.length) throw new Error('Empty search index');
  for (const [phrase, vector] of Object.entries(existing)) {
    const bytes = Buffer.from(vector, 'base64');
    if (!phrase.trim() || bytes.length !== 512 * 4 || bytes.toString('base64') !== vector ||
        !new Float32Array(bytes.buffer, bytes.byteOffset, 512).every(Number.isFinite))
      throw new Error('Invalid embedding for ' + phrase);
  }
  console.log('Verified', phrases.length, 'cached phrases');
} else if (extend || process.argv[2] === '--rebuild') {
  const { pipeline, env } = await import('@huggingface/transformers');
  env.allowRemoteModels = false;
  env.useFSCache = false;
  env.localModelPath = assets;
  const encode = await pipeline('feature-extraction', 'bge-small-zh-v1.5', { dtype: 'q8', local_files_only: true });
  const vectors = Object.assign(Object.create(null), extend ? existing : {});
  try {
    for (const phrase of phrases) {
      const result = await encode(phrase, { pooling: 'cls', normalize: true });
      vectors[phrase] = Buffer.from(result.data.buffer, result.data.byteOffset, result.data.byteLength).toString('base64');
      result.dispose();
    }
    await writeOutput(file, json(vectors));
  } finally { await encode.dispose(); }
} else throw new Error('Choose --check, --rebuild or --extend phrases.json');
