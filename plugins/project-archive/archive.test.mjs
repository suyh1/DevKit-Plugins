import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rename, rm, rmdir, realpath, stat, unlink, open } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { gunzipSync } from 'node:zlib';
import { unpackTar } from 'modern-tar';
import { ZipWriter, SplitDataWriter } from '@zip.js/zip.js';
import { ZipFile } from 'yazl';
import { remoteDirectory } from './server/archive-source.mjs';
import { saveArchiveOutput } from './server/archive-output.mjs';
import { createProjectArchive } from './server/project-archive.mjs';
import { randomUUID } from 'node:crypto';

const sshCall = (target, method, ...args) => new Promise((resolve, reject) =>
  target[method](...args, (error, result) => error ? reject(error) : resolve(result)));

test('portable folder names and remote paths', () => {
  assert.equal(remoteDirectory('C:\\Work Files\\code', 'win32'), '/C:/Work Files/code');
  assert.equal(remoteDirectory('/Users/开发/code', 'darwin'), '/Users/开发/code');
  assert.throws(() => remoteDirectory('/foo/../bar', 'linux'));
});

test('archives only approved files and refuses other visitors access to products', async t => {
  const parent = await realpath(await mkdtemp(path.join(os.tmpdir(), 'devkit-project-archive-')));
  const config = path.join(parent, 'config');
  const source = path.join(parent, 'app');
  await mkdir(config);
  await mkdir(path.join(source, 'dist'), { recursive: true });
  await writeFile(path.join(source, '.env'), 'secret');
  await writeFile(path.join(source, 'dist', 'ignored.js'), 'generated');
  await writeFile(path.join(source, 'main.js'), 'export default 1;');
  const service = await createProjectArchive(config, undefined, {
    configGroup: async (dir, name) => {
      const folder = path.join(dir, name);
      await mkdir(folder, { recursive: true });
      return folder;
    },
    atomicFile: writeFile, localFileTimestamp: () => '20261212123000',
    isInside: (dir, file) => file === dir || file.startsWith(dir + path.sep),
    openSharedFile: async file => ({ handle: await open(file) }),
    zip: { ZipFile, ZipWriter, SplitDataWriter },
  });
  t.onTestFinished(async () => {
    await service.close();
    await rm(parent, { recursive: true, force: true });
  });
  const visitor = { owner: 'visitor:one', create: true, download: true };
  await assert.rejects(service.request('add-root', { path: source }, visitor));
  await assert.rejects(service.request('add-root', { path: config }));
  const root = await service.request('add-root', { path: source });
  const rule = { rootId: root.id, mode: 'current', excludes: [{ name: 'dist', scope: 'any' }], format: 'tar.gz' };
  assert.deepEqual((await service.request('preview', rule, visitor)).names, ['app', 'app/main.js']);
  for (const format of ['zip', 'tar.gz']) {
    const { id } = await service.request('start', { ...rule, format, requestId: randomUUID() }, visitor);
    await service.completion(id);
    const job = await service.request('status', { id }, visitor);
    assert.equal(job.status, '完成', job.error);
    const product = { id, name: job.products[0].name };
    await assert.rejects(service.download(product, { ...visitor, owner: 'visitor:two' }));
    const bytes = await buffer((await service.download(product, visitor)).stream);
    if (format === 'tar.gz') {
      const entries = await unpackTar(gunzipSync(bytes));
      assert.deepEqual(entries.map(item => item.header.name), ['app', 'app/main.js']);
    } else assert.equal(bytes.readUInt32LE(0), 0x04034b50);
  }
});

test('SFTP 保存整体分卷时不覆盖同名卷，分别打包保留项目名称', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'devkit-sftp-products-'));
  t.onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const base = '/backup';
  const local = target => path.join(directory, path.posix.relative(base, target));
  const at = action => (target, ...args) => {
    const cb = args.pop();
    action(local(target), ...args).then(result => cb(null, result), error => {
      if (error.code === 'ENOENT') error.code = 2;
      cb(error);
    });
  };
  const sftp = {
    realpath: (target, cb) => cb(null, target),
    lstat: at(stat), mkdir: at(mkdir), rmdir: at(rmdir), unlink: at(unlink),
    rename: at((source, target) => rename(source, local(target))),
    createWriteStream: (target, options) => createWriteStream(local(target), options),
  };
  const lan = { archiveSftp: async () => ({ client: { sftp: cb => cb(null, sftp), destroy() {} }, platform: 'linux' }) };
  const destination = { output: base, outputCanonical: base, hostId: 'fixture' };
  const signal = new AbortController().signal;
  const name = 'code-bak-远端-20260101020405';
  await writeFile(local(`${base}/${name}.zip`), 'existing');
  const openProduct = item => Readable.from([item.name]);
  const combined = await saveArchiveOutput(destination, { name, separate: false }, [
    { name: name + '.z01' }, { name: name + '.zip' },
  ], openProduct, lan, signal, sshCall);
  assert.equal(combined, `${base}/${name}-2.zip`);
  assert.deepEqual((await readdir(directory)).sort(), [name + '-2.z01', name + '-2.zip', name + '.zip']);
  assert.equal(await readFile(local(combined), 'utf8'), name + '.zip');
  assert.equal(await readFile(local(`${base}/${name}.zip`), 'utf8'), 'existing');
  const separate = await saveArchiveOutput(destination, { name, separate: true }, [
    { name: '前端.tar.gz' }, { name: '后端.tar.gz' },
  ], openProduct, lan, signal, sshCall);
  assert.equal(separate, `${base}/${name}`);
  assert.deepEqual((await readdir(local(separate))).sort(), ['前端.tar.gz', '后端.tar.gz']);
});
