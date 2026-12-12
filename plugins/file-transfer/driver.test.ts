import { expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ftpFixture } from './fixture.mjs';
import { buildPlugin } from './build.mjs';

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
