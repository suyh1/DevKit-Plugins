export type ArchiveEntry = { name: string; size: number; packed: number; crc: number };
export function archiveEntries(bytes: ArrayBuffer) {
  const v = new DataView(bytes),
    data = new Uint8Array(bytes),
    entries: ArchiveEntry[] = [];
  let e = bytes.byteLength - 22;
  for (; e >= Math.max(0, bytes.byteLength - 65557); e--)
    if (v.getUint32(e, true) === 0x06054b50 && e + 22 + v.getUint16(e + 20, true) === bytes.byteLength) break;
  if (e < 0 || e < bytes.byteLength - 65557 || v.getUint32(e, true) !== 0x06054b50)
    throw Error('没有有效的 ZIP 中央目录');
  const count = v.getUint16(e + 10, true);
  if (count === 65535 || v.getUint16(e + 4, true) !== 0) throw Error('暂不支持 ZIP64 或分卷归档');
  let at = v.getUint32(e + 16, true);
  for (let i = 0; i < count; i++) {
    if (at + 46 > e || v.getUint32(at, true) !== 0x02014b50) throw Error('中央目录损坏');
    const len = v.getUint16(at + 28, true),
      extra = v.getUint16(at + 30, true),
      comment = v.getUint16(at + 32, true),
      end = at + 46 + len;
    if (end + extra + comment > e) throw Error('目录项超出文件范围');
    const name = new TextDecoder().decode(data.subarray(at + 46, end));
    if (!name.endsWith('/'))
      entries.push({
        name,
        crc: v.getUint32(at + 16, true),
        packed: v.getUint32(at + 20, true),
        size: v.getUint32(at + 24, true),
      });
    at = end + extra + comment;
  }
  return entries;
}
