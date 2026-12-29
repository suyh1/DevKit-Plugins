import { expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ftpFixture } from './fixture.mjs';
import { buildPlugin } from './build.mjs';
import { openFtp, useFtp } from './driver.mjs';

it.each([false, true])('opens nested directories, returns to parents and retries after errors (Unix LIST: %s)', async unix => {
  const ftp = await ftpFixture({ unix });
  const folder = '/incoming/图纸 type=DIR;';
  ftp.directories.add(folder);
  ftp.directories.add(folder + '/空目录');
  ftp.files.set(folder + '/说明.txt', Buffer.from('ok'));
  const session = await openFtp({ address: '127.0.0.1', port: ftp.port, user: 'reader' }, 'demo');
  const list = (path: string) => useFtp(session, 'file-list', { path });
  try {
    const root = await list('.');
    expect(root.entries[0]).toMatchObject({ kind: 'directory', path: '/incoming' });
    const incoming = await list(root.entries[0].path);
    expect(incoming.entries[0]).toMatchObject({ kind: 'directory', path: folder });
    const child = await list(incoming.entries[0].path);
    expect(child.entries[1]).toMatchObject({ kind: 'file', name: '说明.txt', size: 2 });
    if (!unix) expect(child.entries[1].modified).toBe(Date.UTC(2025, 1, 4, 10, 11, 12));
    expect((await list(child.entries[0].path)).entries).toEqual([]);
    await expect(list('/missing')).rejects.toThrow('550');
    expect((await list(child.parent)).entries).toEqual(incoming.entries);
  } finally { session.dispose(); await ftp.close(); }
});

it('can list all entries for paged browsing and folder transfers', async () => {
  const ftp = await ftpFixture();
  for (let i = 0; i < 1000; i++) ftp.files.set('/incoming/file-' + i, Buffer.alloc(0));
  const session = await openFtp({ address: '127.0.0.1', port: ftp.port, user: 'reader' }, 'demo');
  try {
    const partial = await useFtp(session, 'file-list', { path: '/incoming' });
    expect(partial.truncated).toBe(true);
    expect(partial.entries).toHaveLength(1000);
    const complete = await useFtp(session, 'file-list', { path: '/incoming', complete: true });
    expect(complete.truncated).toBe(false);
    expect(complete.entries).toHaveLength(1001);
  } finally { session.dispose(); await ftp.close(); }
});

it('creates and merges only directories, renames safely and removes only the selected tree', async () => {
  const ftp = await ftpFixture();
  const session = await openFtp({ address: '127.0.0.1', port: ftp.port, user: 'reader' }, 'demo');
  const folder = { path: '/incoming', name: '资料' };
  try {
    expect(await useFtp(session, 'file-mkdir', folder)).toBe('/incoming/资料');
    await expect(useFtp(session, 'file-mkdir', folder)).rejects.toThrow('同名');
    expect(await useFtp(session, 'file-mkdir', { ...folder, merge: true })).toBe('/incoming/资料');
    await expect(useFtp(session, 'file-mkdir', { ...folder, name: 'readme.txt', merge: true })).rejects.toThrow('同名');
    await useFtp(session, 'file-mkdir', { path: '/incoming/资料', name: '内容' });
    ftp.files.set('/incoming/资料/内容/info.txt', Buffer.from('item'));
    await expect(useFtp(session, 'file-rename', { ...folder, newName: 'readme.txt' })).rejects.toThrow('同名');
    await expect(useFtp(session, 'file-rename', { ...folder, newName: '../escape' })).rejects.toThrow('文件名');
    await useFtp(session, 'file-rename', { ...folder, newName: '已处理' });
    expect(ftp.files.has('/incoming/已处理/内容/info.txt')).toBe(true);
    await expect(useFtp(session, 'file-remove', { ...folder, name: '..' })).rejects.toThrow('文件名');
    await useFtp(session, 'file-remove', { ...folder, name: '已处理' });
    expect([...ftp.directories]).toEqual(['/', '/incoming']);
    expect([...ftp.files.keys()]).toEqual(['/incoming/readme.txt']);
  } finally { session.dispose(); await ftp.close(); }
});

