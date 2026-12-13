import { fromHost, hostDependency } from './host.mjs';
const {default:integrationCatalog}=await fromHost("scripts/integration-catalog.cjs");
import { fixture as serviceFixture, serviceTest } from './service-fixture.mjs';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import { lstat, mkdtemp, mkdir, open, readFile, readdir, realpath, rename, rm, rmdir, stat, symlink, unlink, writeFile } from 'node:fs/promises';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import test from 'node:test';
const ssh=hostDependency('ssh2');
import { createServer as createHttpServer } from 'node:http';
const { shareTransport }=await fromHost("server/lan-transports.mjs");
const { createLanWorkspaces }=await fromHost("server/lan-workspaces.mjs");
const { createJarManager }=await fromHost("server/jar-manager.mjs");
const { detectJava }=await fromHost("server/jar-process.mjs");
const { supervisorRequest }=await fromHost("server/jar-supervisor-client.mjs");
const { createNginxManager }=await fromHost("server/nginx-manager.mjs");
const { createProjectHost }=await fromHost("server/project-host.mjs");
const { createProjectStore }=await fromHost("server/project-store.mjs");
const { emptySharingServices }=await fromHost("shared/sharing.mjs");
const { discoverHosts, lanInterfaces, scanRange }=await fromHost("server/lan-discovery.mjs");
const { localBroadcast, magicPacket }=await fromHost("server/lan-power.mjs");
const { detectSshTarget }=await fromHost("server/ssh-workspace-deploy.mjs");
const { configureOfficialPlugins }=await fromHost("server/official-plugins.mjs");
const { createLogCenter }=await fromHost("server/log-center.mjs");
const { createMonitorManager }=await fromHost("server/monitor-manager.mjs");
const { sharingFromEnvironment }=await fromHost("server/sharing-environment.mjs");

async function port() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const result = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return result;
}

function sftpFixture(stream, folder, onWrite) {
  const { STATUS_CODE, OPEN_MODE } = ssh.utils.sftp;
  const handles = new Map();
  let counter = 0;
  const target = filename => {
    const mounted = folder.replaceAll('\\', '/');
    const rooted = `${mounted.startsWith('/') ? '' : '/'}${mounted}/`;
    if (filename.startsWith(rooted)) filename = filename.slice(rooted.length);
    assert.match(filename, /^(?:\.devkit-ssh|\/files)(?:\/[a-z0-9_.-]+)*$/i);
    assert.ok(filename.split('/').every(part => part !== '..'));
    return path.join(folder, filename);
  };
  const status = (id, action) => action.then(() => stream.status(id, STATUS_CODE.OK), error => stream.status(id, error.code === 'ENOENT' ? STATUS_CODE.NO_SUCH_FILE : STATUS_CODE.FAILURE));
  stream.on('STAT', (id, file) => void stat(target(file)).then(info => stream.attrs(id, { mode: info.mode, size: info.size }), () => stream.status(id, STATUS_CODE.NO_SUCH_FILE)));
  stream.on('FSTAT', (id, token) => void handles.get(token.toString()).stat().then(info => stream.attrs(id,{mode:info.mode,size:info.size}), () => stream.status(id, STATUS_CODE.FAILURE)));
  stream.on('LSTAT', (id, file) => void lstat(target(file)).then(info => stream.attrs(id, { mode: info.mode, size: info.size }), () => stream.status(id, STATUS_CODE.NO_SUCH_FILE)));
  stream.on('REALPATH', (id, file) => stream.name(id, [{ filename: file === '.' ? '/files' : file }]));
  stream.on('OPENDIR', (id, directory) => {
    const token = Buffer.from(String(++counter)); handles.set(token.toString(), { directory }); stream.handle(id, token);
  });
  stream.on('READDIR', (id, token) => {
    const handle = handles.get(token.toString());
    if (handle.done) { stream.status(id, STATUS_CODE.EOF); return; }
    handle.done = true;
    void readdir(target(handle.directory)).then(names => Promise.all(names.map(async filename => {
      const info = await stat(target(`${handle.directory}/${filename}`));
      return { filename, attrs: { mode: info.mode, size: info.size } };
    }))).then(entries => stream.name(id, entries), () => stream.status(id, STATUS_CODE.FAILURE));
  });
  stream.on('RMDIR', (id, file) => void status(id, rmdir(target(file))));
  stream.on('MKDIR', (id, file) => void status(id, mkdir(target(file))));
  stream.on('RENAME', (id, from, to) => void status(id, rename(target(from), target(to))));
  stream.on('REMOVE', (id, file) => void status(id, unlink(target(file))));
  stream.on('OPEN', (id, file, flags) => void open(target(file), flags & OPEN_MODE.EXCL ? 'wx' : flags & OPEN_MODE.WRITE ? 'w' : 'r').then(handle => {
    if (flags & OPEN_MODE.WRITE) onWrite?.(file);
    const token = Buffer.from(String(++counter)); handles.set(token.toString(), handle); stream.handle(id, token);
  }, () => stream.status(id, STATUS_CODE.FAILURE)));
  stream.on('WRITE', (id, token, offset, data) => void status(id, handles.get(token.toString()).write(data, 0, data.length, offset)));
  stream.on('READ', (id, token, offset, length) => {
    const buffer = Buffer.alloc(length);
    void handles.get(token.toString()).read(buffer, 0, length, offset).then(({ bytesRead }) => {
      if (bytesRead) stream.data(id, buffer.subarray(0, bytesRead)); else stream.status(id, STATUS_CODE.EOF);
    }, () => stream.status(id, STATUS_CODE.FAILURE));
  });
  stream.on('CLOSE', (id, token) => { const handle = handles.get(token.toString()); handles.delete(token.toString()); void status(id, handle.close?.() || Promise.resolve()); });
}

