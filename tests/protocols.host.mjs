import assert from 'node:assert/strict';
import { once } from 'node:events';
import net from 'node:net';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { Readable } from 'node:stream';
import { generateKeyPairSync, sign } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import {root as repo} from '../scripts/descriptors.mjs';

const checkout=path.resolve(process.env.DEVKIT_HOST_REPO || fileURLToPath(new URL('../../DevKit/',import.meta.url)));
process.env.DEVKIT_PLUGINS_REPO=repo;
const load=name=>import(pathToFileURL(path.join(checkout,name+'.mjs')));
const {fixture,serviceTest}=await import('./services/service-fixture.mjs');
import {ftpFixture} from '../plugins/file-transfer/fixture.mjs';
const {createOfficialPluginStore}=await load('server/official-plugins');
const {createLanWorkspaces}=await load('server/lan-workspaces');
const {schema,plugins:items}=JSON.parse(await readFile(path.join(repo,'dist/official-plugins.json')));
const {privateKey,publicKey}=generateKeyPairSync('ed25519');
const catalog=JSON.stringify({schema,plugins:items,signature:sign(null,Buffer.from(JSON.stringify({schema,plugins:items})),privateKey).toString('base64')});

const {sharingDeclarations}=await load('shared/sharing');
const {createPluginRegistry}=await load('shared/workspace-plugins');
const display=items.find(item=>item.id==='remote-desktop');
async function displayFixture(t, lan) {
  const driver = await (await fixture('remote-desktop')).open({ managers: { lan: () => lan } });
  const runtime = {
    registry:()=>createPluginRegistry([display]),
    declarations:()=>sharingDeclarations(createPluginRegistry([display])),
    protocol: (_name, method, ...args) => driver[method](...args),
    signalProtocol: event => driver[event](),
    release: token => driver.release(token),
    supports: () => false,
  };
  lan.bindProtocolServices(runtime);
  t.after(() => driver.close());
  return runtime;
}

function local(lan,action,payload,file,web) {
  return lan.hostRequest('protocol-call',{slot:'vnc',action,payload},file,web);
}

async function setup(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'devkit-session-'));
  const catalogFile=path.join(dir,'catalog.json');
  await writeFile(catalogFile, catalog);
  const plugins = createOfficialPluginStore({ directory:path.join(dir, 'drivers'), catalogFile, publicKey });
  const lan = await createLanWorkspaces(dir, undefined, plugins);
  t.after(async () => { lan.close(); await rm(dir, { recursive: true, force: true }); });
  return { dir, lan, plugins };
}
async function install(plugins, id) {
  const testPackage = key => path.join(repo,'dist',items.find(i=>i.id===key).filename);
  await plugins.importFile(await testPackage(id));
  assert.throws(() => plugins.publicFile(id, 'server/driver.mjs'));
}
async function listen(t, accept) {
  const server = createServer(accept).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return server.address().port;
}

serviceTest('VNC remembers passwords per endpoint across restarts and protects newer credentials from stale sessions', async t => {
  const { lan, dir } = await setup(t);
  await displayFixture(t, lan);
  const port = await listen(t, socket => socket.resume());
  const [host] = await lan.hostRequest('save', { name: 'fixture', mode: 'vnc', address: '127.0.0.1', port });
  const session = await local(lan,'vnc-open', host);
  assert.equal(await local(lan,'vnc-password-read', session), '');
  const [saved] = await local(lan,'vnc-password-save', { ...session, password: 'fixture-secret' });
  assert.equal(saved.hasPassword, true);
  assert.equal(saved.secret, undefined);
  assert.ok(!(await readFile(path.join(dir, 'lan-hosts', 'connections.json'), 'utf8')).includes('fixture-secret'));
  await assert.rejects(local(lan,'vnc-password-save', { ...session, password: '' }), /变更/);
  lan.close();

  const next = await createLanWorkspaces(dir,undefined,createOfficialPluginStore({directory:path.join(dir,'drivers'),catalogFile:path.join(dir,'catalog.json'),publicKey}));
  await displayFixture(t, next);
  try {
    const reopened = await local(next,'vnc-open', host);
    assert.equal(await local(next,'vnc-password-read', reopened), 'fixture-secret');
    await assert.rejects(local(next,'vnc-password-read', reopened, undefined, { token: 'visitor', ensureCurrent() {} }));
    await local(next,'vnc-password-save', { ...reopened, password: '' });
    const [cleared] = await next.hostRequest('list');
    assert.equal(cleared.hasPassword, false);
    const [edited] = await next.hostRequest('save', { ...host, password: 'edited-secret' });
    const [moved] = await next.hostRequest('save', { ...edited, address: 'localhost' });
    assert.notEqual(moved.id, host.id);
    assert.equal(moved.hasPassword, false);
  } finally { next.close(); }
});

