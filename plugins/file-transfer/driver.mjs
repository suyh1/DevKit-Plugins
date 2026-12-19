import { createWriteStream } from 'node:fs';
import { rename, rm, stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { Client } from 'basic-ftp';

const webTransferLimit = 128 * 1024 * 1024;

const pendingRenames = new Set();
const validName = name => typeof name === 'string' && !!name && !['.', '..'].includes(name) && !/[\/\\\x00-\x1f\x7f]/.test(name);
function limited() {
  let size = 0;
  return new Transform({ transform(bytes, _encoding, done) {
    size += bytes.length;
    done(size > webTransferLimit ? Object.assign(new Error('网页单个文件最多 128 MiB。'), { status: 413 }) : null, bytes);
  } });
}
export async function openFtp(host, password) {
  const client = new Client(15000);
  let phase = '建立连接或登录';
  try {
    await client.access({ host: host.address, port: host.port, user: host.user, password: password || (host.user === 'anonymous' ? 'guest@' : ''),
      secure: host.ftpSecurity === 'implicit' ? 'implicit' : host.ftpSecurity === 'explicit' });
    phase = '打开起始目录';
    if (host.startDirectory) await client.cd(host.startDirectory);
    phase = '读取当前路径';
    const home = await client.pwd();
    return { client, home, connection: client.ftp.socket, dispose: () => client.close() };
  } catch (error) { client.close(); throw new Error(phase + '失败。' + error.message, {cause:error}); }
}
export async function useFtp(entry, action, value, file) {
  const { client, home } = entry;
  const requested = value?.path || '.';
  if (typeof requested !== 'string' || requested.length > 4096 || /[\x00-\x1f\x7f]/.test(requested)) throw new Error('FTP 路径无效。');
  const target = path.posix.resolve(home, requested);
  if (action === 'file-list') {
    const rows = (await client.list(target)).filter(item => validName(item.name))
      .sort((a,b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name));
    const entries = rows.slice(0,1000).map(item => ({
      name: item.name, path: path.posix.join(target, item.name), kind: item.isDirectory ? 'directory' : item.isFile ? 'file' : 'other', size: item.size,
    }));
    entry.recent = { directory: target, at: Date.now(),
      sizes: new Map(entries.filter(row => row.kind === 'file').map(row => [row.name,row.size])) };
    return { directory: target, parent: path.posix.dirname(target), entries, truncated: rows.length > 1000 };
  }
  if (!file) throw new Error('请选择本地文件。');
  const web = typeof file === 'object';
  const signal = web ? AbortSignal.any([AbortSignal.timeout(900000), file.signal]) : AbortSignal.timeout(900000);
  const abort = () => client.close();
  signal.throwIfAborted();
  signal.addEventListener('abort', abort, { once: true });
  try {
    if (action === 'file-download') {
      const name = path.posix.basename(target);
      if (web) {
        // A server without SIZE still enforces the hard limit through limited().
        let bytes = entry.noSize ? undefined : await client.size(target).catch(error => {
          if (![500, 502, 504].includes(error.code)) throw error;
          entry.noSize = true;
        });
        if (entry.noSize) {
          const parent = path.posix.dirname(target);
          if (entry.recent?.directory === parent && Date.now() - entry.recent.at < 10_000)
            bytes = entry.recent.sizes.get(name);
          if (bytes === undefined) {
            const info = (await client.list(parent)).find(item => item.name === name && item.isFile);
            if (!info) throw new Error('请选择远程普通文件。');
            bytes = info.size;
          }
        }
        if (bytes > webTransferLimit) throw Object.assign(new Error('网页单个文件最多 128 MiB。'), { status: 413 });
        const stream = limited();
        try { await Promise.all([client.downloadTo(stream, target), file.download(name, stream, signal)]); }
        finally { stream.destroy(); }
      } else {
        const temp = path.join(path.dirname(file), '.devkit-' + randomUUID() + '.part');
        try { await client.downloadTo(createWriteStream(temp, { flags: 'wx', mode: 0o600 }), target); await rename(temp, file); }
        finally { await rm(temp, { force: true }); }
      }
      return { name };
    }
    const name = web ? file.name : path.basename(file);
    if (!validName(name) || (!web && !(await stat(file)).isFile())) throw new Error('请选择普通文件。');
    const exists = async () => (await client.list(target)).some(item => item.name === name);
    if (await exists()) throw new Error('目标目录已有同名文件。');
    let published = false;
    const temp = path.posix.join(target, '.devkit-' + randomUUID() + '.part');
    try {
      if (web) {
        const stream = limited();
        try { await Promise.all([pipeline(file.input.iterator({ destroyOnReturn: false }), stream, { signal }), client.uploadFrom(stream, temp)]); }
        finally { stream.destroy(); }
      } else await client.uploadFrom(file, temp);
      const destination = path.posix.join(target, name);
      const key = JSON.stringify([entry.host.address, entry.host.port, destination]);
      if (pendingRenames.has(key)) throw new Error('同名文件正在上传。');
      pendingRenames.add(key);
      try {
        if (await exists()) throw new Error('目标目录已有同名文件。');
        await client.rename(temp, destination);
        published = true;
        entry.recent = undefined;
      } finally { pendingRenames.delete(key); }
    } finally { if (!published && !client.closed) await client.remove(temp, true).catch(() => {}); }
    return { name };
  } finally { signal.removeEventListener('abort', abort); }
}

export const sessionKind = 'files';
export const openSession = (host, { password }) => openFtp({ ...host.options, address:host.address, port:host.port, user:host.user }, password);
export const transferFile = useFtp;
