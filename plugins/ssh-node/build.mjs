import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import pako from 'pako';
import { sshNodeCache, sshNodeRuntimes, sshNodeVersion } from './runtimes.mjs';
export { sshNodeVersion } from './runtimes.mjs';
export { stageSshNode, stageSshNode as prepare } from './stage.mjs';
export { runtimeFiles as buildPlugin };
export function runtimeInfo(target) {
  return { nodeVersion: sshNodeVersion, nodeSha256: sshNodeRuntimes[target].sha256 };
}

export async function runtimeFiles(target) {
  if (!Object.hasOwn(sshNodeRuntimes, target)) throw new Error('Unsupported SSH target: ' + target);
  const binary = gunzipSync(await readFile(path.join(sshNodeCache, target + '.gz')));
  return {
    'runtime.gz': pako.gzip(binary, { level: 6 }),
    LICENSE: await readFile(path.join(sshNodeCache, target + '.LICENSE')),
  };
}
