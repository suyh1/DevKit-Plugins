import { BlobReader, ZipReader, TextWriter, type FileEntry } from '@zip.js/zip.js';
import { csv, type FileReport } from '../../sdk/tool';

export async function inspectJar(file: File): Promise<FileReport> {
  const reader = new ZipReader(new BlobReader(file), { useWebWorkers: false });
  try {
    const entries: FileEntry[] = [];
    const names = new Map<string, number>();
    let size = 0;
    for await (const entry of reader.getEntriesGenerator()) {
      if (entry.directory) continue;
      if (entries.length >= 65_535) throw Error('归档目录过大，请选择少于 65,536 个文件的归档。');
      entries.push(entry);
      size += entry.uncompressedSize;
      const name = entry.filename.split('/').at(-1)!;
      names.set(name, (names.get(name) ?? 0) + 1);
    }
    let summary = entries.length + ' 个文件 · 展开后 ' + size.toLocaleString() + ' 字节';
    const manifest = entries.find(e => e.filename.toUpperCase() === 'META-INF/MANIFEST.MF');
    if (manifest && manifest.uncompressedSize <= 1_048_576) {
      const text = await manifest.getData(new TextWriter(), { checkSignature: true });
      summary += '\n' + text.replace(/\r?\n /g, '').trim();
    } else if (manifest) summary += '\nManifest 超过 1 MiB，已跳过内容预览。';
    return {
      summary,
      rows: csv([
        ['路径', '字节', '压缩字节', 'CRC32', '分类', '同名文件数'],
        ...entries.map(e => [
          e.filename, e.uncompressedSize, e.compressedSize,
          e.signature?.toString(16).padStart(8, '0') ?? '',
          /\.jar$/i.test(e.filename) ? '嵌套依赖' : e === manifest ? 'Manifest' : '资源',
          names.get(e.filename.split('/').at(-1)!),
        ]),
      ]),
    };
  } finally {
    await reader.close();
  }
}
