import { it, expect } from 'vitest';
import { displayedBytes, frameLayout, frameJson } from './frame-layout';

it('counts the same bytes as the sender for mixed input', () => {
  expect(displayedBytes('text', '帧📦')).toBe(7);
  expect(displayedBytes('hex', '0xEF:0xBA 0x22')).toBe(3);
  expect(displayedBytes('hex', '0xAF 1')).toBeNull();
});
it('shows known offsets until a field consumes the remaining bytes', () => {
  const layout = frameLayout([
    { name: 'head', type: 'u16be' },
    { name: 'body', type: 'utf8', length: 5 },
    { name: 'crc', type: 'crc16-modbus' },
    { name: 'raw', type: 'bytes' },
    { name: 'tail', type: 'i8' },
  ]);
  expect(layout.map((x) => x.offset)).toEqual([0, 2, 7, 9, null]);
  expect(layout.at(-1)?.note).toContain('剩余');
});
it('hints malformed items before saving a template', () => {
  expect(frameJson('[null]').error).toContain('第 1 项');
  expect(frameJson('{"name":"x"}').error).toBeTruthy();
  expect(frameJson('[{"type":"u8"}]').fields).toHaveLength(1);
});
