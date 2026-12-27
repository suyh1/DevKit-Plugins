/// <reference path="../../node_modules/onnxruntime-web/types.d.ts" />
import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import { type Box, textBoxes, readingOrder, decode, lineBounds } from './layout';

declare const OCR_DICTIONARIES: Record<string, string[]>;

async function load(name: string) {
  try {
    const response = await fetch(new URL(name + '.onnx', import.meta.url));
    if (!response.ok) throw Error();
    return await InferenceSession.create(await response.arrayBuffer(), { executionProviders: ['wasm'] });
  } catch (error) {
    console.error(String(error));
    throw Error('无法加载离线识别引擎或模型，请检查插件是否完整。');
  }
}

// One worker runs one job at a time. On low-memory devices, release detection
// before loading the reader. The client terminates idle workers after 20s.
const retain = ((globalThis.navigator as Navigator & { deviceMemory?: number })?.deviceMemory ?? 4) >= 4;
let detectorSession: InferenceSession | undefined;
let readerSession: { model: string; session: InferenceSession } | undefined;

async function infer<T>(session: InferenceSession, input: Tensor, read: (output: Tensor) => T) {
  try {
    const outputs = await session.run({ x: input });
    try {
      return read(outputs[session.outputNames[0]]);
    } finally {
      for (const value of Object.values(outputs)) value.dispose();
    }
  } finally {
    input.dispose();
  }
}

// Both PP-OCRv5 models use BGR planes. Only detection uses ImageNet mean/std.
function pixels(
  canvas: OffscreenCanvas,
  box: Box,
  width: number,
  height: number,
  stride: number,
  rows: number,
  detect: boolean,
) {
  const ctx = new OffscreenCanvas(width, height).getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, width, height);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const plane = stride * rows,
    input = new Float32Array(3 * plane);
  const means = detect ? [0.485, 0.456, 0.406] : [0.5, 0.5, 0.5];
  const std = detect ? [0.229, 0.224, 0.225] : [0.5, 0.5, 0.5];
  for (let c = 0; c < 3; c++) {
    for (let y = 0; y < height; y++) {
      let p = 4 * y * width + 2 - c;
      for (let x = 0; x < width; x++, p += 4)
        input[c * plane + y * stride + x] = (rgba[p] / 255 - means[c]) / std[c];
    }
  }
  return new Tensor('float32', input, [1, 3, rows, stride]);
}

async function detect(canvas: OffscreenCanvas) {
  const full = { x: 0, y: 0, w: canvas.width, h: canvas.height };
  const scale = Math.min(2.5, 1600 / Math.max(full.w, full.h));
  const width = Math.ceil(full.w * scale),
    height = Math.ceil(full.h * scale);
  const stride = Math.ceil(width / 32) * 32,
    rows = Math.ceil(height / 32) * 32;
  const detector = detectorSession ?? await load('det');
  if (retain) detectorSession = detector;
  try {
    const input = pixels(canvas, full, width, height, stride, rows, true);
    const boxes = await infer(detector, input, output =>
      textBoxes(output.data as Float32Array, stride, rows, scale, full));
    if (!boxes.length && full.w >= full.h && full.h <= 120) return [[full]];
    return readingOrder(boxes);
  } finally {
    if (!retain) await detector.release();
  }
}

export async function recognizeText(canvas: OffscreenCanvas, language: string, progress?: (message: string) => void) {
  env.wasm.numThreads = 1;
  env.wasm.proxy = false;
  env.wasm.wasmPaths = {
    mjs: new URL('ort.mjs', import.meta.url).href,
    wasm: new URL('ort.wasm', import.meta.url).href,
  };
  progress?.('正在定位文字区域…');
  const rows = await detect(canvas);
  const lines: string[] = [];
  const low: (Box & { label: string; confidence: number; line:number; column:number })[] = [];
  const lineBoxes:Box[]=[];
  let sum = 0,
    count = 0;
  const model = language === 'eng' ? 'en' : 'ch';
  if (!rows.length) return { text: '', confidence: 0, low, lineBoxes };
  progress?.('正在载入文字识别模型…');
  if (readerSession && readerSession.model !== model) {
    await readerSession.session.release();
    readerSession = undefined;
  }
  const reader = readerSession?.session ?? await load(model);
  if (retain) readerSession = { model, session: reader };
  try {
    const interval = Math.ceil(rows.length / 10);
    for (const [i, row] of rows.entries()) {
      if (i % interval === 0) progress?.('正在识别第 ' + (i + 1) + ' 行，共 ' + rows.length + ' 行…');
      const parts: string[] = [];
      const boxes:Box[]=[];
      let column=0;
      for (const box of row) {
        const w = Math.min(2048, Math.ceil((48 * box.w) / box.h));
        const input = pixels(canvas, box, w, 48, Math.max(320, w), 48, false);
        const line = await infer(reader, input, output =>
          decode(output.data as Float32Array, output.dims[2], OCR_DICTIONARIES[model]));
        if (!line.text || line.sum / line.count < 0.5) continue;
        parts.push(line.text);
        boxes.push(box);
        sum += line.sum;
        count += line.count;
        const confidence = Math.round((100 * line.sum) / line.count);
        if (confidence < 90) low.push({ ...box, label: line.text, confidence, line:lines.length+1, column });
        column+=line.text.length+1;
      }
      if (parts.length) {
        lines.push(parts.join(' '));
        lineBoxes.push(lineBounds(boxes));
      }
    }
  } finally {
    if (!retain) await reader.release();
  }
  return { text: lines.join('\n'), confidence: count ? Math.round((100 * sum) / count) : 0, low, lineBoxes };
}
