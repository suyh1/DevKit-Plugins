// Keep fixed storage even when a process writes millions of tiny chunks.
export function outputWindow(decode, size = 48_000) {
  const head = Buffer.alloc(size), tail = Buffer.alloc(size);
  let bytes = 0;
  function add(chunk) {
    if (!Buffer.isBuffer(chunk)) chunk = Buffer.from(chunk);
    const copied = bytes < size ? chunk.copy(head, bytes) : 0;
    const offset = Math.max(copied, chunk.length - size);
    if (offset < chunk.length) {
      const start = (bytes + offset - size) % size;
      const written = chunk.copy(tail, start, offset);
      if (offset + written < chunk.length) chunk.copy(tail, 0, offset + written);
    }
    bytes += chunk.length;
  }
  function text() {
    const first = head.subarray(0, Math.min(bytes, size));
    let value;
    if (bytes <= size * 2) {
      value = decode([first, tail.subarray(0, Math.max(0, bytes - size))]);
      if (value.length <= 32_000) return value;
      return value.slice(0, 16_000) + '\n… 中间省略 ' + (value.length - 32_000) + ' 个字符 …\n' + value.slice(-16_000);
    }
    const cursor = bytes % size;
    const last = Buffer.concat([tail.subarray(cursor), tail.subarray(0, cursor)]);
    // Do not corrupt a UTF-8 line by cutting in the middle of a code point.
    let left = first.length, right = 0;
    while (left > first.length - 3 && (first[left - 1] & 192) === 128) left--;
    if (left > 0 && first[left - 1] >= 192) {
      const n = first[left - 1] >= 240 ? 4 : first[left - 1] >= 224 ? 3 : 2;
      left = left - 1 + n > first.length ? left - 1 : first.length;
    } else left = first.length;
    while (right < 3 && (last[right] & 192) === 128) right++;
    return decode(first.subarray(0, left)).slice(0, 16_000) +
      '\n… 输出共 ' + bytes + ' 字节，仅保留首尾 …\n' + decode(last.subarray(right)).slice(-16_000);
  }
  return { add, text };
}
