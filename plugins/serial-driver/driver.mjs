import { fork } from 'node:child_process';

// Keep native code out of the long-lived host. Windows releases the loaded
// binary when the helper exits, so a closed port can be updated or uninstalled.
async function start(host) {
  const child = fork(new URL('serial.cjs', import.meta.url), [], {
    silent: true, windowsHide: true, execArgv: [],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  });
  child.stderr.resume();
  child.stdin.on('error', () => {});
  const closed = new Promise(resolve => {
    child.once('exit', resolve);
    child.once('error', () => { if (!child.pid) resolve(); });
  });
  const dispose = async () => {
    if (child.connected) child.disconnect();
    const timer = setTimeout(() => child.kill(), 1500);
    try { await closed; } finally { clearTimeout(timer); }
  };
  let timer;
  try {
    const result = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error('串口驱动启动超时，请检查设备后重试。')), 12000);
      child.once('error', () => reject(Error('无法启动串口驱动，请检查安装后重试。')));
      child.once('exit', () => reject(Error('串口驱动已退出，请检查设备后重试。')));
      child.once('message', data => data.error ? reject(Error(data.error)) : resolve(data));
      child.send({ host });
    });
    if (!host) { await dispose(); return result.ports; }
    const pending = new Map();
    let serial = 0;
    const rejectPending = () => {
      for (const request of pending.values()) request.reject(Error('串口已断开，还有数据未确认写入。'));
      pending.clear();
    };
    child.on('message', ({id,error}) => {
      const wait = pending.get(id);
      if (!wait) return;
      pending.delete(id);
      if (error) wait.reject(Error(error)); else wait.resolve();
    });
    child.once('exit', rejectPending);
    const send = bytes => new Promise((resolve, reject) => child.stdin.write(bytes, error => error ? reject(error) : resolve()));
    return {
      client: child, stream: child.stdout, dispose, send,
      input(text) {
        return new Promise((resolve,reject) => {
          if (!child.connected) return reject(Error('串口已断开。'));
          const id = ++serial;
          pending.set(id,{resolve,reject});
          child.send({id,text},error => {
            if (error && pending.delete(id)) reject(Error('无法发送，串口驱动已退出。'));
          });
        });
      },
    };
  } catch (error) {
    await dispose();
    throw error;
  } finally { clearTimeout(timer); }
}

let scanning;
export const serialDevices = () => scanning ??= start().finally(() => { scanning = undefined; });
export const openSerial = ({ address, baudRate, dataBits, stopBits, parity, flowControl, lineEnding }) =>
  start({ address, baudRate, dataBits, stopBits, parity, flowControl, lineEnding });

export const sessionKind = 'device';
export const listDevices = serialDevices;
export const openSession = host => openSerial({ ...host.options, address:host.address });
