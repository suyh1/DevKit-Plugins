// The pinned libxml2-wasm module declares one bounded memory. Lower its maximum
// from 2 GiB to 64 MiB before instantiation. Refuse an unfamiliar memory layout.
export function boundedInstantiate(bytes, imports) {
  if (!(bytes instanceof Uint8Array)) throw Error('离线库资源类型无效。');
  let p = 8;
  function read() {
    let n = 0;
    for (let shift = 0; shift <= 28 && p < bytes.length; shift += 7) {
      const b = bytes[p++];
      n += (b & 127) * 2 ** shift;
      if (b < 128) return n;
    }
    throw Error('无效的资源长度。');
  }
  while (p < bytes.length) {
    const section = read(),
      size = read(),
      end = p + size;
    if (section === 5) {
      if (read() !== 1 || read() !== 1 || read() > 1024 || end - p !== 3 || read() !== 32768) break;
      const bounded = bytes.slice();
      // Preserve the 3-byte unsigned LEB128 width to keep all section offsets.
      bounded.set([128, 136, 0], end - 3);
      return WebAssembly.instantiate(bounded, imports);
    }
    p = end;
  }
  throw Error('无法限制离线库内存，请检查插件版本。');
}
