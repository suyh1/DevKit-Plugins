import { constants, createWriteStream } from 'node:fs';
import { copyFile, link, lstat, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { Client } from 'basic-ftp';

const webTransferLimit = 128 * 1024 * 1024;

const pendingRenames = new Set();
const validName = name => typeof name === 'string' && !!name && !['.', '..'].includes(name) && !/[\/\\\x00-\x1f\x7f]/.test(name);
const conflict = () => Object.assign(new Error('目标已有同名文件。'), { status: 409 });
function child(directory, name) {
  if (!validName(name)) throw new Error('文件名无效。');
  return path.posix.join(directory, name);
}
function limited() {
  let size = 0;
  return new Transform({ transform(bytes, _encoding, done) {
    size += bytes.length;
    done(size > webTransferLimit ? Object.assign(new Error('网页单个文件最多 128 MiB。'), { status: 413 }) : null, bytes);
  } });
}
export async function openFtp(host, password) {
  const client = new Client(15000);
  // MLSD type values are case insensitive. Only normalize facts before the
  // first space, never filenames (which can themselves contain "type=DIR;").
  const parse = client.parseList;
  client.parseList = raw => parse(raw.replace(/^((?:[^\s;=]+=[^\s;]*;)*type=)(file|dir|cdir|pdir)(?=;| )/gim,
    (_, prefix, type) => prefix + type.toLowerCase()));
  let phase = '建立连接或登录';
  try {
    await client.access({ host: host.address, port: host.port, user: host.user, password: password || (host.user === 'anonymous' ? 'guest@' : ''),
      secure: host.ftpSecurity === 'implicit' ? 'implicit' : host.ftpSecurity === 'explicit' });
    phase = '打开起始目录';
    if (host.startDirectory) await client.cd(host.startDirectory);
    phase = '读取当前路径';
    const home = (await client.pwd()).replaceAll('\\', '/');
    return { client, home, connection: client.ftp.socket, dispose: () => client.close() };
  } catch (error) { client.close(); throw new Error(phase + '失败。' + error.message, {cause:error}); }
}
// Some servers accept LIST or MLSD but ignore a path argument. CWD also
// reports access failures instead of showing an apparently empty directory.
async function readDirectory(client, directory) {
  await client.cd(directory);
  return client.list();
}

async function removeEntry(client, parent, item) {
  const target = child(parent, item.name);
  if (item.isFile || item.isSymbolicLink) return client.remove(target);
  if (!item.isDirectory) throw new Error('无法确定文件类型，已停止删除：' + target);
  const contents = await readDirectory(client, target);
  for (const nested of contents) await removeEntry(client, target, nested);
  await client.cd(parent);
  return client.removeEmptyDir(target);
}

async function editDirectory(client, parent, action, value) {
  const target = child(parent, value.name);
  const rows = await readDirectory(client, parent);
  const item = rows.find(row => row.name === value.name);
  if (action === 'file-mkdir') {
    if (item && !(value.merge === true && item.isDirectory)) throw new Error('目录中已有同名项目。');
    if (!item) await client.send('MKD ' + target);
    return target;
  }
  if (!item) throw new Error('目标已变化，请刷新目录。');
  if (action === 'file-rename') {
    const destination = child(parent, value.newName);
    if (rows.some(row => row.name === value.newName)) throw conflict();
    await client.rename(target, destination);
  } else await removeEntry(client, parent, item);
  return true;
}

async function saveDownload(client, target, file, signal, overwrite) {
  const existing = await lstat(file).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (existing && (!overwrite || !existing.isFile())) throw conflict();
  const temp = path.join(path.dirname(file), '.devkit-' + randomUUID() + '.part');
  try {
    await client.downloadTo(createWriteStream(temp, { flags: 'wx', mode: 0o600 }), target);
    signal.throwIfAborted();
    if (overwrite) await rename(temp, file);
    else {
      // A file may have appeared since the first check. Publish without replacing it.
      await link(temp, file).catch(error => {
        if (!['ENOTSUP', 'EOPNOTSUPP', 'EPERM'].includes(error.code)) throw error;
        return copyFile(temp, file, constants.COPYFILE_EXCL);
      });
    }
  } catch (error) {
    if (error.code === 'EEXIST') throw conflict();
    throw error;
  } finally { await rm(temp, { force: true }); }
}

async function publishUpload(client, temp, destination, replace) {
  if (!replace) {
    await client.rename(temp, destination);
    return;
  }
  // RNTO does not replace existing files on every server.
  const backup = temp + '.bak';
  await client.rename(destination, backup);
  try { await client.rename(temp, destination); }
  catch (error) {
    try { await client.rename(backup, destination); }
    catch {
      return {
        outcome: 'needs-review', destination, backupPath: backup,
        message: '覆盖中断，无法确认已恢复原文件。请刷新目录，核对目标和备份后再操作。',
      };
    }
    throw error;
  }
  // The new file is already live. Never turn cleanup failure into a failed
  // upload that a batch retry would replace a second time.
  try { await client.remove(backup); }
  catch {
    return {
      outcome: 'completed-with-warning', destination, backupPath: backup,
      message: '文件已上传，原文件备份待清理。请核对目标和备份，无需再次上传。',
    };
  }
}

export async function useFtp(entry, action, value, file, control) {
  const { client, home } = entry;
  const requested = value?.path || '.';
  if (typeof requested !== 'string' || requested.length > 4096 || /[\x00-\x1f\x7f]/.test(requested)) throw new Error('FTP 路径无效。');
  const target = path.posix.resolve('/', home, requested);
  if (action === 'file-list') {
    const rows = (await readDirectory(client, target)).filter(item => validName(item.name))
      .sort((a,b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name));
    const entries = (value?.complete === true ? rows : rows.slice(0, 1000)).map(item => ({
      name: item.name, path: path.posix.join(target, item.name), kind: item.isDirectory ? 'directory' : item.isFile ? 'file' : 'other', size: item.size,
      modified: item.modifiedAt?.getTime(),
    }));
    entry.recent = { directory: target, at: Date.now(),
      sizes: new Map(entries.filter(row => row.kind === 'file').map(row => [row.name,row.size])) };
    return { directory: target, parent: path.posix.dirname(target), entries, truncated: rows.length > entries.length };
  }
  if (['file-mkdir', 'file-rename', 'file-remove'].includes(action)) {
    entry.recent = undefined;
    return editDirectory(client, target, action, value);
  }
  if (!['file-upload', 'file-download'].includes(action)) throw new Error('不支持此文件操作。');
  if (!file) throw new Error('请选择本地文件。');
  const web = typeof file === 'object';
  const signal = AbortSignal.any([AbortSignal.timeout(900000), file.signal, control?.signal].filter(Boolean));
  const abort = () => client.close();
  signal.throwIfAborted();
  signal.addEventListener('abort', abort, { once: true });
  if (control) client.trackProgress(({ type, bytes }) => { if (type !== 'list') control.progress(bytes); });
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
            const info = (await readDirectory(client, parent)).find(item => item.name === name && item.isFile);
            if (!info) throw new Error('请选择远程普通文件。');
            bytes = info.size;
          }
        }
        if (bytes > webTransferLimit) throw Object.assign(new Error('网页单个文件最多 128 MiB。'), { status: 413 });
        const stream = limited();
        try { await Promise.all([client.downloadTo(stream, target), file.download(name, stream, signal)]); }
        finally { stream.destroy(); }
      } else {
        // The legacy save dialog confirms replacement itself.
        await saveDownload(client, target, file, signal, !control || value.overwrite === true);
      }
      return { name };
    }
    const name = web ? file.name : value.name ?? path.basename(file);
    if (!validName(name) || (!web && !(await lstat(file)).isFile())) throw new Error('请选择普通文件。');
    const checkDestination = async () => {
      const existing = (await readDirectory(client, target)).find(item => item.name === name);
      if (existing && (value.overwrite !== true || !existing.isFile)) throw conflict();
      return !!existing;
    };
    const replace = await checkDestination();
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
        if (await checkDestination() !== replace) throw conflict();
        signal.throwIfAborted();
        signal.removeEventListener('abort', abort);
        const receipt = await publishUpload(client, temp, destination, replace);
        published = receipt?.outcome !== 'needs-review';
        entry.recent = undefined;
        return { name, ...receipt };
      } finally { pendingRenames.delete(key); }
    } finally { if (!published && !client.closed) await client.remove(temp, true).catch(() => {}); }
  } finally {
    if (control) client.trackProgress();
    signal.removeEventListener('abort', abort);
  }
}

export const sessionKind = 'files';
export const fileWorkbench = true;
export const openSession = (host, { password }) => openFtp({ ...host.options, address:host.address, port:host.port, user:host.user }, password);
export const transferFile = useFtp;
