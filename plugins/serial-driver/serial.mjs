import { realpath, stat } from 'node:fs/promises';
import { SerialPortStream } from '@serialport/stream';
async function serialBinding() {
  try {
    const { autoDetect } = await import('@serialport/bindings-cpp');
    return autoDetect();
  } catch {
    throw new Error('主机串口驱动未安装或不兼容，请核对运行主机平台与驱动版本。');
  }
}
export function serialFailure(error) {
  const reason = String(error?.code || '') + ' ' + String(error?.message || '');
  if (/busy|EBUSY|EAGAIN|resource temporarily unavailable|could not lock|in use|sharing violation|already open/i.test(reason))
    return '串口正被占用，请关闭占用该端口的会话或程序后重试。';
  if (/permission|access is denied|EACCES|EPERM/i.test(reason))
    return '当前账号没有串口访问权限，请检查运行主机的设备权限。';
  if (/disconnected|unplug|ENODEV|ENOENT|not found|no such file|cannot find/i.test(reason))
    return '串口设备已断开，请重新接入设备并刷新端口列表。';
  return '无法打开串口，请核对设备与通信参数。';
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
    ? reject(new Error(serialFailure(error)))
    : resolve()));
  const dispose = () => new Promise(resolve => { if (stream.isOpen) stream.close(() => resolve()); else resolve(); });
  return { client: stream, stream, dispose, input(text) {
    const ending = { cr: '\r', lf: '\n', crlf: '\r\n' }[host.lineEnding];
    return new Promise((resolve, reject) => stream.write(text.replace(/\r\n|\r/g, ending), error => error ? reject(error) : resolve()));
  } };
}
