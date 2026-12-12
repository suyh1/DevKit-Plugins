import { realpath, stat } from 'node:fs/promises';
import { SerialPortStream } from '@serialport/stream';
async function serialBinding() {
  const { autoDetect } = await import('@serialport/bindings-cpp');
  return autoDetect();
}
export async function serialDevices() {
  return (await (await serialBinding()).list()).map(({ path, manufacturer, pnpId }) => ({ path, manufacturer, pnpId }));
}
export async function openSerial(host, binding) {
  binding ??= await serialBinding();
  if (!(await binding.list()).some(port => port.path === host.address)) {
    const unixSerial = /^\/dev\/(?:cu\.[\w.-]+|tty[\w.-]+|serial\/by-id\/[\w.:+-]+)$/;
    const resolved = process.platform === 'win32' || !unixSerial.test(host.address) ? '' : await realpath(host.address).catch(() => '');
    if (!unixSerial.test(resolved) || !(await stat(resolved).catch(() => null))?.isCharacterDevice())
      throw new Error('未发现此串口，请接入设备并刷新端口列表。');
  }
  const { baudRate, dataBits, stopBits, parity, flowControl } = host;
  const stream = new SerialPortStream({ binding, path: host.address, baudRate, dataBits, stopBits, parity,
    rtscts: flowControl === 'hardware', xon: flowControl === 'software', xoff: flowControl === 'software', autoOpen: false });
  await new Promise((resolve, reject) => stream.open(error => error
    ? reject(new Error(/permission|access is denied|EACCES|EPERM/i.test(error.message)
      ? '当前账号没有串口访问权限，请检查主机上的设备权限。' : '无法打开串口，请确认设备在线且未被其他程序占用。'))
    : resolve()));
  const dispose = () => new Promise(resolve => { if (stream.isOpen) stream.close(() => resolve()); else resolve(); });
  return { client: stream, stream, dispose, input(text) {
    const ending = { cr: '\r', lf: '\n', crlf: '\r\n' }[host.lineEnding];
    return new Promise((resolve, reject) => stream.write(text.replace(/\r\n|\r/g, ending), error => error ? reject(error) : resolve()));
  } };
}
