import { afterEach, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Duplex, Readable } from 'node:stream';
import { openDrive } from './service/rdp-drive.mjs';
import { peerSocket, localDriveRoot } from './service/guacd-local.mjs';
import { open } from './service/index.mjs';

vi.mock('devkit:service', () => ({
  webTransferLimit: 128 * 1024 * 1024,
  acquireWorkspaceLease: async () => () => {},
  fail: (status:number, message:string) => { throw Object.assign(Error(message),{status}); },
}));
const fake = vi.hoisted(() => ({ socket: vi.fn(), root: vi.fn() }));
vi.mock('node:net', async importOriginal => ({ ...await importOriginal<typeof import('node:net')>(), createConnection: fake.socket }));
vi.mock('./service/guacd-local.mjs', async importOriginal => ({
  ...await importOriginal<typeof import('./service/guacd-local.mjs')>(), localDriveRoot: fake.root,
}));

const folders:string[] = [];
async function isolated() {
  const dir = await mkdtemp(path.join(tmpdir(),'devkit-rdp-test-'));
  folders.push(dir);
  return dir;
}
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  for (const dir of folders.splice(0)) await rm(dir, {force:true,recursive:true});
});

it('only recognizes an established reverse socket owned by the local gateway user', async () => {
  const socket = { remotePort:4822, localPort:49152, remoteAddress:'127.0.0.1', localAddress:'127.0.0.1' };
  const row = '0: 0100007F:12D6 0100007F:C000 01 0 0 0 1234 0 52';
  expect(peerSocket(row, socket,1234)).toBe('socket:[52]');
  expect(peerSocket(row.replaceAll('0100007F','0000000000000000FFFF00000100007F'),socket,1234)).toBe('socket:[52]');
  const v6 = row.replaceAll('0100007F','00000000000000000000000001000000');
  expect(peerSocket(v6,socket,1234)).toBeUndefined();
  expect(peerSocket(v6,{...socket,remoteAddress:'::1',localAddress:'::1'},1234)).toBe('socket:[52]');
  expect(peerSocket(row.replace('0100007F','0100000A'),socket,1234)).toBeUndefined();
  expect(peerSocket(row.replace(' 01 ',' 0A '),socket,1234)).toBeUndefined();
  expect(peerSocket(row,socket,1000)).toBeUndefined();
  expect(peerSocket(row,{...socket,localPort:2222},1234)).toBeUndefined();
  const actual = await vi.importActual<typeof import('./service/guacd-local.mjs')>('./service/guacd-local.mjs');
  expect(await actual.localDriveRoot({host:'gateway.example.org', port:4822}, socket, new AbortController().signal)).toBeUndefined();
});

it('keeps automatic drives private, rejects overwrite and cleans up exactly the session', async () => {
  const root = await isolated();
  const first = await openDrive({},root), second = await openDrive({},root);
  const dir = first.options['drive-path'];
  expect(dir).not.toBe(second.options['drive-path']);
  if (process.platform !== 'win32') {
    expect((await stat(dir)).mode & 0o777).toBe(0o700);
    expect((await stat(path.dirname(dir))).mode & 0o777).toBe(0o700);
  }
  const signal = new AbortController().signal;
  const upload = (name:string, verify=()=>{}) => first.upload({ name, signal, input:Readable.from([Buffer.from('test')]) }, signal, verify);
  await upload('readme.txt');
  expect(await readFile(path.join(dir,'readme.txt'),'utf8')).toBe('test');
  if (process.platform !== 'win32') expect((await stat(path.join(dir,'readme.txt'))).mode & 0o777).toBe(0o600);
  await expect(upload('readme.txt')).rejects.toMatchObject({status:409});
  await expect(upload('../escape')).rejects.toMatchObject({status:400});
  await expect(upload('private.txt',()=>{ throw Error('revoked'); })).rejects.toThrow('revoked');
  expect(await readdir(dir)).toEqual(['readme.txt']);
  await first.close();
  expect(await readdir(root)).toHaveLength(1);
  await second.close();
  expect(await readdir(root)).toEqual([]);
});

async function connect(root:string, trusted:boolean, allowFiles=true, supports=true) {
  const message = (...args:string[]) => args.map(v=>v.length+'.'+v).join(',')+';';
  let connectText = '';
  fake.socket.mockImplementationOnce(()=>{
    const socket = Object.assign(new Duplex({ read() {}, write(data, _encoding, done) {
      const chunk = String(data);
      if (chunk.includes('6.select')) this.push(message('args','hostname','port',...(supports?['enable-drive','drive-name','drive-path']:[])));
      if (chunk.includes('7.connect')) { connectText=chunk; this.push(message('ready','1')); }
      done();
    }}),{ setNoDelay() {return this;} });
    queueMicrotask(()=>socket.emit('connect'));
    return socket;
  });
  const lan = {displayHosts:{ find:()=>{} }, displayTarget:()=>({address:'192.0.2.11', port:3389,protocol:'rdp'})};
  const plugin = await open({managers:{lan:()=>lan}});
  const status:any[]=[];
  await plugin.shared('rdp-open', {id:'example',username:'test',remoteAdmin:true}, {
    token:'token', remoteAdmin:trusted, access:{rdp:true,files:allowFiles,terminal:true},
    coordinator:lan,ensureCurrentSession(){}, manage:(_token:string, cb:Function)=>cb({closed:false}),
    sessionStream:{ signal:new AbortController().signal, async write(_id:string,_display:unknown,_signal:unknown, enabled:boolean,notice:string){
      status.push(enabled,notice);
      if(enabled) expect(await readdir(root)).toHaveLength(1);
    } },
  });
  expect(await readdir(root)).toEqual([]);
  await plugin.close();
  return {status,connectText};
}

it('never accepts admin from the payload and preserves manual gateway mappings', async () => {
  const root = await isolated();
  vi.stubEnv('DEVKIT_RDP_DRIVE_ROOT','');
  vi.stubEnv('DEVKIT_GUACD_DRIVE_ROOT','');
  fake.root.mockResolvedValue(root);
  expect((await connect(root,false)).status).toEqual([false,undefined]);
  expect((await connect(root,true,false)).status).toEqual([false,undefined]);
  expect((await connect(root,true,true,false)).status).toEqual([false,'unsupported']);
  expect(localDriveRoot).not.toHaveBeenCalled();
  const admin = await connect(root,true);
  expect(admin.status).toEqual([true,'auto']);
  expect(admin.connectText).toContain('devkit-rdp-');
  fake.root.mockResolvedValue(undefined);
  expect((await connect(root,true)).status).toEqual([false,'configure']);
  vi.stubEnv('DEVKIT_GUACD_DRIVE_ROOT','/mnt/transfer');
  expect((await connect(root,true)).status).toEqual([false,'configure']);
  vi.stubEnv('DEVKIT_RDP_DRIVE_ROOT',root);
  const explicit = await connect(root,false);
  expect(explicit.status).toEqual([true,undefined]);
  expect(explicit.connectText).toContain('/mnt/transfer/session-');
  expect(localDriveRoot).toHaveBeenCalledTimes(2);
});