test('Telnet negotiates interrupted IAC sequences, resizes and writes configured line endings', async t => {
  const { lan, plugins } = await setup(t);
  const accepted = Promise.withResolvers();
  const received = [];
  const port = await listen(t, socket => {
    socket.on('data', data => received.push(data));
    accepted.resolve(socket);
  });
  const [host] = await lan.hostRequest('save', { name: 'console', mode: 'telnet', address: '127.0.0.1', port, options: { terminalType: 'vt100', lineEnding: 'cr' } });
  await assert.rejects(lan.hostRequest('terminal-open', host), /Telnet 终端/);
  await install(plugins, 'telnet');
  const session = await lan.hostRequest('terminal-open', { id: host.id, cols: 100, rows: 40 });
  await assert.rejects(plugins.change('telnet','disable'), /正在处理任务/);
  const peer = await accepted.promise;
  peer.write(Buffer.from([255,253]));
  await delay(10);
  peer.write(Buffer.from([24,255,250,24,1,255,240,255,253,31,65,13,0,66]));
  let output = '';
  for (let i = 0; i < 60 && !output; i++) {
    await delay(10);
    output += Buffer.from((await lan.hostRequest('terminal-read', session)).data, 'base64').toString();
  }
  assert.equal(output, 'A\rB');
  await lan.hostRequest('terminal-resize', { ...session, cols: 132, rows: 49 });
  await lan.hostRequest('terminal-input', { ...session, text: 'go\r' });
  for (let i = 0; i < 60 && !Buffer.concat(received).includes('go\r\0'); i++) await delay(10);
  const wire = Buffer.concat(received);
  assert.ok(wire.includes('vt100'));
  assert.ok(wire.includes(Buffer.from([255,250,31,0,132,0,49,255,240])));
  assert.ok(wire.includes('go\r\0'));
  await lan.hostRequest('terminal-close', session);
  await plugins.change('telnet', 'disable');
  await assert.rejects(lan.hostRequest('terminal-open',host), /Telnet 终端/);
  await plugins.change('telnet', 'enable');
  const next = await lan.hostRequest('terminal-open',host);
  await lan.hostRequest('terminal-close',next);
  await plugins.change('telnet', 'uninstall');
  assert.equal((await lan.hostRequest('list'))[0].id, host.id);
});

test('serial sessions use saved line settings and remain desktop-local', async t => {
  const { lan, plugins } = await setup(t);
  const [host] = await lan.hostRequest('save', { mode: 'serial', name: 'line', address: 'com3', options: { baudRate: 9600, dataBits: 7, stopBits: 2, parity: 'odd', flowControl: 'software', lineEnding: 'lf' } });
  assert.equal(host.address, 'COM3');
  assert.deepEqual(lan.sharedHosts(false, {}), []);
  await assert.rejects(lan.hostRequest('protocol-devices', {mode:'serial'}), /串口驱动/);
  await assert.rejects(lan.hostRequest('terminal-open', host), /串口驱动/);
  await assert.rejects(lan.hostRequest('terminal-open', { id: host.id }, undefined, { token: 'guest', ensureCurrent() {} }), /桌面/);
  const id = 'serial-driver-' + process.platform + '-' + process.arch;
  await install(plugins, id);
  try { assert.ok(Array.isArray(await lan.hostRequest('protocol-devices', {mode:'serial'}))); }
  catch (error) {
    if (process.platform !== 'linux' || !error.message.includes('驱动不可用')) throw error;
    t.diagnostic('Serial device enumeration unavailable on this Linux runner: ' + error.message);
  }
  await plugins.change(id, 'uninstall');
  assert.equal((await lan.hostRequest('list'))[0].options.baudRate, 9600);
});

