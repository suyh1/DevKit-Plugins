import { cleanJpeg } from './jpeg-privacy';
import { traceDifference, type DiffDetails } from './contour';
import pixelmatch from 'pixelmatch';
import JSZip from 'jszip';
import { register, type Opt } from '../../sdk/tool';
import {faviconSizes,icoSizes,iconFilename,iconLinks,iconManifest,type IconDetails} from './sizes';
export {faviconSizes};
export type ImageReport = { details?: DiffDetails | IconDetails; selected?: number; summary: string; files: { name: string; blob: Blob }[]; text?: string };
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
type Raster = Pick<OffscreenCanvasRenderingContext2D,'getImageData'>;
type Heatmap = Pick<OffscreenCanvasRenderingContext2D,'putImageData'|'createImageData'>;
export function compareBands(left: Raster, right: Raster, dest: Heatmap, w:number, h:number,
  threshold:number, includeAA:boolean, band=Math.max(4,Math.floor(512_000/w))) {
  let count=0;
  // Pixelmatch inspects a 3x3 neighbourhood and its neighbours for antialiasing.
  const halo=includeAA ? 0 : 2;
  function compare(top:number,bottom:number,whole=false):number | null {
    const start=Math.max(0,top-halo), end=Math.min(h,bottom+halo), rows=end-start;
    const a=left.getImageData(0,start,w,rows), b=right.getImageData(0,start,w,rows);
    // Transparent colour deltas use a hash of the global pixel index. Never shift it.
    if (!whole && start) {
      for(let i=3;i<a.data.length;i+=4) if(a.data[i]!==255 || b.data[i]!==255)return null;
    }
    const diff=dest.createImageData(w,rows);
    const ignoreMask=rows===bottom-top ? undefined : new Uint8Array(w*rows);
    if(ignoreMask){
      ignoreMask.fill(1,0,(top-start)*w);
      ignoreMask.fill(1,(bottom-start)*w);
    }
    const n=pixelmatch(a.data,b.data,diff.data,w,rows,{threshold,includeAA,ignoreMask});
    dest.putImageData(diff,0,start,0,top-start,w,bottom-top);
    return n;
  }
  for(let y=0;y<h;y+=band) {
    const n=compare(y,Math.min(y+band,h));
    if(n===null)return compare(0,h,true)!;
    count+=n;
  }
  return count;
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
    const result = processingCanvas(w,h);
    const count = compareBands(source.getContext('2d')!,other.getContext('2d')!,result.getContext('2d')!,
      w,h,Number(o.tolerance ?? 0.1),o.aa==='on');
    const heatmap = await encode(result);
    const details:DiffDetails = {width:w,height:h,different:count};
    if(count){
      traceDifference(result.getContext('2d')!,w,h);
      details.edge = await encode(result);
    }
    return {
      details,
      summary: count.toLocaleString() + ' 个不同像素 · ' + ((count / (w * h)) * 100).toFixed(4) + '%',
      files: [{ name: 'diff.png', blob: heatmap }],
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
    // Keep high-resolution encoders from allocating three scratch buffers at once.
    const files = [];
    for(const q of levels){
      const blob = await encode(source, type, q / 100);
      if (blob.type !== type) throw Error('当前平台不支持导出 ' + ext.toUpperCase() + '，请选择其他格式。');
      files.push({ name: 'quality-' + q + '.' + ext, blob });
    }
    return { summary: w + ' × ' + h + ' · 原图 ' + file.size.toLocaleString() + ' 字节'+(ext==='jpeg'?' · 透明区域已填充白色':' · WebP 保留透明度'), files, selected: levels.indexOf(chosen) };
  }
  const zip = new JSZip(),
    images = new Map<number, Uint8Array<ArrayBuffer>>();
  const details: IconDetails = { icons: {} };
  for (const size of faviconSizes) {
    const c = processingCanvas(size, size),
      ctx = c.getContext('2d')!,
      ratio = size / Math.max(w, h);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, (size - w * ratio) / 2, (size - h * ratio) / 2, w * ratio, h * ratio);
    const preview = await encode(c);
    details.icons[size] = preview;
    const data = new Uint8Array(await preview.arrayBuffer());
    images.set(size, data);
    zip.file(iconFilename(size), data);
  }
  const sizes = icoSizes,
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
  zip.file('site.webmanifest', iconManifest(o.name));
  const text = iconLinks();
  zip.file('links.html', text);
  return {
    details,
    summary: faviconSizes.length + ' 种 PNG 尺寸 · '+sizes.length+' 尺寸 ICO · Web Manifest',
    files: [{ name: 'site-icons.zip', blob: await zip.generateAsync({ type: 'blob' }) }],
    text,
  };
}

register(['jpeg-privacy','image-compress','pixel-diff','favicon-kit'], ({id, file, options, right}) => imageReport(id,file!,options,right));
