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
import { ZipWriter, SplitDataWriter, ZipReader, Uint8ArrayReader, Uint8ArrayWriter } from '@zip.js/zip.js';
import { ZipFile } from 'yazl';
import { archiveRule, openSource, remoteDirectory, scanArchive } from './server/archive-source.mjs';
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

async function fixture(t, overrides = {}, lan) {
  const parent = await realpath(await mkdtemp(path.join(os.tmpdir(), 'devkit-project-archive-')));
  const config = path.join(parent, 'config');
  const source = path.join(parent, 'app');
  await mkdir(config);
  await mkdir(path.join(source, 'dist'), { recursive: true });
  await writeFile(path.join(source, '.env'), 'secret');
  await writeFile(path.join(source, 'dist', 'ignored.js'), 'generated');
  await writeFile(path.join(source, 'main.js'), 'export default 1;');
  const service = await createProjectArchive(config, lan, {
    configGroup: async (dir, name) => {
      const folder = path.join(dir, name);
      await mkdir(folder, { recursive: true });
      return folder;
    },
    atomicFile: (file,bytes,mode,{beforeReplace}={}) => {beforeReplace?.();return writeFile(file,bytes,{mode});},
    localFileTimestamp: () => '20261212123000',
    isInside: (dir, file) => file === dir || file.startsWith(dir + path.sep),
    openSharedFile: async file => ({ handle: await open(file) }),
    zip: { ZipFile, ZipWriter, SplitDataWriter }, ...overrides,
  });
  t.onTestFinished(async () => {
    await service.close();
    await rm(parent, { recursive: true, force: true });
  });
  return { service, source, config, parent };
}

test('a revoked preset write never reaches the configuration or the published state',async t=>{
  let revoked=false,interrupt=false;
  const {service,source}=await fixture(t,{
    async atomicFile(file,data,mode,{beforeReplace}={}){
      if(interrupt)revoked=true;
      beforeReplace?.();
      await writeFile(file,data,{mode});
    }
  });
  const root=await service.request('add-root',{path:source});
  const visitor={owner:'visitor:writer',create:true,named:true,authorize(){if(revoked)throw Error('revoked')}};
  const rule={rootId:root.id,mode:'current',format:'zip',name:'private preset',excludes:[]};
  await service.request('save-preset',rule,visitor);
  const [item]=(await service.request('get',{},visitor)).presets;
  interrupt=true;
  await assert.rejects(service.request('delete-preset',{id:item.id},visitor),/revoked/);
  revoked=false;
  assert.deepEqual((await service.request('get',{},visitor)).presets,[item]);
  interrupt=false;
  await service.request('delete-preset',{id:item.id},visitor);
  assert.deepEqual((await service.request('get',{},visitor)).presets,[]);
});

