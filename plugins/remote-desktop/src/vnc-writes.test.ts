import { expect, it } from 'vitest';
import { VncWrites } from './vnc-writes';

it('coalesces pending input without dropping releases or reusing mutable noVNC memory', async () => {
  const output: Uint8Array[] = [];
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const queue = new VncWrites(async bytes => {
    output.push(bytes);
    if (output.length === 1) await gate;
  }, error => { throw error; });
  const input = Uint8Array.of(4, 1);
  queue.send(input);
  input[1] = 0;
  queue.send(input);
  await Promise.resolve();
  for (let i = 0; i < 200; i++) queue.send(Uint8Array.of(i));
  queue.send(new Uint8Array(65536).fill(99));
  expect(output).toHaveLength(1);
  expect([...output[0]]).toEqual([4, 1, 4, 0]);
  expect(queue.bufferedAmount).toBe(65536 + 204);
  release();
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(output.map(bytes => bytes.length)).toEqual([4, 65536, 200]);
  expect([...output[1].slice(0, 200)]).toEqual(Array.from({ length: 200 }, (_, i) => i));
  expect(queue.bufferedAmount).toBe(0);
  queue.send(input);
  queue.close();
  await Promise.resolve();
  expect(output).toHaveLength(3);
});

it('keeps the oldest in-flight write visible until it settles', async () => {
  const gate = Promise.withResolvers<void>();
  const queue = new VncWrites(() => gate.promise, error => {throw error;});
  queue.send(Uint8Array.of(1));
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(queue.queueDelayMs).toBeGreaterThan(0);
  gate.resolve();
  await gate.promise;
  expect(queue.queueDelayMs).toBe(0);
});
