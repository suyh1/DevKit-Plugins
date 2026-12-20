import { MAX_DECODE_BYTES } from './frame-history.mjs';

// Match the raw event blocks shown by the lab, including comments and field
// names. Only a possible partial blank line needs to cross a read boundary.
export function sseBlocks(emit) {
  const decoder = new TextDecoder();
  let tail = '', bytes = 0, content = false;
  const prefix = Buffer.allocUnsafe(MAX_DECODE_BYTES);
  function append(part) {
    if (!part) return;
    content ||= /\S/.test(part);
    const size = Buffer.byteLength(part);
    if (bytes + size <= prefix.length) prefix.write(part, bytes);
    else if (bytes < prefix.length) {
      // Preserve the same byte-level cutoff as frame history, even in UTF-8.
      Buffer.from(part.slice(0, prefix.length - bytes + 1)).copy(prefix, bytes);
    }
    bytes += size;
  }
  return chunk => {
    const text = tail + decoder.decode(chunk, { stream: true });
    const separator = /\r?\n\r?\n/g;
    let start = 0, match;
    while ((match = separator.exec(text))) {
      append(text.slice(start, match.index));
      if (content) emit(Buffer.from(prefix.subarray(0, bytes)), bytes);
      content = false;
      bytes = 0;
      start = separator.lastIndex;
    }
    const rest = text.slice(start);
    tail = rest.match(/(?:\r?\n\r?|\r)$/)?.[0] ?? '';
    append(rest.slice(0, rest.length - tail.length));
  };
}
