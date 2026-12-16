import { register, type Opt } from '../../sdk/tool';
// The engine and compressed language packs are embedded by build.mjs.
declare function TesseractCore(): Promise<any>;
declare const languageData: Record<string, string>;
export function crop(width: number, height: number, raw = '') {
  const a = raw.trim()
    ? raw.split(/[,，]/).map((x) => (/^\s*\d+\s*$/.test(x) ? Number(x) : NaN))
    : [0, 0, width, height];
  const [x, y, w, h] = a;
  if (
    a.length !== 4 ||
    !a.every(Number.isSafeInteger) ||
    x < 0 ||
    y < 0 ||
    w < 1 ||
    h < 1 ||
    x + w > width ||
    y + h > height ||
    w * h > 5000000
  )
    throw Error('请检查区域边界，单次最多识别 500 万像素。');
  return { x, y, w, h };
}
async function image(file: File | undefined, o: Opt) {
  if (!file && o.sample === 'yes') {
    const canvas = new OffscreenCanvas(530, 104),
      ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 530, 104);
    ctx.fillStyle = '#111';
    ctx.font = 'bold 45px Arial';
    ctx.fillText('ORDER 1234', 24, 68);
    return canvas.transferToImageBitmap();
  }
  if (!file || file.size > 10000000 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw Error('请提供 10 MB 内的 PNG、JPEG 或 WebP 截图。');
  return createImageBitmap(file);
}
async function recognize(file: File | undefined, o: Opt) {
  if (!['eng', 'chi_sim', 'chi_sim+eng'].includes(o.language)) throw Error('请指定内置语言。');
  const bitmap = await image(file, o);
  const { width, height } = bitmap;
  let png: Blob, region: ReturnType<typeof crop>;
  try {
    if (width * height > 16000000) throw Error('原图超过 1600 万像素。');
    region = crop(width, height, o.region);
    const { x, y, w, h } = region;
    const canvas = new OffscreenCanvas(w, h),
      ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, x, y, w, h, 0, 0, w, h);
    png = await canvas.convertToBlob({ type: 'image/png' });
  } finally {
    bitmap.close();
  }
  const start = performance.now();
  const lib = await TesseractCore();
  for (const lang of o.language.split('+')) {
    const pack = languageData[lang];
    if (!pack) throw Error('缺少本地语言包，不会联网下载。');
    const data = Uint8Array.from(atob(pack), (v) => v.charCodeAt(0));
    const decoded = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
    lib.FS.writeFile('/' + lang + '.traineddata', new Uint8Array(await new Response(decoded).arrayBuffer()));
  }
  const api = new lib.TessBaseAPI();
  const low = [];
  const loc = lib._malloc(16);
  try {
    const languages = o.language === 'chi_sim+eng' ? 'eng+chi_sim' : o.language;
    if (api.Init('/', languages, 1) !== 0) throw Error('离线语言包初始化失败，请检查插件资源。');
    lib.FS.writeFile('/input', new Uint8Array(await png.arrayBuffer()));
    api.SetImageFile(1, 0);
    api.SetPageSegMode(6);
    const text = api.GetUTF8Text().trim();
    if (text) {
      const it = api.GetIterator();
      it.Begin();
      let n = 0;
      do {
        const conf = it.Confidence(3);
        if (conf < 80 && it.BoundingBox(3, loc, loc + 4, loc + 8, loc + 12)) {
          const [x, y, r, b] = [0, 4, 8, 12].map((offset) => lib.getValue(loc + offset, 'i32'));
          low.push({ label: it.GetUTF8Text(3), confidence: Math.round(conf), x, y, w: r - x, h: b - y });
        }
      } while (++n < 5000 && it.Next(3));
      lib.destroy(it);
    }
    const elapsed = Math.round(performance.now() - start);
    return {
      summary: text
        ? '识别耗时 ' + elapsed + ' ms · 平均置信度 ' + api.MeanTextConf() + ' · 待核对 ' + low.length + ' 处'
        : '未识别到文字，请检查区域和语言。',
      rows: text,
      text,
      low,
      region,
      source: png,
    };
  } finally {
    lib._free(loc);
    api.End();
    lib.destroy(api);
  }
}
register(['screenshot-ocr'], ({ file, options }) => recognize(file, options));
