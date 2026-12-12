import { expect, it } from 'vitest';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { openTelnet } from './driver.mjs';

it('handles split negotiations and configured line endings over a loopback connection', async () => {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const connected = once(server, 'connection');
  const session = await openTelnet({address: '127.0.0.1', port: server.address().port, terminalType:'vt100', lineEnding:'cr'}, { cols:80, rows:24 });
  const [peer] = await connected;
  try {
    const received = [];
    peer.on('data', chunk => received.push(chunk));
    const data = once(session.stream, 'data');
    peer.write(Buffer.from([255,253]));
    peer.write(Buffer.from([24,255,250,24,1,255,240,255,253,31,65,13,0,66]));
    expect((await data)[0].toString()).toBe('A\rB');
    session.resize({cols:132,rows:49});
    await session.input('go\r');
    await expect.poll(() => Buffer.concat(received).includes('go\r\0')).toBe(true);
    expect(Buffer.concat(received).includes('vt100')).toBe(true);
    expect(Buffer.concat(received).includes(Buffer.from([255,250,31,0,132,0,49,255,240]))).toBe(true);
  } finally { session.client.destroy(); peer.destroy(); server.close(); }
});