it('handles queue conflicts, progress, failed replacement and cancellation without losing the original', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ftp-queue-'));
  let reject = true;
  const ftp = await ftpFixture({ rejectRename: (from: string) => reject && from.endsWith('.part') });
  const host = { address: '127.0.0.1', port: ftp.port, user: 'reader' };
  const session = { ...await openFtp(host, 'demo'), host };
  const file = path.join(dir, 'local.txt'), incoming = { path: '/incoming', name: 'readme.txt' };
  const remote = { path: '/incoming/readme.txt' };
  const controller = new AbortController();
  const bytes: number[] = [];
  const control = { signal: controller.signal, progress: (value: number) => bytes.push(value) };
  try {
    await writeFile(file, 'updated');
    await expect(useFtp(session, 'file-download', remote, file, control)).rejects.toMatchObject({ status: 409 });
    expect(await readFile(file, 'utf8')).toBe('updated');
    await expect(useFtp(session, 'file-upload', incoming, file, control)).rejects.toMatchObject({ status: 409 });
    await expect(useFtp(session, 'file-upload', { ...incoming, overwrite: true }, file, control)).rejects.toThrow('550');
    expect(ftp.files.get(remote.path).toString()).toBe('hello');
    reject = false;
    await useFtp(session, 'file-upload', { ...incoming, overwrite: true }, file, control);
    expect(bytes.at(-1)).toBe(7);
    expect(ftp.files.get(remote.path).toString()).toBe('updated');
    await useFtp(session, 'file-upload', { ...incoming, name: '新名称.txt' }, file, control);
    expect([...ftp.files.keys()].sort()).toEqual([remote.path, '/incoming/新名称.txt']);
    await writeFile(file, 'before');
    await useFtp(session, 'file-download', { ...remote, overwrite: true }, file, control);
    expect(await readFile(file, 'utf8')).toBe('updated');
    controller.abort();
    await expect(useFtp(session, 'file-download', remote, file, control)).rejects.toMatchObject({ name: 'AbortError' });
  } finally {
    session.dispose();
    await ftp.close();
    await rm(dir, { recursive: true, force: true });
  }
});

it('uses the bundled FTP client for passive downloads and non-overwriting uploads', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ftp-plugin-'));
  const ftp = await ftpFixture();
  let session;
  try {
    const name = path.join(dir, 'driver.mjs');
    await writeFile(name, (await buildPlugin())['server/driver.mjs']);
    const { openFtp, useFtp } = await import(/* @vite-ignore */ pathToFileURL(name).href);
    const host = { address:'127.0.0.1', port:ftp.port, user:'reader', startDirectory:'/incoming' };
    session = { ...await openFtp(host, 'demo'), host };
    expect(ftp.credentials()).toEqual(['reader','demo','/incoming']);
    const listing = await useFtp(session, 'file-list', {});
    const dest = path.join(dir, 'download.txt');
    await useFtp(session, 'file-download', listing.entries[0], dest);
    expect(await readFile(dest, 'utf8')).toBe('hello');
    await useFtp(session, 'file-upload', {}, dest);
    expect(ftp.files.get('/incoming/download.txt').toString()).toBe('hello');
    await expect(useFtp(session, 'file-upload', {}, dest)).rejects.toThrow('同名');
    await expect(useFtp(session, 'file-list', { path: '/bad\r\n' })).rejects.toThrow('路径');
  } finally {
    session?.dispose();
    await ftp.close();
    await rm(dir, { recursive:true, force:true });
  }
});

it.each(['completed-with-warning', 'needs-review'])('reports %s without scheduling a second FTP upload', async outcome => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ftp-review-'));
  const ftp = await ftpFixture({
    rejectRename: (_from: string, to: string) => outcome === 'needs-review' && to === '/incoming/readme.txt',
    rejectDelete: (file: string) => file.endsWith('.bak'),
  });
  const host = { address: '127.0.0.1', port: ftp.port, user: 'reader' };
  const session = { ...await openFtp(host, 'demo'), host };
  try {
    const destination = '/incoming/readme.txt';
    const input = { path: '/incoming', name: 'readme.txt', overwrite: true };
    const file = path.join(dir, 'updated.txt');
    await writeFile(file, 'updated');
    const result = await useFtp(session, 'file-upload', input, file);
    expect(result).toMatchObject({ name: input.name, outcome, destination });
    expect(result.backupPath).toMatch(/^\/incoming\/\.devkit-.*\.part\.bak$/);
    expect(ftp.files.get(result.backupPath)?.toString()).toBe('hello');
    expect([...ftp.files.keys()].some(file => file.endsWith('.part'))).toBe(false);
    if (outcome === 'needs-review') {
      expect(result.message).toContain('覆盖中断');
      expect(ftp.files.has(destination)).toBe(false);
    } else {
      expect(result.message).toContain('无需再次上传');
      expect(ftp.files.get(destination)?.toString()).toBe('updated');
    }
  } finally {
    session.dispose();
    await ftp.close();
    await rm(dir, { recursive: true, force: true });
  }
});
