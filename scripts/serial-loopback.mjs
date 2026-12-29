// Linux CI only. Exercise the candidate's unmodified helper and native binding.
// Only discovery is synthetic. All I/O goes through the kernel PTY allocated below.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {tmpdir} from 'node:os';
import {basename,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import JSZip from 'jszip';

assert.equal(process.platform,'linux','Requires an isolated Linux PTY');
const target=process.platform+'-'+process.arch;
const catalog=JSON.parse(await readFile(new URL('../dist/catalog-candidate.json',import.meta.url)));
const pkg=catalog.plugins.find(p=>p.logicalId==='serial-driver'&&p.platforms.includes(target));
assert.ok(pkg&&basename(pkg.filename)===pkg.filename);
const data=await readFile(new URL('../dist/'+pkg.filename,import.meta.url));
assert.equal(createHash('sha256').update(data).digest('hex'),pkg.sha256);
const zip=await JSZip.loadAsync(data,{checkCRC32:true});
const dir=await mkdtemp(join(tmpdir(),'devkit-serial-'));
const prevPath=process.env.PATH;
let peer;
try {
  for(const file of ['driver.mjs','serial.cjs','binding.node','binding-musl.node'])
    await writeFile(join(dir,file),await zip.file('server/'+file).async('nodebuffer'));
  const driver=await import(pathToFileURL(join(dir,'driver.mjs')));
  // The master stays private to Python. Its only input is received over the PTY.
  peer=spawn('python3',['-u','-c',String.raw`
import os, pty, tty, signal
signal.alarm(35)
master, slave = pty.openpty()
tty.setraw(slave)
print(os.ttyname(slave))
while True:
    packet = os.read(master, 4096)
    if not packet:
        break
    view = memoryview(bytes(b ^ 0x55 for b in packet))
    while len(view):
        view = view[os.write(master, view):]
`],{stdio:['ignore','pipe','inherit']});
  const lines=createInterface({input:peer.stdout});
  const [address]=await Promise.race([
    once(lines,'line'),
    once(peer,'exit').then(([code])=>{throw Error('PTY peer exited: '+code)})
  ]);
  assert.match(address,/^\/dev\/pts\/\d+$/);
  // Linux discovery omits pseudo terminals. Keep the only advertised address
  // scoped to this child process and never fall back to a physical device.
  await writeFile(join(dir,'udevadm'),`#!/bin/sh
set -eu
test "$1" = info && test "$2" = -e || exit 2
printf '%s\\n' 'P: /devices/virtual/tty/ttyUSB0' 'N: ttyUSB0' 'E: DEVNAME=${address}'
`,{mode:0o700});
  process.env.PATH=dir+':'+prevPath;
  assert.deepEqual((await driver.listDevices()).map(p=>p.path),[address]);
  const options={baudRate:115200,dataBits:8,stopBits:1,parity:'none',flowControl:'none',lineEnding:'crlf'};
  for(let cycle=1;cycle<=2;cycle++){
    const session=await driver.openSession({address,options});
    const frame=Buffer.from([0,255,0x11,0x13,13,10,128,cycle]);
    const outgoing=Buffer.concat([Buffer.from('DevKit 串口\r\n'),frame]);
    const expected=outgoing.map(b=>b^0x55);
    let timer;
    try {
      const reply=new Promise((accept,reject)=>{
        let bytes=Buffer.alloc(0);
        timer=setTimeout(()=>reject(Error('PTY reply timeout, bytes='+bytes.length)),7000);
        session.stream.on('data',chunk=>{
          bytes=Buffer.concat([bytes,chunk]);
          if(bytes.length>=expected.length)accept(bytes);
        });
        session.stream.once('error',reject);
        session.stream.once('end',()=>reject(Error('PTY session closed early')));
      });
      await session.input('DevKit 串口\r');
      await session.send(frame);
      assert.deepEqual(await reply,expected);
    } finally {
      clearTimeout(timer);
      await session.dispose();
    }
    assert.ok(session.client.exitCode!==null||session.client.signalCode!==null);
    console.log(JSON.stringify({id:pkg.id,sha256:pkg.sha256,cycle,bytes:expected.length,discovery:'fixture',peer:'Linux PTY',driver:'native',closed:true}));
  }
} finally {
  process.env.PATH=prevPath;
  if(peer?.exitCode===null)peer.kill();
  await rm(dir,{recursive:true,force:true});
}

