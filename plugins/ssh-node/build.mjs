import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import pako from 'pako';
import { sshNodeCache, sshNodeRuntimes } from './runtimes.mjs';
export { sshNodeVersion } from './runtimes.mjs';
export { stageSshNode } from './stage.mjs';

export async function runtimeFiles(target) {
  if (!Object.hasOwn(sshNodeRuntimes, target)) throw new Error('Unsupported SSH target: ' + target);
  const binary = gunzipSync(await readFile(path.join(sshNodeCache, target + '.gz')));
  return {
    'runtime.gz': pako.gzip(binary, { level: 6 }),
    LICENSE: await readFile(path.join(sshNodeCache, target + '.LICENSE')),
  };
}
