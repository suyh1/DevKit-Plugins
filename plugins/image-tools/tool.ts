import { cleanJpeg } from './jpeg-privacy';
import pixelmatch from 'pixelmatch';
import JSZip from 'jszip';
import { register, type Opt } from '../../sdk/tool';
import {faviconSizes} from './sizes';
export {faviconSizes};
export type ImageReport = { selected?: number; summary: string; files: { name: string; blob: Blob }[]; text?: string };
function processingCanvas(w: number, h: number) {
  if (!w || !h || w * h > 24_000_000) throw Error('单幅图片上限为 2400 万像素');
  return new OffscreenCanvas(w, h);
}
const encode = (c: OffscreenCanvas, type = 'image/png', quality?: number) => c.convertToBlob({ type, quality });
async function load(file: File) {
  if (file.size > 64 * 1024 * 1024) throw Error('图片不得超过 64 MiB');
  const img = await createImageBitmap(file).catch(() => { throw Error('无法解码图片，请确认文件格式和内容完整'); });
  try {
    const c = processingCanvas(img.width, img.height);
    c.getContext('2d')!.drawImage(img, 0, 0);
    return c;
  } finally {
    img.close();
  }
}
export async function imageReport(id: string, file: File, o: Opt, right?: File): Promise<ImageReport> {
  if(id==='jpeg-privacy')return cleanJpeg(file,Number(o.quality??90));
  const source = await load(file),
    w = source.width,
    h = source.height;
  if (id === 'pixel-diff') {
    if (!right) throw Error('请选择第二张截图');
    const other = await load(right);
    if (w !== other.width || h !== other.height)
      throw Error('图片尺寸不同：' + w + '×' + h + ' 与 ' + other.width + '×' + other.height);
    const a = source.getContext('2d')!.getImageData(0, 0, w, h),
      b = other.getContext('2d')!.getImageData(0, 0, w, h),
      result = processingCanvas(w, h),
      ctx = result.getContext('2d')!,
      diff = ctx.createImageData(w, h);
    const count = pixelmatch(a.data, b.data, diff.data, w, h, {
      threshold: Number(o.tolerance ?? 0.1),
      includeAA: o.aa === 'on',
    });
    ctx.putImageData(diff, 0, 0);
    return {
      summary: count.toLocaleString() + ' 个不同像素 · ' + ((count / (w * h)) * 100).toFixed(4) + '%',
      files: [{ name: 'diff.png', blob: await encode(result) }],
    };
  }
  if (id === 'image-compress') {
    const ext = o.format || 'webp',
      type = 'image/' + ext,
      chosen = Number(o.quality ?? 80);
    if (!['webp', 'jpeg'].includes(ext)) throw Error('请重新选择支持的导出格式');
    if (!Number.isInteger(chosen) || chosen < 1 || chosen > 100) throw Error('目标质量必须为 1 至 100 的整数');
    if (ext === 'jpeg') {
      const ctx = source.getContext('2d')!;
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
    }
    const levels = [...new Set([Math.max(1, chosen - 20), chosen, Math.min(100, chosen + 10)])];
    const files = await Promise.all(levels.map(async q => {
      const blob = await encode(source, type, q / 100);
      if (blob.type !== type) throw Error('当前平台不支持导出 ' + ext.toUpperCase() + '，请选择其他格式。');
      return { name: 'quality-' + q + '.' + ext, blob };
    }));
    return { summary: w + ' × ' + h + ' · 原图 ' + file.size.toLocaleString() + ' 字节', files, selected: levels.indexOf(chosen) };
  }
  const zip = new JSZip(),
    images = new Map<number, Uint8Array<ArrayBuffer>>();
  for (const size of faviconSizes) {
    const c = processingCanvas(size, size),
      ctx = c.getContext('2d')!,
      ratio = size / Math.max(w, h);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, (size - w * ratio) / 2, (size - h * ratio) / 2, w * ratio, h * ratio);
    const data = new Uint8Array(await (await encode(c)).arrayBuffer());
    images.set(size, data);
    zip.file('icon-' + size + '.png', data);
  }
  const sizes = [16, 32, 48],
    head = new Uint8Array(6 + 16 * sizes.length),
    view = new DataView(head.buffer);
  view.setUint16(2, 1, true);
  view.setUint16(4, sizes.length, true);
  let offset = head.length;
  sizes.forEach((size, i) => {
    const pos = 6 + 16 * i,
      bytes = images.get(size)!;
    head[pos] = size;
    head[pos + 1] = size;
    view.setUint16(pos + 4, 1, true);
    view.setUint16(pos + 6, 32, true);
    view.setUint32(pos + 8, bytes.length, true);
    view.setUint32(pos + 12, offset, true);
    offset += bytes.length;
  });
  const ico = new Uint8Array(offset);
  ico.set(head);
  offset = head.length;
  for (const size of sizes) {
    const x = images.get(size)!;
    ico.set(x, offset);
    offset += x.length;
  }
  zip.file('favicon.ico', ico);
  zip.file(
    'site.webmanifest',
    JSON.stringify(
      {
        name: o.name || '应用',
        icons: [192, 512].map((n) => ({ src: 'icon-' + n + '.png', sizes: n + 'x' + n, type: 'image/png' })),
      },
      null,
      2,
    ),
  );
  const text =
    '<link rel="icon" href="favicon.ico">\n<link rel="apple-touch-icon" href="icon-180.png">\n<link rel="manifest" href="site.webmanifest">';
  zip.file('links.html', text);
  return {
    summary: faviconSizes.length + ' 种 PNG 尺寸 · 3 尺寸 ICO · Web Manifest',
    files: [{ name: 'site-icons.zip', blob: await zip.generateAsync({ type: 'blob' }) }],
    text,
  };
}

register(['jpeg-privacy','image-compress','pixel-diff','favicon-kit'], ({id, file, options, right}) => imageReport(id,file!,options,right));