test('archives only approved files and refuses other visitors access to products', async t => {
  const { service, source, config } = await fixture(t);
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

test('preview sizes include descendants once and a saved path exclusion affects only that project', async t => {
  const { service, source } = await fixture(t);
  const { id: rootId } = await service.request('add-root', { path: source });
  for (const project of ['first', 'second']) {
    const dir = path.join(source, project, 'assets');
    await mkdir(path.join(dir, 'empty'), { recursive: true });
    await writeFile(path.join(dir, 'child.bin'), Buffer.alloc(2048));
    await writeFile(path.join(dir, '.env'), 'ignored');
    await writeFile(path.join(source, project, 'keep'), '1');
  }
  const rule = { rootId, mode: 'children', projects: ['first', 'second'], format: 'tar.gz', excludes: [] };
  const preview = await service.request('preview', rule);
  assert.equal(preview.bytes, 4098);
  assert.equal(preview.files, 4);
  assert.equal(preview.omitted, 2);
  assert.equal(preview.overLimit, false);
  assert.deepEqual(preview.items.map(({ parent, name, directory, bytes }) => [parent, name, !!directory, bytes]), [
    [-1, 'first', true, 2049], [0, 'assets', true, 2048], [1, 'child.bin', false, 2048],
    [1, 'empty', true, 0], [0, 'keep', false, 1],
    [-1, 'second', true, 2049], [5, 'assets', true, 2048], [6, 'child.bin', false, 2048],
    [6, 'empty', true, 0], [5, 'keep', false, 1],
  ]);
  for (const name of ['first', 'first//file', '../assets', 'first/../x', 'first/\\file', '/first', null])
    assert.throws(() => archiveRule({ ...rule, excludes: [{ scope: 'path', name }] }));
  const excludes = [{ scope: 'path', name: 'first/assets' }, { scope: 'path', name: 'second/keep' }];
  const saved = await service.request('create-preset', { ...rule, name: 'smaller', excludes });
  assert.deepEqual(saved.rule.excludes, excludes);
  const smaller = await service.request('preview', saved.rule);
  assert.equal(smaller.bytes, 2049);
  assert.equal(smaller.files, 2);
  assert.deepEqual(smaller.names, ['first', 'first/keep', 'second', 'second/assets', 'second/assets/child.bin', 'second/assets/empty']);
  const { id } = await service.request('start', { ...saved.rule, requestId: randomUUID() });
  await service.completion(id);
  const job = await service.request('status', { id });
  assert.equal(job.status, '完成', job.error);
  assert.equal(job.total, smaller.bytes);
  const content = await buffer((await service.download({ id, name: job.products[0].name })).stream);
  const entries = await unpackTar(gunzipSync(content));
  assert.deepEqual(entries.map(e => e.header.name.replace(/\/$/, '')), smaller.names);
});

test('oversized sources can be inspected and reduced without weakening the execution limit', async () => {
  const size = 17 * 1024 ** 3;
  const names = Array.from({ length: 205 }, (_, i) => String(i));
  const source = {
    list: async () => [...names, 'large'],
    inspect: async rel => rel.length ? { kind: 'file', size: rel[0] === 'large' ? size : 1 } : { kind: 'directory', size: 0 },
  };
  const root = { basename: 'project' };
  const rule = archiveRule({ mode: 'current', format: 'zip', excludes: [] });
  const preview = await scanArchive(source, root, rule, () => {}, { preview: true });
  assert.equal(preview.names.length, 200);
  assert.equal(preview.items.length, 207);
  assert.equal(preview.items.at(-1).bytes, size);
  assert.equal(preview.items[0].bytes, size + names.length);
  assert.equal(preview.overLimit, true);
  await assert.rejects(scanArchive(source, root, rule, () => {}), /16 GiB/);
  const adjusted = { ...rule, excludes: [{ scope: 'path', name: 'project/large' }] };
  const scan = await scanArchive(source, root, adjusted, () => {});
  assert.equal(scan.bytes, names.length);
  assert.equal(scan.entries[0].size, 0);
  const empty = { ...source, list: async () => [...names.map(n => '.env.' + n), 'large'] };
  const allSkipped = await scanArchive(empty, root, adjusted, () => {}, { preview: true });
  assert.equal(allSkipped.files, 0);
  assert.equal(allSkipped.omitted, names.length + 1);
  assert.equal(allSkipped.skipped.length, 150);
  assert.equal(allSkipped.skipped[0].name, 'project/large');
  await assert.rejects(scanArchive(empty, root, adjusted, () => {}), /没有可打包/);
});

test('compression levels survive saved rules and preserve Git until explicitly excluded', async t => {
  const { service, source, parent } = await fixture(t);
  const { id: rootId } = await service.request('add-root', { path: source });
  const rule = { rootId, mode: 'current', excludes: [], format: 'zip' };
  const content = 'ref: refs/heads/main\n'.repeat(500);
  await mkdir(path.join(source, '.git'));
  await writeFile(path.join(source, '.git', 'HEAD'), content);
  await writeFile(path.join(source, 'empty'), '');
  await writeFile(path.join(source, 'large'), Buffer.alloc(300000, 97));
  const saved = await service.request('create-preset', { ...rule, name: 'source' });
  assert.equal(saved.rule.level, 6);
  for (const level of [-1, 2, 10, '0', null, false])
    await assert.rejects(service.request('preview', { ...rule, level }), /压缩等级/);
  for (const level of [0, 1, 3, 6, 9]) {
    await service.request('save-preset', { ...rule, level, id: saved.id, name: saved.name });
    const preset = (await service.request('get')).presets[0];
    assert.equal(preset.rule.level, level);
    for (const options of [{}, { format: 'tar.gz' }, { encrypt: true, password: 'example-key', splitMiB: 1 }]) {
      const { id } = await service.request('start', { ...preset.rule, ...options, requestId: randomUUID() });
      await service.completion(id);
      const job = await service.request('status', { id });
      assert.equal(job.status, '完成', job.error);
      assert.equal(job.processed, 5);
      assert.equal(job.bytes, job.total);
      const data = await buffer((await service.download({ id, name: job.products[0].name })).stream);
      if (options.format === 'tar.gz') {
        const entries = await unpackTar(gunzipSync(data));
        assert.ok(entries.some(e => e.header.name === 'app/.git/HEAD'));
        assert.equal(data.length > 300000, level === 0);
      } else {
        const reader = new ZipReader(new Uint8ArrayReader(data), { useWebWorkers: false });
        const entries = await reader.getEntries();
        const head = entries.find(e => e.filename === 'app/.git/HEAD');
        assert.equal(head.compressionMethod, level === 0 ? 0 : 8);
        assert.equal(Buffer.from(await head.getData(new Uint8ArrayWriter(), options)).toString(), content);
        assert.ok(entries.some(e => e.filename === 'app/empty' && !e.uncompressedSize));
        await reader.close();
      }
    }
  }
  const { id } = await service.request('start', { ...rule, excludes: [{ name: '.git', scope: 'any' }],
    outputPath: parent, requestId: randomUUID() });
  await service.completion(id);
  const job = await service.request('status', { id });
  assert.equal(job.status, '完成', job.error);
  const reader = new ZipReader(new Uint8ArrayReader(await readFile(job.saved)));
  assert.ok(!(await reader.getEntries()).some(e => e.filename.includes('/.git/')));
  await reader.close();
  await writeFile(job.saved, 'user edit');
  assert.equal((await buffer((await service.download({ id, name: job.products[0].name })).stream)).length, job.products[0].size);
});

test('bounded scan and read-ahead keep order, close handles and reject changed files', async t => {
  let active = 0, peak = 0, opened = 0;
  const { service, source, config } = await fixture(t, {
    openSharedFile: async file => {
      peak = Math.max(peak, ++active);
      await new Promise(resolve => setTimeout(resolve, 3));
      const handle = await open(file);
      opened++;
      handle.once('close', () => { opened--; });
      active--;
      return { handle };
    },
  });
  for (let i = 0; i < 20; i++) await writeFile(path.join(source, 'small-' + i), 'sample');
  const root = await service.request('add-root', { path: source });
  const rule = archiveRule({ rootId: root.id, format: 'zip', mode: 'current', excludes: [] });
  const { id } = await service.request('start', { ...rule, requestId: randomUUID() });
  await service.completion(id);
  const job = await service.request('status', { id });
  assert.equal(job.status, '完成', job.error);
  assert.ok(peak > 1 && peak <= 4);
  assert.equal(opened, 0);
  const src = await openSource(root, config, null, new AbortController().signal, {
    isInside: () => false, openSharedFile: async file => ({ handle: await open(file) }),
  });
  const { entries } = await scanArchive({ ...src, inspect: async rel => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    return src.inspect(rel);
  } }, { basename: 'app' }, rule, () => {});
  assert.equal(peak, 8);
  const reader = new ZipReader(new Uint8ArrayReader(await buffer((await service.download({ id, name: job.products[0].name })).stream)));
  assert.deepEqual((await reader.getEntries()).map(e => e.filename.replace(/\/$/, '')), entries.map(e => e.name));
  await reader.close();
  const entry = entries.find(e => e.name === 'app/main.js');
  await writeFile(path.join(source, 'main.js'), 'different');
  await assert.rejects(buffer(src.read(entry.rel, entry, () => {})), /来源发生变化/);
  src.close();
});

test('failed prefetch never publishes partial archives and a failed save can be retried', async t => {
  let fail = true, moveOutput;
  const { service, source, parent } = await fixture(t, {
    openSharedFile: async file => {
      if (file.endsWith('main.js')) {
        if (fail) throw new Error('unreadable file');
        await moveOutput();
      }
      return { handle: await open(file) };
    },
  });
  const { id: rootId } = await service.request('add-root', { path: source });
  const start = async extra => {
    const { id } = await service.request('start', {
      rootId, format: 'zip', mode: 'current', excludes: [], requestId: randomUUID(), ...extra,
    });
    await service.completion(id);
    return service.request('status', { id });
  };
  const failed = await start();
  assert.equal(failed.status, '失败');
  assert.match(failed.error, /unreadable file/);
  assert.deepEqual(failed.products, []);
  fail = false;
  const outputPath = path.join(parent, 'saved');
  await mkdir(outputPath);
  const backup = outputPath + '-moved';
  moveOutput = () => rename(outputPath, backup);
  const unsaved = await start({ outputPath });
  const { id } = unsaved;
  assert.equal(unsaved.status, '保存失败');
  await rename(backup, outputPath);
  const result = await service.request('retry-output', { id });
  assert.equal(result.status, '完成');
  assert.equal((await stat(result.saved)).size, unsaved.products[0].size);
});

test('SFTP read-ahead reports progress and cancellation discards unfinished products', async t => {
  let gate;
  const waiting = Promise.withResolvers();
  const names = Array.from({ length: 9 }, (_, index) => 'file' + index);
  let clients = 0;
  const info = name => ({
    isFile: () => name !== '/src', isDirectory: () => name === '/src',
    mtime: 1000000000, size: 1000, mode: 0o644,
  });
  const sftp = {
    realpath: (p, cb) => cb(null, p),
    readdir: (_, cb) => cb(null, names.map(filename => ({ filename }))),
    lstat: (p, cb) => cb(null, info(p)),
    fstat: (p, cb) => cb(null, info(p)),
    open: (p, _mode, cb) => cb(null, p),
    createReadStream: p => Readable.from((async function* () {
      if (p.endsWith('4')) {
        waiting.resolve();
        await gate.promise;
      }
      yield Buffer.alloc(1000);
    })()),
  };
  const lan = {
    archiveHosts: () => [{ id: 'ssh', revision: 1, platform: 'linux', mode: 'ssh' }],
    archiveSftp: async () => {
      clients++;
      return { platform: 'linux', client: { sftp: cb => cb(null, sftp), destroy() { clients--; gate?.resolve(); } } };
    },
  };
  // Opening the root performs a separate connection check.
  const { service } = await fixture(t, { sshCall }, lan);
  const { id: rootId } = await service.request('add-root', { path: '/src', hostId: 'ssh' });
  const preview = await service.request('preview', { rootId, mode: 'current', format: 'zip', excludes: [] });
  assert.equal(preview.items[0].bytes, 9000);
  assert.equal(preview.items.at(-1).bytes, 1000);
  assert.equal(clients, 0);
  gate = Promise.withResolvers();
  const { id } = await service.request('start', { rootId, mode: 'current', format: 'zip', excludes: [], requestId: randomUUID() });
  await waiting.promise;
  await new Promise(resolve => setTimeout(resolve, 550));
  const status = await service.request('status', { id });
  assert.equal(status.processed, 4);
  assert.equal(status.bytes, 4000);
  assert.ok(status.speed > 0 && status.remaining > 0);
  await service.request('cancel', { id });
  await service.completion(id);
  const result = await service.request('status', { id });
  assert.equal(result.status, '已取消');
  assert.deepEqual(result.products, []);
  assert.equal(clients, 0);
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

test('admin sources, outputs, private rules and jobs stay outside visitor grants after revocation', async (t) => {
  const { service, source, config, parent } = await fixture(t);
  const outputPath = path.join(parent, 'out');
  await mkdir(outputPath);
  const admin = { owner: 'admin:visitor:operator', remoteAdmin: true, create: true, named: true, download: false };
  const visitor = { owner: 'visitor:operator', named: true, create: true, download: true };
  const call = (action, input = {}, ctx = admin) => service.request(action, input, ctx);
  const root = await call('add-root', { path: source });
  assert.equal(root.personal, true);
  assert.equal((await call('add-root', { path: source })).id, root.id);
  const rule = { rootId: root.id, mode: 'current', format: 'tar.gz', outputPath, excludes: [], name: 'my private project' };
  await call('save-preset', rule);
  const info = await call('get');
  assert.equal(info.roots[0].path, source);
  assert.equal(info.presets[0].rule.outputPath, outputPath);
  const stored = JSON.parse(await readFile(path.join(config, 'sharing', 'project-archive.json'), 'utf8'));
  assert.deepEqual(stored.roots, []);
  assert.equal(stored.privateRoots[0].id, root.id);
  const job = await call('start', { ...rule, requestId: randomUUID() });
  await service.completion(job.id);
  const result = await call('status', { id: job.id });
  assert.equal(result.status, '完成', result.error);
  assert.ok(result.saved.includes(outputPath));
  assert.ok((await readdir(outputPath)).length);
  const product = { id: job.id, name: result.products[0].name };
  await assert.rejects(service.download(product, admin), { status: 403 });
  assert.ok((await buffer((await service.download(product, { ...admin, download: true })).stream)).length);
  for (const other of [visitor, { ...admin, create: false }, { ...admin, owner: 'admin:visitor:other' }]) {
    assert.deepEqual(await call('get', {}, other), { roots: [], presets: [], hosts: [], jobs: [] });
    await assert.rejects(call('preview', rule, other), { status: 403 });
    await assert.rejects(call('status', { id: job.id }, other), { status: 403 });
    await assert.rejects(call('remove-root', { id: root.id }, other), { status: 403 });
    await assert.rejects(service.download(product, { ...other, download: true }), { status: 403 });
  }
  const published = await service.request('add-root', { path: source });
  await assert.rejects(call('remove-root', { id: published.id }), { status: 403 });
  await assert.rejects(call('save-preset', { ...rule, rootId: published.id }, visitor), { status: 403 });
  await call('remove-root', { id: root.id });
  assert.deepEqual((await call('get', {}, visitor)).roots.map((r) => r.id), [published.id]);
  assert.ok((await stat(source)).isDirectory());
});

test('admin archive peer access requires host permissions and a peer-published root on every request', async (t) => {
  const hosts = [{ id: 'peer', name: 'Peer', mode: 'share', revision: '1' }];
  let opens = 0;
  const { service } = await fixture(t, {}, {
    archiveHosts: () => hosts,
    async archivePeer(hostId) {
      assert.equal(hostId, 'peer');
      opens++;
      return {
        close() {},
        async request(section, action, value) {
          assert.equal(section, 'project-archive');
          if (action === 'get') return { roots: [{ id: 'approved', platform: 'linux', label: 'app' }] };
          assert.equal(value.rootId, 'approved');
          assert.equal(action, 'browse');
          return ['src'];
        },
      };
    },
  });
  const admin = { owner: 'admin:visitor:ops', create: true, named: true, remoteAdmin: true, remoteFiles: true };
  const input = { hostId: 'peer', path: 'approved' };
  const blocked = [{ ...admin, remoteFiles: false }, { ...admin, localOnly: true }, { ...admin, create: false }];
  for (const ctx of blocked) {
    assert.deepEqual((await service.request('get', {}, ctx)).hosts, []);
    for (const action of ['peer-roots', 'browse-host-directory', 'add-root'])
      await assert.rejects(service.request(action, input, ctx), { status: 403 });
  }
  assert.equal(opens, 0);
  await assert.rejects(service.request('add-root', { ...input, path: 'not-published' }, admin));
  const root = await service.request('add-root', input, admin);
  const rule = { rootId: root.id, mode: 'current', format: 'zip', excludes: [] };
  assert.deepEqual(await service.request('browse', rule, admin), ['src']);
  for (const ctx of blocked) {
    assert.deepEqual((await service.request('get', {}, ctx)).roots, []);
    await assert.rejects(service.request('browse', rule, ctx), { status: 403 });
  }
  hosts[0].revision = '2';
  await assert.rejects(service.request('browse', rule, admin), /档案已变更/);
});

test('two administrators select unlisted peer paths and write on that peer without publishing or downloading', async (t) => {
  const remote = await fixture(t);
  const output = path.join(remote.parent, 'peer-output');
  await mkdir(output);
  const admin = {
    owner: 'admin:visitor:gateway', named: true, remoteAdmin: true, create: true,
    remoteFiles: true, download: false,
  };
  const target = {
    owner: 'admin:visitor:target', named: true, remoteAdmin: true, create: true,
    remoteFiles: false, localOnly: true, download: false,
  };
  let targetSession = target;
  let downloads = 0;
  const host = { id: 'peer', mode: 'share', name: 'Target', revision: 'one' };
  const gateway = await fixture(t, {}, {
    archiveHosts: () => [host],
    async archivePeer() {
      return {
        close() {}, current: () => true,
        archiveDownload() { downloads++; throw Error('download not allowed'); },
        async request(section, action, input) {
          assert.equal(section, 'project-archive');
          if (action === 'browse-host-path') {
            if (!targetSession.remoteAdmin || !targetSession.create)
              throw Object.assign(Error('denied'), { status: 403 });
            assert.equal(input.kind, 'directory');
            return { directory: await realpath(input.directory), entries: [] };
          }
          const result = await remote.service.request(action, input, targetSession);
          if (action === 'start') await remote.service.completion(result.id);
          return result;
        },
      };
    },
  });
  const call = (action, value = {}, ctx = admin) => gateway.service.request(action, value, ctx);
  const input = { hostId: host.id, peerDirect: true, path: remote.source };
  const details = { hostId: host.id, details: true };
  assert.deepEqual(await call('peer-roots', details), { direct: true, roots: [] });
  for (const ctx of [{ ...admin, remoteFiles: false }, { ...admin, create: false }, { ...admin, remoteAdmin: false }])
    await assert.rejects(call('add-root', input, ctx), { status: 403 });
  for (const ctx of [{ ...target, create: false }, { ...target, remoteAdmin: false }]) {
    targetSession = ctx;
    assert.deepEqual(await call('peer-roots', details), { direct: false, roots: [] });
    await assert.rejects(call('add-root', input), { status: 403 });
  }
  targetSession = target;
  assert.equal((await call('browse-host-directory', { hostId: host.id, directory: remote.source })).directory, remote.source);
  const selected = await call('add-root', input);
  assert.equal(selected.peerPath, remote.source);
  assert.equal(selected.personal, true);
  const rule = { rootId: selected.id, mode: 'current', format: 'tar.gz', excludes: [], outputPath: output };
  assert.ok((await call('preview', rule)).files > 0);
  assert.deepEqual(await call('peer-roots', details), { direct: true, roots: [] });
  await assert.rejects(gateway.service.request('add-root', { hostId: host.id, path: selected.path }));
  for (const side of [gateway, remote]) {
    const legacy = JSON.parse(await readFile(path.join(side.config, 'sharing', 'project-archive.json'), 'utf8'));
    assert.deepEqual(legacy.roots, []);
    assert.equal(legacy.privateRoots.length, 1);
    assert.deepEqual((await side.service.request('get', {}, { owner: 'visitor:gateway', create: true })).roots, []);
  }
  const job = await call('start', { ...rule, requestId: randomUUID() });
  await gateway.service.completion(job.id);
  const done = await call('status', { id: job.id });
  assert.equal(done.status, '完成', done.error);
  assert.equal(path.dirname(done.saved), output);
  assert.ok((await stat(done.saved)).size > 0);
  assert.equal(downloads, 0);
  targetSession = { ...target, remoteAdmin: false };
  await assert.rejects(call('preview', rule), { status: 403 });
  await assert.rejects(call('start', { ...rule, requestId: randomUUID() }), { status: 403 });
});
