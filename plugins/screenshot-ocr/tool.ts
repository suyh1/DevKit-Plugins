import { register, type Opt } from '../../sdk/tool';
// The engine and compressed language packs are embedded by build.mjs.
declare function TesseractCore(): Promise<any>;
declare const languageData: Record<string, string>;
export function crop(width: number, height: number, raw = '', shrink = false) {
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
    w * h > (shrink ? 16000000 : 5000000)
  )
    throw Error('请检查区域边界。单次最多识别 500 万像素，较大选区可选择自动缩小。');
  return { x, y, w, h };
}
export function preparePixels(data: Uint8ClampedArray, tone: string) {
  const histogram = new Uint32Array(256);
  let min = 255,
    max = 0;
  for (let p = 0; p < data.length; p += 4) {
    const v = (77 * data[p] + 150 * data[p + 1] + 29 * data[p + 2]) >> 8;
    min = Math.min(min, v);
    max = Math.max(max, v);
    histogram[v]++;
  }
  if (max - min < 3) return { blank: true, inverted: false };
  let median = 0,
    count = histogram[0];
  while (count < data.length / 8 && median < 255) count += histogram[++median];
  const inverted = tone === 'invert' || (tone !== 'original' && median < 112);
  if (inverted)
    for (let p = 0; p < data.length; p += 4) {
      data[p] = 255 - data[p];
      data[p + 1] = 255 - data[p + 1];
      data[p + 2] = 255 - data[p + 2];
    }
  return { blank: false, inverted };
}
export function fit(w: number, h: number) {
  const ratio = Math.min(1, Math.sqrt(5000000 / (w * h)), 8192 / w, 8192 / h);
  return { w: Math.max(1, Math.floor(w * ratio + 1e-9)), h: Math.max(1, Math.floor(h * ratio + 1e-9)) };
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
  let png: Blob,
    source: Blob,
    region: ReturnType<typeof crop>,
    note = '';
  try {
    if (width * height > 16000000) throw Error('原图超过 1600 万像素。');
    region = crop(width, height, o.region, o.shrink !== 'off');
    const { x, y, w, h } = region;
    const size = fit(w, h);
    const scaled = w !== size.w || h !== size.h;
    if (scaled && o.shrink === 'off') throw Error('选区过大，请缩小范围或启用自动缩小。');
    const canvas = new OffscreenCanvas(size.w, size.h),
      ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size.w, size.h);
    ctx.drawImage(bitmap, x, y, w, h, 0, 0, size.w, size.h);
    region = { ...region, ...size };
    source = await canvas.convertToBlob({ type: 'image/png' });
    const pixels = ctx.getImageData(0, 0, size.w, size.h);
    const { blank, inverted } = preparePixels(pixels.data, o.tone);
    if (blank)
      return {
        summary: '未识别到文字，选区为空白或对比度过低。',
        rows: '',
        text: '',
        low: [],
        region,
        source,
      };
    if (inverted) ctx.putImageData(pixels, 0, 0);
    png = inverted ? await canvas.convertToBlob({ type: 'image/png' }) : source;
    note =
      (scaled ? '已缩至 ' + size.w + ' × ' + size.h + ' · ' : '') + (inverted ? '已反转深色背景 · ' : '');
  } finally {
    bitmap.close();
  }
  const start = performance.now();
  const lib = await TesseractCore().catch(() => {
    throw Error('无法加载离线识别引擎，请检查插件是否完整。');
  });
  for (const lang of o.language.split('+')) {
    const pack = typeof languageData === 'object' && languageData[lang];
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
        ? note +
          '识别耗时 ' +
          elapsed +
          ' ms · 平均置信度 ' +
          api.MeanTextConf() +
          ' · 待核对 ' +
          low.length +
          ' 处'
        : '未识别到文字，请检查区域和语言。',
      rows: text,
      text,
      low,
      region,
      source,
    };
  } finally {
    lib._free(loc);
    api.End();
    lib.destroy(api);
  }
}
register(['screenshot-ocr'], ({ file, options }) => recognize(file, options));
