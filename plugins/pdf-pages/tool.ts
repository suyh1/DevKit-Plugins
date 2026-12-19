import { PDFDocument, PDFDict, PDFArray, PDFName, degrees } from 'pdf-lib';
import { register } from '../../sdk/tool';
export function parsePages(raw: string, a: number, b: number) {
  const order: { file: 'A' | 'B'; page: number; angle: number }[] = [];
  const seen = new Set<string>();
  if (raw.length > 4000) throw Error('页码表达式过长。');
  for (const part of (raw.trim() || 'A:1-' + a).toUpperCase().split(/[,，]/)) {
    const match = /^(?:([AB]):)?([1-9]\d{0,3})(?:-([1-9]\d{0,3}))?(?:@(0|90|180|270))?$/.exec(part.trim());
    if (!match) throw Error('页码格式无效，例如 A:3-1,B:2@90。');
    const file = match[1] === 'B' ? 'B' : 'A',
      start = Number(match[2]),
      end = Number(match[3] || match[2]);
    if (Math.max(start, end) > (file === 'A' ? a : b)) throw Error(file + ' 文件的页码越界或未选择该文件。');
    for (let i = start; ; i += end > start ? 1 : -1) {
      if (seen.has(file + i)) throw Error('页码重复，请核对 ' + file + ' 第 ' + i + ' 页。');
      if (order.length >= 250) throw Error('每次最多输出 250 页。');
      order.push({ file, page: i, angle: Number(match[4] ?? 0) });
      seen.add(file + i);
      if (i === end) break;
    }
  }
  return order;
}
async function read(file: File) {
  if (file.size > 24 * 1024 * 1024) throw Error('每份 PDF 最多 24 MiB。');
  const doc = await PDFDocument.load(await file.arrayBuffer(), {
    throwOnInvalidObject: true,
    updateMetadata: false,
  });
  if (doc.isEncrypted || doc.getPageCount() > 500) throw Error('只支持 500 页以内的未加密文档。');
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict)) continue;
    for (const k of [
      'AcroForm',
      'XFA',
      'Sig',
      'ByteRange',
      'JS',
      'JavaScript',
      'AA',
      'OpenAction',
      'Annots',
      'EmbeddedFiles',
      'Launch',
      'RichMedia',
    ]) {
      if (k === 'Annots' && obj.lookupMaybe(PDFName.of(k), PDFArray)?.size() === 0) continue;
      if (obj.has(PDFName.of(k))) throw Error('检测到签名、表单、批注或活动内容。仅支持普通静态 PDF。');
    }
  }
  return doc;
}
export async function arrange(a: File, b: File | undefined, expression: string) {
  const plan=expression.trim()?parsePages(expression,500,b?500:0):undefined;
  const left=await read(a), right=b ? b===a?left:await read(b) : undefined;
  const order=plan??parsePages('',left.getPageCount(),right?.getPageCount()??0);
  for(const item of order)if(item.page>(item.file==='A'?left:right!).getPageCount())
    throw Error(item.file+' 文件的页码越界或未选择该文件。');
  const output = await PDFDocument.create();
  const prepared=new Map<(typeof order)[number],import('pdf-lib').PDFPage>();
  for (const file of ['A', 'B'] as const) {
    const src = file === 'A' ? left : right;
    if (!src) continue;
    const selected = order.filter((x) => x.file === file);
    const copies = await output.copyPages(
      src,
      selected.map((x) => x.page - 1),
    );
    for (const [j, c] of copies.entries()) {
      c.setRotation(degrees((c.getRotation().angle + selected[j].angle) % 360));
      prepared.set(selected[j],c);
    }
  }
  // Each source is copied once so shared fonts and resources stay deduplicated.
  for(const entry of order)output.addPage(prepared.get(entry)!);
  const bytes = await output.save();
  if (bytes.length > 64000000) throw Error('输出大于 64 MB，请缩小页码范围。');
  return {
    summary: '合计 ' + order.length + ' 页，另存前请核对顺序和方向。',
    rows: JSON.stringify(order),
    name: 'pages.pdf',
    blob: new Blob([Uint8Array.from(bytes)], { type: 'application/pdf' }),
  };
}
register(['pdf-pages'], async ({ file, right, options }) => {
  if (!file && options.sample === 'yes') {
    const pdf = await PDFDocument.create();
    for (const n of [1, 2]) pdf.addPage([250, 320]).drawText('Page ' + n, { x: 20, y: 200, size: 28 });
    file = new File([Uint8Array.from(await pdf.save())], 'sample.pdf');
  }
  if (!file) throw Error('请选择第一份 PDF。');
  return arrange(file, right, options.pages ?? '');
});
