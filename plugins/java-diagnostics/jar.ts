import { BlobReader, ZipReader, TextWriter, type FileEntry } from '@zip.js/zip.js';
import { csv, type FileReport } from '../../sdk/tool';

export type JarView = {
  size: number;
  nested: number;
  duplicates: number;
  main?: string;
  version?: string;
  manifest?: string;
  truncated?: boolean;
  skipped?: boolean;
};

export async function inspectJar(file: File): Promise<FileReport> {
  const reader = new ZipReader(new BlobReader(file), { useWebWorkers: false });
  try {
    const entries: {
      filename: string;
      size: number;
      compressed: number;
      crc: string;
      kind: string;
      name: string;
    }[] = [];
    let nested = 0,
      manifest: FileEntry | undefined;
    const names = new Map<string, number>();
    let size = 0;
    for await (const entry of reader.getEntriesGenerator()) {
      if (entry.directory) continue;
      if (entries.length >= 65_535) throw Error('归档目录过大，请选择少于 65,536 个文件的归档。');
      if (!manifest && entry.filename.toUpperCase() === 'META-INF/MANIFEST.MF') manifest = entry;
      size += entry.uncompressedSize;
      const name = entry.filename.slice(entry.filename.lastIndexOf('/') + 1);
      const jar = /\.jar$/i.test(name);
      if (jar) nested++;
      entries.push({
        filename: entry.filename,
        size: entry.uncompressedSize,
        compressed: entry.compressedSize,
        crc: entry.signature?.toString(16).padStart(8, '0') ?? '',
        kind: jar ? '嵌套依赖' : entry === manifest ? 'Manifest' : '资源',
        name,
      });
      names.set(name, (names.get(name) ?? 0) + 1);
    }
    const duplicates = [...names.values()].filter((count) => count > 1).length;
    let summary =
      entries.length +
      ' 个文件 · 展开后 ' +
      size.toLocaleString() +
      ' 字节' +
      '\n嵌套依赖 ' +
      nested +
      ' 个 · 重复文件名 ' +
      duplicates +
      ' 组。可在结果中筛选「嵌套依赖」或「资源」。';
    const details: JarView = { size, nested, duplicates };
    if (manifest && manifest.uncompressedSize <= 1_048_576) {
      const text = await manifest.getData(new TextWriter(), { checkSignature: true });
      const flat = text.replace(/\r?\n /g, '').trim();
      const main = flat.split(/\r?\n\r?\n/, 1)[0];
      details.main = /^Main-Class:\s*([^\r\n]+)/im.exec(main)?.[1];
      details.version = /^Manifest-Version:\s*([^\r\n]+)/im.exec(main)?.[1];
      details.manifest = text.slice(0, 4096);
      details.truncated = text.length > 4096;
      summary += '\n' + flat.slice(0, 4096) + (flat.length > 4096 ? '…（Manifest 仅预览前 4096 字符）' : '');
    } else if (manifest) {
      details.skipped = true;
      summary += '\nManifest 超过 1 MiB，已跳过内容预览。';
    }
    return {
      summary,
      details,
      rows: csv([
        ['路径', '字节', '压缩字节', 'CRC32', '分类', '同名文件数'],
        ...entries.map((e) => [e.filename, e.size, e.compressed, e.crc, e.kind, names.get(e.name)]),
      ]),
    };
  } finally {
    await reader.close();
  }
}
