import {setTimeout as pause} from 'node:timers/promises';
import JSZip from 'jszip';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export const json = value => JSON.stringify(value, null, 2) + '\n';
export function checkIdentity({ id, version }) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id) || id.length > 64 ||
      /^(catalog|catalog-v3|con|prn|aux|nul|com\d|lpt\d)$/.test(id)) throw new Error('Invalid plugin ID');
  if (typeof version !== 'string' || !/^[1-9]\d*\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version))
    throw new Error('Use a release version such as 1.0.0');
}

export async function writeOutput(destination, bytes) {
  await mkdir(path.dirname(destination), { recursive: true });
  const temporary = destination + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, bytes, { flag: 'wx' });
    // A Windows file scanner may briefly hold either archive after it is closed.
    for (let attempt=0;;attempt++) {
      try { await rename(temporary,destination); break; }
      catch(error) {
        if (process.platform!=='win32' || !['EBUSY','EPERM','EACCES'].includes(error.code) || attempt>=6) throw error;
        await pause(20*(2**attempt));
      }
    }
  } finally { await rm(temporary, { force: true }); }
}

export async function pack(output, manifest, files) {
  checkIdentity(manifest);
  const { id, version } = manifest;
  const archive = new JSZip();
  const names = new Set(['plugin.json']);
  for (const name of Object.keys(files)) {
    if (names.has(name.toLowerCase()) || name.length > 240 ||
        name.split('/').some(part => !/^[a-zA-Z0-9_@-][a-zA-Z0-9_.@-]*$/.test(part) ||
        part.endsWith('.') || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)))
      throw new Error('Unsafe or duplicate archive member: ' + name);
    names.add(name.toLowerCase());
  }
  const payload = { ...files, 'plugin.json': json(manifest) };
  const entries = Object.keys(payload).sort();
  if (entries.length > 150 || entries.reduce((n,k) => n + Buffer.byteLength(payload[k]), 0) > 160 * 1024 * 1024)
    throw new Error('Archive exceeds DevKit limits');
  for (const name of entries) {
    archive.file(name, payload[name], { date: new Date('2000-01-01T00:00:00Z'), createFolders: false,
      compression: name.endsWith('.gz') ? 'STORE' : 'DEFLATE' });
  }
  const bytes = await archive.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  if (bytes.length > 80 * 1024 * 1024) throw new Error('Plugin exceeds 80 MiB');
  const filename = id + '-' + version + '.devkit-plugin';
  await writeOutput(path.join(output, filename), bytes);
  return { id, version, filename, size: bytes.length, sha256: digest(bytes) };
}
