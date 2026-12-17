import { drawSample, validateFile, validateSize } from './image';
import { register, type Opt } from '../../sdk/tool';
import { recognizeText } from './engine';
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
    drawSample(ctx);
    return canvas.transferToImageBitmap();
  }
  if (!file) throw Error('请先选择图片。');
  validateFile(file);
  return createImageBitmap(file);
}
async function recognize(file: File | undefined, o: Opt) {
  if (!['eng', 'chi_sim', 'chi_sim+eng'].includes(o.language)) throw Error('请指定内置语言。');
  const bitmap = await image(file, o);
  const { width, height } = bitmap;
  let canvas: OffscreenCanvas,
    source: Blob,
    original: ReturnType<typeof crop>,
    region: ReturnType<typeof crop>,
    note = '';
  try {
    validateSize(bitmap);
    region = crop(width, height, o.region, o.shrink !== 'off');
    const { x, y, w, h } = region;
    const size = fit(w, h);
    const scaled = w !== size.w || h !== size.h;
    if (scaled && o.shrink === 'off') throw Error('选区过大，请缩小范围或启用自动缩小。');
    canvas = new OffscreenCanvas(size.w, size.h);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size.w, size.h);
    ctx.drawImage(bitmap, x, y, w, h, 0, 0, size.w, size.h);
    original = region;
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
        original,
        source,
      };
    if (inverted) ctx.putImageData(pixels, 0, 0);
    note =
      (scaled ? '已缩至 ' + size.w + ' × ' + size.h + ' · ' : '') + (inverted ? '已反转深色背景 · ' : '');
  } finally {
    bitmap.close();
  }
  const start = performance.now();
  const { text, confidence, low } = await recognizeText(canvas, o.language);
  const elapsed = Math.round(performance.now() - start);
  return {
    summary: text
      ? note + '识别耗时 ' + elapsed + ' ms · 平均置信度 ' + confidence + ' · 待核对 ' + low.length + ' 处'
      : '未识别到文字，请检查区域和语言。',
    rows: text,
    text,
    low,
    region,
    original,
    source,
  };
}
register(['screenshot-ocr'], ({ file, options }) => recognize(file, options));