serviceTest('shared host editing and SSH/SFTP use write-only credentials and private sessions', { timeout: 60000 }, async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'devkit-web-ssh-'));
  const closes = [];
  t.after(async () => {
    for (const close of closes.reverse()) await close();
    await rm(directory, { recursive: true, force: true });
  });
  await mkdir(path.join(directory, 'files'));
  const rsa = options => generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { format: 'pem', type: 'pkcs1', ...options }, publicKeyEncoding: { format: 'pem', type: 'spki' } }).privateKey;
  const password = 'fixture-key-passphrase', privateKey = rsa({ cipher: 'aes-256-cbc', passphrase: password });
  const expectedKey = ssh.utils.parseKey(privateKey, password);
  const clients = new Set();
  const target = new ssh.Server({ hostKeys: [rsa()] }, client => {
    clients.add(client);
    client.on('close', () => clients.delete(client));
    client.on('error', () => {});
    client.on('authentication', auth => {
      if (auth.username === 'operator' && auth.method === 'publickey' && auth.key.data.equals(expectedKey.getPublicSSH()) && (!auth.signature || expectedKey.verify(auth.blob, auth.signature, auth.hashAlgo) === true)) auth.accept();
      else auth.reject(['publickey']);
    });
    client.on('session', accept => {
      const session = accept();
      session.on('pty', accept => accept());
      session.on('shell', accept => { const stream = accept(); stream.write('terminal fixture\n'); stream.on('data', bytes => stream.write(bytes)); });
      session.on('sftp', accept => sftpFixture(accept(), directory, () => {}));
    });
  }).listen(0, '127.0.0.1');
  await once(target, 'listening');
  closes.push(() => new Promise(resolve => { for (const client of clients) client.end(); target.close(resolve); }));
  const store = await createProjectStore(directory), lan = await createLanWorkspaces(directory);
  closes.push(() => store.close(), () => lan.close());
  await mkdir(path.join(directory, '.vite'));
  await writeFile(path.join(directory, '.vite', 'manifest.json'), JSON.stringify({ 'portal.html': { file: 'portal.html' } }));
  await writeFile(path.join(directory, 'portal.html'), '<!doctype html><title>fixture</title>');
  const shared = await createProjectHost(store, directory, { lan: () => lan });
  closes.push(() => shared.stop());
  const listening = await port(), origin = `http://127.0.0.1:${listening}`;
  const services = emptySharingServices(), visitor = emptySharingServices();
  for (const key of Object.keys(services['lan-hosts'])) services['lan-hosts'][key] = true;
  Object.assign(visitor['lan-hosts'], { enabled: true, terminal: true });
  const sharingPassword = 'test-only-shared-ssh', options = { host: '127.0.0.1', port: listening, password: sharingPassword, services, visitors: [{ name: 'terminal', password: sharingPassword, services: visitor }] };
  await shared.start(options);
  const post = (route, cookie, body, contentType = 'application/json') => fetch(`${origin}/api/${route}`, {
    method: 'POST', headers: { Origin: origin, Cookie: cookie, 'Content-Type': contentType },
    body: contentType === 'application/json' ? JSON.stringify(body) : body,
  });
  async function login(visitor) {
    const response = await post('sharing/login', '', { visitor, password: sharingPassword });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }
  const admin = await login(), guest = await login('terminal');
  const request = (action, payload = {}, cookie = admin) => post('lan-hosts/' + action, cookie, payload);
  const data = async (action, payload, cookie) => {
    const response = await request(action, payload, cookie), result = await response.json();
    assert.equal(response.status, 200, JSON.stringify(result));
    return result;
  };
  const original = { name: 'Web SSH', address: '127.0.0.1', port: target.address().port, platform: process.platform === 'win32' ? 'win32' : 'linux', mode: 'ssh', user: 'operator', auth: 'key', privateKey, password };
  assert.equal((await request('save', original, guest)).status, 403);
  assert.equal((await request('save', { ...original, keyPath: path.join(directory, 'forbidden') })).status, 400);
  const [host] = await data('save', original);
  assert.equal(host.hasStoredKey, true);
  assert.equal(host.hasPassword, true);
  for (const field of ['privateKey', 'password', 'secret', 'encryptedKey', 'keyPath']) assert.equal(Object.hasOwn(host, field), false);
  const persisted = await readFile(path.join(directory, 'lan-hosts', 'connections.json'), 'utf8');
  assert.ok(!persisted.includes(password) && !persisted.includes('BEGIN RSA PRIVATE KEY'));
  const [edited] = await data('save', { ...host, name: 'Renamed SSH' });
  assert.equal(edited.hasStoredKey, true);
  assert.equal((await request('save', { ...host, name: 'Stale edit' })).status, 409);
  assert.equal((await request('terminal-open', { id: host.id })).status, 400);
  const { fingerprint } = await data('test', { id: host.id });
  await data('test', { id: host.id, fingerprint });
  const shell = await data('terminal-open', { id: host.id, cols: 80, rows: 24 });
  assert.equal((await request('terminal-read', shell, guest)).status, 404);
  await data('terminal-close', shell, guest);
  const guestShell = await data('terminal-open', { id: host.id }, guest);
  assert.equal((await request('file-list', guestShell, guest)).status, 403);
  await data('terminal-input', { ...shell, text: 'echo-fixTURE\r' });
  let output = '';
  for (let attempt = 0; attempt < 30 && !output.includes('echo-fixTURE'); attempt++) {
    output += Buffer.from((await data('terminal-read', shell)).data, 'base64').toString();
    if (!output.includes('echo-fixTURE')) await delay(30);
  }
  assert.match(output, /echo-fixTURE/);
  const filesHost = (await data('save', { ...original, mode: 'sftp' })).at(-1);
  const offered = await data('test', { id: filesHost.id });
  await data('test', { id: filesHost.id, fingerprint: offered.fingerprint });
  assert.equal((await request('file-open', { id: filesHost.id }, guest)).status, 403);
  if (process.env.DEVKIT_TEST_PLUGINS === '1') {
    const { testPackage } = await fromHost("scripts/test-plugins.mjs");
    const { createOfficialPluginStore } = await fromHost("server/official-plugins.mjs");
    const plugins = createOfficialPluginStore({ directory: path.join(directory, 'plugins'), catalogFile: integrationCatalog });
    await plugins.importFile(await testPackage('project-archive'));
    const { createProjectArchive } = await serviceFixture('project-archive');
    const archive = await createProjectArchive(directory, lan, plugins);
    closes.push(() => archive.close());
    await mkdir(path.join(directory,'files','project'));
    await writeFile(path.join(directory,'files','project','source.js'),'export default 6;');
    for (const id of [host.id, filesHost.id]) {
      const listing = await archive.request('browse-host-directory', { hostId: id, directory: '/files' });
      assert.ok(listing.entries.some(e => e.directory && e.path === '/files/project'));
      const project = await archive.request('browse-host-directory', { hostId: id, directory: '/files/project' });
      assert.equal(project.parent, '/files');
      assert.deepEqual(project.entries, []);
    }
    const archiveRoot = await archive.request('add-root',{hostId:filesHost.id,path:'/files'});
    const opts = {rootId:archiveRoot.id,mode:'children',projects:['project'],format:'zip',excludes:[],outputPath:'/files'};
    const preview = await archive.request('preview',opts);
    assert.equal(preview.files,1);
    const job = await archive.request('start',{...opts,requestId:randomUUID()});
    let result;
    for (let i=0;i<200;i++) {
      result = await archive.request('status',{id:job.id});
      if(result.finished) break;
      await delay(25);
    }
    assert.equal(result.status,'完成',result.error);
    const [product] = result.products;
    assert.equal(result.saved, path.posix.join('/files', product.name));
    const savedArchive = path.join(directory, result.saved);
    const savedInfo = await stat(savedArchive);
    assert.ok(savedInfo.isFile());
    assert.equal(savedInfo.size, product.size);
    await rm(savedArchive);
    await rm(path.join(directory,'files','project'),{recursive:true});
  }
  const filesOnly = await data('file-open', { id: filesHost.id });
  assert.equal((await request('terminal-input', { ...filesOnly, text: 'unused' })).status, 400);
  assert.ok(Array.isArray((await data('file-list', { ...filesOnly, path: '.' })).entries));
  assert.equal((await request('local-list', { ...filesOnly, path: directory })).status, 404);
  assert.equal((await request('sftp-download', { ...filesOnly, localDirectory: directory, localName: 'spill' })).status, 404);
  assert.equal((await request('file-remove', { ...guestShell, path: '.', name: 'x' }, guest)).status, 403);
  assert.equal((await request('file-mkdir', { ...filesOnly, path: '.', name: '..' })).status, 400);
  await data('file-mkdir', { ...filesOnly, path: '.', name: 'tree' });
  await data('file-rename', { ...filesOnly, path: '.', name: 'tree', newName: 'renamed' });
  const desktop = await lan.hostRequest('file-open', { id: filesHost.id });
  const call = (action, value) => lan.hostRequest(action, { ...desktop, ...value });
  const local = await call('local-mkdir', { path: directory, name: 'local' });
  const content = Buffer.from([0, 1, 40, 255]);
  await writeFile(path.join(local, 'up.bin'), content);
  assert.ok((await call('local-list', { path: local })).entries.some(e => e.name === 'up.bin' && e.size === content.length));
  const copy = { localDirectory: local, localName: 'up.bin', path: '/files/renamed', name: 'remote.bin', transferId: '1' };
  await call('sftp-upload', copy);
  await assert.rejects(call('sftp-upload', copy), /同名/);
  await call('sftp-upload', { ...copy, overwrite: true });
  const down = { ...copy, path: '/files/renamed/remote.bin', localName: 'down.bin' };
  await call('sftp-download', down);
  assert.deepEqual(await readFile(path.join(local, 'down.bin')), content);
  await assert.rejects(call('sftp-download', down), /同名/);
  await assert.rejects(call('sftp-download', { ...down, localName: '../outside' }), /文件名/);
  await call('local-rename', { path: local, name: 'down.bin', newName: 'renamed.bin' });
  await call('local-remove', { path: directory, name: 'local' });
  await data('file-remove', { ...filesOnly, path: '.', name: 'renamed' });
  assert.deepEqual(await readdir(path.join(directory, 'files')), []);
  await call('terminal-close', {});
  await data('terminal-close', filesOnly);
  const savedFilesHost = (await data('list')).hosts.find(item => item.id === filesHost.id);
  await data('remove', { id: filesHost.id, revision: savedFilesHost.revision });
  const desktopShell = await lan.hostRequest('terminal-open', { id: host.id });
  await lan.hostRequest('terminal-close', desktopShell);
  const bytes = Buffer.from([0, 1, 22, 255]);
  const upload = await post(`lan-hosts/file-upload?${new URLSearchParams({ id: shell.id, path: '.', name: 'web.bin' })}`, admin, bytes, 'application/octet-stream');
  assert.equal(upload.status, 200, await upload.text());
  const listing = await data('file-list', { ...shell, path: '.' });
  assert.equal(listing.entries[0].name, 'web.bin');
  const download = await request('file-download', { ...shell, path: listing.entries[0].path });
  assert.equal(download.status, 200);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), bytes);
  const revoked = emptySharingServices(); revoked['lan-hosts'].enabled = true;
  await shared.start({ ...options, password: '', visitors: [{ name: 'terminal', services: revoked }] });
  assert.equal((await request('terminal-read', guestShell, guest)).status, 401);
  assert.equal((await request('terminal-open', { id: host.id }, await login('terminal'))).status, 403);
  await data('terminal-read', shell);
  const { hosts: [current] } = await data('list');
  await data('remove', { id: host.id, revision: current.revision });
  assert.equal((await request('terminal-read', shell)).status, 404);
  assert.deepEqual((await data('list')).hosts, []);
});