test('passive FTP sessions save login, start directory and transfer files through the workspace', async t => {
  const { lan, dir, plugins } = await setup(t);
  const ftp = await ftpFixture(), { port, files } = ftp;
  t.after(() => ftp.close());
  const [host] = await lan.hostRequest('save', { mode: 'ftp', name: 'files', address: '127.0.0.1', port, user: 'reader', password: 'demo', options: { startDirectory: '/incoming' } });
  assert.equal(host.hasPassword, true);
  assert.equal(host.password, undefined);
  await assert.rejects(lan.hostRequest('file-open',host), /FTP 与 FTPS/);
  await install(plugins, 'file-transfer');
  const session = await lan.hostRequest('file-open', { id: host.id });
  assert.deepEqual(session.workbench, { preview: false });
  await assert.rejects(plugins.change('file-transfer', 'uninstall'), /正在处理任务/);
  assert.deepEqual(ftp.credentials(), ['reader','demo','/incoming']);
  const listing = await lan.hostRequest('file-list', session);
  assert.equal(listing.entries[0].path, '/incoming/readme.txt');
  const dest = path.join(dir, 'download.txt');
  await lan.hostRequest('file-download', { ...session, path: listing.entries[0].path }, dest);
  assert.equal(await readFile(dest, 'utf8'), 'hello');
  const signal = AbortSignal.timeout(2000);
  lan.bindProtocolServices({registry:()=>plugins.snapshot().registry,signalProtocol(){}});
  const web = { token: 'visitor', access:{terminal:true,files:true}, ensureCurrent() {} };
  await assert.rejects(lan.hostRequest('file-open', {id:host.id}, undefined, {...web,access:{terminal:true}}),{status:403});
  await assert.rejects(lan.hostRequest('remove',host,undefined,{...web,access:{edit:true}}),{status:403});
  await assert.rejects(lan.hostRequest('import-preview',[host],undefined,{...web,access:{edit:true}}),{status:403});
  assert.deepEqual(lan.sharedHosts({}, {terminal:true}),[]);
  assert.equal(lan.sharedHosts({},web.access).length,1);
  const webFile = await lan.hostRequest('file-open', { id: host.id }, undefined, web);
  let downloaded;
  await lan.hostRequest('file-download', { ...webFile, path: listing.entries[0].path }, { signal, async download(name, stream) {
    assert.equal(name, 'readme.txt');
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    downloaded = Buffer.concat(chunks).toString();
  } }, web);
  assert.equal(downloaded, 'hello');
  await lan.hostRequest('file-upload', { ...webFile, path: listing.directory }, {
    name: 'web.txt', input: Readable.from([Buffer.from('visitor')]), signal,
  }, web);
  assert.equal(files.get('/incoming/web.txt').toString(), 'visitor');
  assert.equal(await lan.hostRequest('file-mkdir', { ...webFile, path: listing.directory, name: '子目录' }, undefined, web), '/incoming/子目录');
  await lan.hostRequest('file-upload', { ...webFile, path: '/incoming/子目录', transferId: 'shared-upload' }, {
    name: '文件.txt', input: Readable.from([Buffer.from('shared file')]), signal, sharedSource: true,
  }, web);
  const nested = await lan.hostRequest('file-list', { ...webFile, path: '/incoming/子目录', complete: true }, undefined, web);
  assert.equal(nested.entries[0].name, '文件.txt');
  assert.equal(files.get(nested.entries[0].path).toString(), 'shared file');
  await lan.hostRequest('file-remove', { ...webFile, path: listing.directory, name: '子目录' }, undefined, web);
  assert.equal(files.has(nested.entries[0].path), false);
  await lan.hostRequest('terminal-close', webFile, undefined, web);
  await writeFile(dest, 'uploaded');
  await lan.hostRequest('file-upload', { ...session, path: listing.directory }, dest);
  assert.equal(files.get('/incoming/download.txt').toString(), 'uploaded');
  await assert.rejects(lan.hostRequest('file-upload', { ...session, path: listing.directory }, dest), /同名/);
  await lan.hostRequest('terminal-close', session);
  await plugins.change('file-transfer','uninstall');
  assert.equal((await lan.hostRequest('list'))[0].hasPassword, true);
});

