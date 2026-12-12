import { openSerial, serialDevices } from './serial.mjs';

let port;
process.once('disconnect', async () => {
  await port?.dispose();
  process.exit(0);
});
process.once('message', async ({ host }) => {
  try {
    if (!host) {
      process.send({ ports: await serialDevices() });
      return;
    }
    port = await openSerial(host);
    port.stream.once('error', () => process.exit(1));
    port.stream.once('close', () => process.exit(0));
    port.stream.pipe(process.stdout);
    process.stdin.pipe(port.stream);
    process.send({ ready: true });
  } catch (error) {
    const message = /串口/.test(error.message) ? error.message : '串口驱动不可用，请检查主机平台、驱动与设备权限。';
    if (process.connected) process.send({ error: message });
  }
});
