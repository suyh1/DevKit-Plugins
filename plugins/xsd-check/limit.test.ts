import { it, expect } from 'vitest';
import { boundedInstantiate } from './limit.mjs';
it('accepts only the bounded form of the pinned memory and enforces 64 MiB', async () => {
  const header = [0, 97, 115, 109, 1, 0, 0, 0];
  const mem = [5, 7, 1, 1, 133, 2, 128, 128, 2];
  const exports = [7, 5, 1, 1, 109, 2, 0];
  const wasm = await boundedInstantiate(new Uint8Array([...header, ...mem, ...exports]), {});
  const memory = wasm.instance.exports.m;
  expect(() => memory.grow(1024 - 261)).not.toThrow();
  expect(() => memory.grow(1)).toThrow();
  expect(() => boundedInstantiate(new Uint8Array(header), {})).toThrow(/内存/);
});