test('host import previews duplicates and invalid rows, stores metadata and uses the configured RDP endpoint', async t => {
  const {lan}=await setup(t);
  await displayFixture(t,lan);
  const {clientEndpoint}=await fixture('remote-desktop');
  const ssh = { mode: 'ssh', address: '192.0.2.5', user: 'ops', port: 22, platform: 'win32', name: 'Test host', group: 'Test', tags: ['api', 'api'], pinned: true, mac: '02-AB-34-56-78-90' };
  const rows = [ssh, { ...ssh, name: 'Duplicate' }, { ...ssh, port: 65536 }];
  const preview = await lan.hostRequest('import-preview', rows);
  assert.deepEqual(preview.map(item => !!item.error), [false, true, true]);
  assert.deepEqual(await lan.hostRequest('list'), []);
  const [host] = await lan.hostRequest('import-connections', rows);
  assert.deepEqual([host.group, host.tags, host.pinned, host.mac], ['Test', ['api'], true, '02:ab:34:56:78:90']);
  assert.equal(clientEndpoint(lan,host.id), '192.0.2.5:3389');
  await lan.hostRequest('save', { ...host, displayPort: 33899 });
  assert.equal(clientEndpoint(lan,host.id), '192.0.2.5:33899');
  await assert.rejects(lan.hostRequest('save', { ...host, mac: 'ff:ff:ff:ff:ff:ff' }), /MAC/);
  const [restored] = await lan.hostRequest('list');
  assert.equal(restored.mac, host.mac);
  const remote = { name: 'Desktop', address: '[::1]', mode: 'rdp', port: 3391, modules: { jar: true } };
  const desktop = (await lan.hostRequest('save', remote)).at(-1);
  assert.deepEqual(desktop.modules, { jar: false, nginx: false });
  assert.equal(clientEndpoint(lan,desktop.id), '[::1]:3391');
  assert.equal(lan.monitorTargets().at(-1).port, 3391);
  assert.equal((await lan.hostRequest('import-preview', [{ ...remote, mode: 'vnc', port: 5900 }]))[0].error, undefined);
});
const {rdpFixture}=await import('../scripts/desktop/rdp-fixture.mjs');
const {emptySharingServices}=await load('shared/sharing');
const {createProjectHost}=await load('server/project-host');
const {createProjectStore}=await load('server/project-store');
serviceTest('browser RDP selects only saved targets, relays display and input, and revokes isolated sessions', { timeout: 12000 }, async t => {
  const {dir:folder,lan}=await setup(t);
  const fixture = await rdpFixture();
  const overrides = { DEVKIT_RDP_DRIVE_ROOT: path.join(folder, 'drive-root'), DEVKIT_GUACD_DRIVE_ROOT: '', DEVKIT_GUACD_HOST: '127.0.0.1', DEVKIT_GUACD_PORT: String(fixture.port), DEVKIT_GUACD_TLS: 'false' };
  const previous = Object.fromEntries(Object.keys(overrides).map(key => [key, process.env[key]]));
  Object.assign(process.env, overrides);
  const store = await createProjectStore(folder);
  const cleanup = [];
  t.after(async () => {
    for (const close of cleanup.reverse()) await close();
    lan.close(); await store.close(); await fixture.close();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }

  });
  await mkdir(path.join(folder, '.vite'));
  await writeFile(path.join(folder, '.vite', 'manifest.json'), JSON.stringify({ 'portal.html': { file: 'portal.html' } }));
  await writeFile(path.join(folder, 'portal.html'), 'portal');
  const host = await createProjectHost(store, folder, { lan: () => lan, pluginServices: await displayFixture(t, lan) });
  cleanup.push(() => host.stop());
  const [target] = await lan.hostRequest('save', { mode: 'ssh', name: 'RDP fixture', address: '192.0.2.32', platform: 'win32', user: 'ssh-placeholder', port: 22, displayPort: 3390 });
  const services = emptySharingServices(), permitted = emptySharingServices(), unprivileged = emptySharingServices();
  for (const value of [services, permitted, unprivileged]) value['lan-hosts'].enabled = true;
  services['lan-hosts'].rdp = permitted['lan-hosts'].rdp = true;
  for (const value of [services, permitted]) Object.assign(value['lan-hosts'], { files: true, terminal: true });
  const password = 'fixture-rdp-portal-password';
  const settings = { host: '127.0.0.1', password, services, visitors: [
    { name: 'rdp-visitor', password, services: permitted }, { name: 'viewer', password, services: unprivileged },
  ] };
  for (let attempt = 0; ; attempt++) {
    const probe = net.createServer().listen(0, settings.host);
    await once(probe, 'listening');
    settings.port = probe.address().port;
    await new Promise(resolve => probe.close(resolve));
    try {
      await host.start(settings);
      break;
    } catch (error) {
      if (error.code !== 'EADDRINUSE' || attempt === 2) throw error;
    }
  }
  const origin = `http://${settings.host}:${settings.port}`;
  const post = (route, body, cookie = '', headerOrigin = origin) => fetch(`${origin}/api/${route}`, {
    method: 'POST', headers: { Cookie: cookie, Origin: headerOrigin, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000),
  });
  async function login(visitor) {
    const result = await post('sharing/login', { visitor, password });
    assert.equal(result.status, 200);
    return result.headers.get('set-cookie').split(';')[0];
  }
  const denied = await login('viewer'), allowed = await login('rdp-visitor'), other = await login();
  const credentials = { id: target.id, username: '测试🖥️', password: 'one-time-rdp-password', domain: 'FIXTURE', trustCertificate: true, hostname: '198.51.100.17', port: 1111 };
  assert.equal((await post('lan-hosts/rdp-open', credentials)).status, 401);
  assert.equal((await post('lan-hosts/rdp-open', credentials, denied)).status, 403);
  assert.equal((await post('lan-hosts/rdp-open', credentials, allowed, 'http://example.test')).status, 403);
  assert.equal((await post('lan-hosts/rdp-open', { ...credentials, id: 'missing' }, allowed)).status, 404);
  assert.equal(fixture.connections.length, 0);
  const response = await post('lan-hosts/rdp-open', credentials, allowed);
  assert.equal(response.status, 200);
  const id = response.headers.get('x-devkit-session'), reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  cleanup.push(() => reader.cancel().catch(() => {}));
  assert.ok(id);
  let output = '';
  while (!output.includes('4.sync,4.1000;')) {
    const chunk = await reader.read();
    assert.equal(chunk.done, false);
    output += chunk.value;
  }
  const [upstream] = fixture.connections;
  assert.deepEqual([upstream.hostname, upstream.port, upstream.username, upstream.password, upstream.domain, upstream['cert-tofu']],
    ['192.0.2.32', '3390', credentials.username, credentials.password, 'FIXTURE', 'true']);
  assert.deepEqual([upstream['disable-copy'], upstream['disable-paste']], ['false', 'false']);
  assert.equal(response.headers.get('x-devkit-file-access'), '1');
  const drive = upstream['drive-path'];
  assert.equal(upstream['drive-name'], 'DevKit');
  const bytes = Buffer.from([0,255,0,78,13,10]);
  const upload = (name, cookie) => fetch(origin + '/api/lan-hosts/rdp-file-upload?' + new URLSearchParams({ id, name }), {
    method: 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/octet-stream' }, body: bytes,
  });
  assert.equal((await upload('other.bin', other)).status, 404);
  assert.equal((await upload('denied.bin', denied)).status, 403);
  assert.equal((await upload('../escape.bin', allowed)).status, 400);
  assert.equal((await upload('传输.bin', allowed)).status, 200);
  assert.deepEqual(await readFile(path.join(drive, '传输.bin')), bytes);
  assert.equal((await upload('传输.bin', allowed)).status, 409);
  const text = '会话剪贴板'.repeat(5000);
  assert.equal((await post('lan-hosts/rdp-clipboard', { id, text }, other)).status, 404);
  assert.equal((await post('lan-hosts/rdp-clipboard', { id, text }, denied)).status, 403);
  assert.equal((await post('lan-hosts/rdp-clipboard', { id, text: '中'.repeat(90000) }, allowed)).status, 400);
  assert.equal((await post('lan-hosts/rdp-clipboard', { id, text }, allowed)).status, 200);
  assert.equal((await post('lan-hosts/rdp-clipboard', { id, text: 'a'.repeat(131072) }, allowed)).status, 400);
  assert.equal(output.includes(credentials.password), false);
  assert.equal((await post('lan-hosts/rdp-input', { id, messages: [['key', '65', '1']] }, other)).status, 404);
  assert.equal((await post('lan-hosts/rdp-close', { id }, other)).status, 404);
  assert.equal((await post('lan-hosts/rdp-input', { id, messages: [['select', 'ssh']] }, allowed)).status, 400);
  assert.equal((await post('lan-hosts/rdp-input', { id, messages: [['key', '65', '1'], ['mouse', '80', '40', '1']] }, allowed)).status, 200);
  for (let attempt = 0; attempt < 25 && !fixture.messages.some(message => message[0] === 'mouse'); attempt++) await delay(20);
  const chunks = fixture.messages.filter(([op]) => op === 'blob').map(row => Buffer.from(row[2], 'base64'));
  assert.deepEqual(Buffer.concat(chunks), Buffer.from(text));
  assert.ok(fixture.messages.some(message => message.join(',') === 'key,65,1'));
  assert.ok(fixture.messages.some(message => message.join(',') === 'mouse,80,40,1'));
  const vnc = (await lan.hostRequest('save', { mode: 'vnc', name: 'VNC', address: '192.0.2.44', port: 5901 })).at(-1);
  const vncResponse = await post('lan-hosts/rdp-open', { id: vnc.id, password: 'test-vnc', protocol: 'rdp' }, allowed);
  assert.equal(vncResponse.status, 200);
  assert.equal(vncResponse.headers.get('x-devkit-file-access'), '0');
  assert.deepEqual(fixture.messages.filter(([command]) => command === 'select').at(-1), ['select', 'vnc']);
  assert.equal(fixture.connections.at(-1).port, '5901');
  await vncResponse.body.cancel();

  const hello = 'RFB 003.008\n';
  let peer;
  const listener = net.createServer(socket => {
    peer = socket;
    socket.on('error', () => {});
    socket.write(hello.slice(0, 3));
    setImmediate(() => socket.write(hello.slice(3)));
  }).listen(0, '127.0.0.1');
  await once(listener, 'listening');
  cleanup.push(() => { peer?.destroy(); return new Promise(resolve => listener.close(resolve)); });
  const directHost = (await lan.hostRequest('save', { mode: 'vnc', name: 'VNC direct', address: '127.0.0.1', port: listener.address().port })).at(-1);
  const directLogin = await login('rdp-visitor');
  const openDirect = (hostId, cookie) => post('lan-hosts/vnc-open', { id: hostId, port: 1, address: '192.0.2.99' }, cookie);
  assert.equal((await openDirect(directHost.id, denied)).status, 403);
  assert.equal((await openDirect(target.id, directLogin)).status, 400);
  const direct = await openDirect(directHost.id, directLogin);
  assert.equal(direct.status, 200);
  assert.equal(direct.headers.get('content-type'), 'application/octet-stream');
  const directId = direct.headers.get('x-devkit-session');
  const directReader = direct.body.getReader();
  cleanup.push(() => directReader.cancel().catch(() => {}));
  let greeting = '';
  while (greeting.length < hello.length) {
    const { done, value } = await directReader.read();
    assert.equal(done, false);
    greeting += Buffer.from(value).toString();
  }
  assert.equal(greeting, hello);
  const input = { id: directId, data: Buffer.from(hello).toString('base64') };
  assert.equal((await post('lan-hosts/vnc-input', input, other)).status, 404);
  assert.equal((await post('lan-hosts/vnc-input', { ...input, data: '!!!!' }, directLogin)).status, 400);
  assert.equal((await post('lan-hosts/rdp-clipboard', { id: directId, text: 'hello' }, directLogin)).status, 400);
  const inputReceived = once(peer, 'data');
  assert.equal((await post('lan-hosts/vnc-input', input, directLogin)).status, 200);
  assert.equal((await inputReceived)[0].toString(), hello);
  const peerClosed = once(peer, 'close');
  await host.start({ ...settings, password: '', visitors: [{ name: 'rdp-visitor', services: unprivileged }, { name: 'viewer', services: unprivileged }] });
  assert.equal((await post('lan-hosts/rdp-input', { id, messages: [['key', '65', '0']] }, allowed)).status, 401);
  assert.equal((await post('lan-hosts/rdp-open', credentials, await login('rdp-visitor'))).status, 403);
  for (let attempt = 0; attempt < 25 && fixture.sockets.size; attempt++) await delay(20);
  assert.equal(fixture.sockets.size, 0);
  await peerClosed;
  // Revocation closes the transport before asynchronous drive cleanup completes.
  for (let attempt = 0; attempt < 60; attempt++) {
    const exists = await readFile(path.join(drive, '传输.bin')).then(() => true, error => {
      if (error.code !== 'ENOENT') throw error;
      return false;
    });
    if (!exists) break;
    await delay(20);
  }
  await assert.rejects(readFile(path.join(drive, '传输.bin')), { code: 'ENOENT' });
  const audit = await host.audit();
  assert.ok(audit.some(item => item.action === 'lan-hosts.rdp-open' && item.visitor === 'rdp-visitor' && item.outcome === 'ok'));
  assert.ok(audit.some(item => item.action === 'lan-hosts.rdp-open' && item.detail === 'suyh1/remote-desktop/protocols/rdp'));
  assert.equal(JSON.stringify(audit).includes(credentials.password), false);
});
