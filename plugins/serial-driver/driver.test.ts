import { expect, it } from 'vitest';
import { once } from 'node:events';
import { MockBinding } from '@serialport/binding-mock';
import { openSerial, serialFailure } from './serial.mjs';
import { buildPlugin } from './build.mjs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';

it.each([
  ['EBUSY', '占用'], ['EACCES','访问权限'], ['ENOENT','已断开'], ['EIO','通信参数'],
])('串口错误 %s 不回显原始设备路径', (code, text) => {
  const message = serialFailure({code, message:'/private/device'});
  expect(message).toContain(text);
  expect(message).not.toContain('/private');
});

it('preserves line endings, flow control and close behavior with a simulated port', async () => {
  const host = { address:'COM3', baudRate:9600, dataBits:7, stopBits:2, parity:'odd', flowControl:'software', lineEnding:'lf' };
  MockBinding.createPort('COM3', { echo:true });
  const port = await openSerial(host, MockBinding);
  try {
    const input = once(port.stream, 'data');
    await port.input('ok\r');
    expect((await input)[0].toString()).toBe('ok\n');
    expect(port.stream.settings.baudRate).toBe(9600);
    expect(port.stream.settings.xon).toBe(true);
  } finally { await port.dispose(); }
  expect(port.stream.isOpen).toBe(false);
  await expect(openSerial({ ...host, address:'COM4' }, MockBinding)).rejects.toThrow('未发现');
});

it.each(['win32-x64','linux-x64','linux-arm64','darwin-arm64'])('embeds only native binaries for %s', async target => {
  const files = await buildPlugin(target);
  const binary = files['server/binding.node'];
  if (target.startsWith('linux-')) {
    for (const file of [binary, files['server/binding-musl.node']]) {
      expect(file.subarray(0,4).toString()).toBe('\x7fELF');
      expect(file.readUInt16LE(18)).toBe(target === 'linux-x64' ? 62 : 183);
    }
  } else if (target === 'win32-x64') {
    expect(binary.subarray(0,2).toString()).toBe('MZ');
    expect(binary.readUInt16LE(binary.readUInt32LE(60) + 4)).toBe(0x8664);
  } else {
    expect(binary.readUInt32BE(0)).toBe(0xcafebabe);
    const arches = Array.from({ length: binary.readUInt32BE(4) }, (_, i) => binary.readUInt32BE(8 + i*20));
    expect(arches).toContain(0x0100000c);
  }
});

it('runs the native helper in isolation and releases its files', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'serial-plugin-'));
  try {
    const files = await buildPlugin(process.platform + '-' + process.arch);
    for (const [name, bytes] of Object.entries(files)) {
      if (name.startsWith('server/')) await writeFile(path.join(dir,path.basename(name)), bytes);
    }
    const driver = await import(/* @vite-ignore */ pathToFileURL(path.join(dir,'driver.mjs')).href);
    try { expect(Array.isArray(await driver.serialDevices())).toBe(true); }
    catch (error) {
      // Linux containers often omit the udev database and the udevadm tool.
      if (process.platform !== 'linux' || !error.message.includes('驱动不可用')) throw error;
    }
  } finally { await rm(dir, { recursive:true, force:true }); }
}, 20000);
